import assert from "node:assert/strict";
import test from "node:test";
import { setImmediate as tick } from "node:timers/promises";
import { TranscriptionEngine } from "../src/lib/transcription/engine.ts";
import { SessionPipeline } from "../src/lib/transcription/session-pipeline.ts";

const audio = (frames, value) => new Float32Array(frames * 512).fill(value);
function utterance(session, marker) {
  session.push(audio(3, marker));
  session.push(audio(16, 0));
}

test("VAD counts active + pending work and flushes before the first accepted post-gap frame", async () => {
  const gate = Promise.withResolvers();
  const sequence = [];
  let n = 0;
  const vad = {
    async processFrame(frame) {
      if (++n === 1) await gate.promise;
      sequence.push(frame[0]);
      return frame[0] >= 1 ? 1 : 0;
    },
    reset() { sequence.push("reset"); },
  };
  const ends = [];
  const session = new SessionPipeline(vad, async segment => { ends.push(segment.at(-1)); return "word"; }, () => {});
  session.push(audio(160, 1));
  await tick();
  session.push(audio(2, 2));
  assert.equal(session.stats.pendingFrames, 160);
  assert.equal(session.stats.droppedFrames, 2);
  gate.resolve();
  await tick();
  session.push(audio(3, 3));
  await session.finish();
  assert.deepEqual(sequence, [...Array(160).fill(1), "reset", 3, 3, 3]);
  assert.deepEqual(ends, [1, 1, 3]);
  assert.equal(session.stats.pendingFrames, 0);
});

test("independent serial queues drop excess segments and reserve room for the final partial frame", async () => {
  const gate = Promise.withResolvers();
  const markers = [];
  const session = new SessionPipeline({ processFrame: async f => f[0] ? 1 : 0, reset() {} }, async segment => {
    markers.push(Math.max(...segment));
    if (markers.length === 1) await gate.promise;
    return String(markers.at(-1));
  }, () => {});
  for (let i = 1; i <= 4; i++) utterance(session, i);
  session.push(audio(2, 5));
  session.push(new Float32Array(16).fill(5));
  await tick();
  assert.equal(session.stats.pendingFrames, 0);
  assert.equal(session.stats.pendingSegments, 3);
  assert.equal(session.stats.droppedSegments, 1);
  assert.deepEqual(markers, [1]);
  const stopped = session.finish();
  session.push(audio(8, 6));
  gate.resolve();
  await stopped;
  assert.deepEqual(markers, [1, 2, 3, 5]);
  assert.equal(session.stats.transcript, "1 2 3 5");
  assert.equal(session.stats.pendingSegments, 0);
});

test("failed VAD and Whisper frames produce diagnostics and subsequent speech survives", async () => {
  let resets = 0;
  let transcriptions = 0;
  const session = new SessionPipeline({
    async processFrame(frame) {
      if (frame[0] < 0) throw Error("failed frame");
      return frame[0];
    },
    reset() { resets++; },
  }, async () => {
    if (!transcriptions++) throw Error("failed inference");
    return " recovered ";
  }, () => {});
  session.push(audio(3, 1));
  session.push(audio(1, -1));
  session.push(audio(3, 1));
  await session.finish();
  assert.equal(resets, 1);
  assert.equal(session.stats.vadErrors, 1);
  assert.equal(session.stats.inferenceErrors, 1);
  assert.equal(session.stats.completedSegments, 1);
  assert.equal(session.stats.transcript, "[Transcription error] recovered");
});

function setup() {
  const events = [];
  const deps = {
    vad: { async initialize() {}, reset() {}, async processFrame() { return 1; }, async dispose() {} },
    whisper: { async initialize() {}, async transcribe() { return "caption"; }, dispose() {} },
    async openCapture() { return { async stop() {} }; },
  };
  const engine = new TranscriptionEngine(deps, snapshot => events.push(snapshot));
  return { engine, deps, events };
}

test("one start/stop per session, preserve draft on denied restart, clear only after success", async () => {
  const { engine, deps, events } = setup();
  const stopped = Promise.withResolvers();
  let opens = 0;
  let closes = 0;
  let push;
  deps.openCapture = async (device, receive) => {
    opens++;
    if (device === "missing") throw new Error("missing device");
    push = receive;
    return { async stop() { closes++; await stopped.promise; } };
  };
  const start = engine.start();
  assert.equal(start, engine.start());
  await start;
  assert.equal(opens, 1);
  push(audio(3, 1));
  const stop = engine.stop();
  assert.equal(stop, engine.stop());
  await engine.start();
  assert.equal(opens, 1);
  stopped.resolve();
  await stop;
  assert.equal(closes, 1);
  assert.equal(events.at(-1).transcript, "caption");
  await engine.start("missing");
  assert.equal(events.at(-1).status, "Error");
  assert.equal(events.at(-1).transcript, "caption");
  await engine.start();
  assert.equal(events.at(-1).status, "Listening");
  assert.equal(events.at(-1).transcript, "");
  await engine.dispose();
});

test("each session uses its selected language for both live and final segments", async () => {
  const { engine, deps } = setup();
  const languages = [];
  let receive;
  deps.openCapture = async (_, push) => {
    receive = push;
    return { async stop() {} };
  };
  deps.vad.processFrame = async frame => frame[0];
  deps.whisper.transcribe = async (_, language) => {
    languages.push(language);
    return language;
  };

  for (const language of [undefined, "es"]) {
    await engine.start("", language);
    receive(audio(3, 1));
    receive(audio(16, 0));
    await tick();
    assert.equal(languages.at(-1), language ?? "en");
    receive(audio(3, 1));
    await engine.stop();
  }
  assert.deepEqual(languages, ["en", "en", "es", "es"]);
  await engine.dispose();
});

test("disposal during model loading releases VAD after initialization completes", async () => {
  const { engine, deps, events } = setup();
  const ready = Promise.withResolvers();
  const calls = [];
  deps.vad.initialize = async () => {
    calls.push("init");
    await ready.promise;
  };
  deps.vad.dispose = async () => { calls.push("release"); };
  deps.openCapture = async () => assert.fail("capture opened after disposal");
  const start = engine.start();
  await tick();
  const disposal = engine.dispose();
  assert.deepEqual(calls, ["init"]);
  ready.resolve();
  await Promise.all([start, disposal]);
  assert.deepEqual(calls, ["init", "release"]);
  assert.equal(events.at(-1).status, "Loading Silero");
});

test("abandoning pending permission releases models immediately and stops a late stream", async () => {
  const { engine, deps, events } = setup();
  const grant = Promise.withResolvers();
  let stopped = 0;
  let released = 0;
  deps.openCapture = () => grant.promise;
  deps.vad.dispose = async () => { released++; };
  const starting = engine.start();
  await tick();
  await engine.dispose();
  assert.equal(released, 1);
  grant.resolve({ async stop() { stopped++; } });
  await starting;
  assert.equal(stopped, 1);
  assert.equal(events.at(-1).status, "Opening microphone");
});

test("route departure during VAD suppresses late captions and waits before releasing the session", async () => {
  const { engine, deps, events } = setup();
  const frame = Promise.withResolvers();
  const calls = [];
  let receive;
  deps.openCapture = async (_, onSamples) => {
    receive = onSamples;
    return { async stop() { calls.push("stop"); } };
  };
  deps.vad.processFrame = async () => {
    calls.push("frame");
    return frame.promise;
  };
  deps.vad.dispose = async () => { calls.push("release"); };
  deps.whisper.transcribe = async () => assert.fail("unexpected inference after disposal");
  await engine.start();
  receive(audio(4, 1));
  await tick();
  const before = events.length;
  const disposal = engine.dispose();
  assert.deepEqual(calls, ["frame", "stop"]);
  frame.resolve(1);
  await disposal;
  receive(audio(3, 1));
  assert.equal(events.length, before);
  assert.deepEqual(calls, ["frame", "stop", "release"]);
});

test("disposal while finalizing closes capture once and suppresses an in-flight Whisper result", async () => {
  const { engine, deps, events } = setup();
  const inference = Promise.withResolvers();
  const requested = Promise.withResolvers();
  let receive;
  let closes = 0;
  deps.openCapture = async (_, onSamples) => {
    receive = onSamples;
    return { async stop() { closes++; } };
  };
  deps.whisper.transcribe = () => {
    requested.resolve();
    return inference.promise;
  };
  await engine.start();
  receive(audio(4, 1));
  const stopping = engine.stop();
  await requested.promise;
  const last = events.at(-1);
  const disposal = engine.dispose();
  inference.resolve("late");
  await Promise.all([stopping, disposal]);
  assert.equal(events.at(-1), last);
  assert.equal(closes, 1);
});
