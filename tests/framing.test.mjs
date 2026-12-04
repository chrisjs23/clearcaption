import assert from "node:assert/strict";
import test from "node:test";
import { SpeechSegmenter as PrototypeSegmenter } from "../prototype/speech-segmenter.js";
import { FRAME_SIZE, SAMPLE_RATE, FrameAssembler } from "../src/lib/transcription/frame-assembler.ts";
import { SpeechSegmenter } from "../src/lib/transcription/speech-segmenter.ts";

test("assembles owned 512-sample frames across capture block boundaries", () => {
  assert.equal(SAMPLE_RATE, 16_000);
  assert.equal(FRAME_SIZE, 512);

  const frames = [];
  const assembler = new FrameAssembler((frame) => frames.push(frame));
  const samples = Float32Array.from({ length: 2 * FRAME_SIZE + 17 }, (_, index) => index + 1);
  const firstBlock = samples.slice(0, 127);

  assembler.flush();
  assembler.push(new Float32Array(0));
  assembler.push(firstBlock);
  assert.equal(frames.length, 0);
  firstBlock.fill(-1);
  assembler.push(samples.subarray(127, FRAME_SIZE - 1));
  assert.equal(frames.length, 0);
  assembler.push(samples.subarray(FRAME_SIZE - 1, FRAME_SIZE));
  assert.equal(frames.length, 1);
  assert.deepEqual(frames[0], samples.slice(0, FRAME_SIZE));

  assembler.push(samples.subarray(FRAME_SIZE));
  assert.equal(frames.length, 2);
  assert.deepEqual(frames[1], samples.slice(FRAME_SIZE, 2 * FRAME_SIZE));

  assembler.flush();
  const tail = new Float32Array(FRAME_SIZE);
  tail.set(samples.subarray(2 * FRAME_SIZE));
  assert.deepEqual(frames[2], tail);
  assembler.flush();
  assert.equal(frames.length, 3);

  assembler.push(new Float32Array(FRAME_SIZE).fill(0.25));
  assembler.flush();
  assert.equal(frames.length, 4);
  assert.deepEqual(frames[3], new Float32Array(FRAME_SIZE).fill(0.25));
  assert.deepEqual(frames[2], tail);
});

function compareSegments(feed, config = {}) {
  const produced = [];
  const expected = [];
  const segmenter = new SpeechSegmenter(config, (audio, metadata) => produced.push({ audio, metadata }));
  const prototype = new PrototypeSegmenter(config, (audio, metadata) => expected.push({ audio, metadata }));
  const frame = new Float32Array(FRAME_SIZE);
  let frameId = 1;

  feed({
    push(probability, count = 1) {
      for (let index = 0; index < count; index++) {
        for (let sampleIndex = 0; sampleIndex < FRAME_SIZE; sampleIndex++) {
          frame[sampleIndex] = frameId + sampleIndex / FRAME_SIZE;
        }
        segmenter.processFrame(frame, probability);
        prototype.processFrame(frame, probability);
        frame.fill(-1);
        frameId++;
      }
      assert.equal(produced.length, expected.length);
    },
    flush() {
      segmenter.flush();
      prototype.flush();
      assert.equal(produced.length, expected.length);
    },
    reset() {
      segmenter.reset();
      prototype.reset();
      assert.equal(produced.length, expected.length);
    },
  });

  assert.deepEqual(produced, expected);
  return produced.map(({ audio, metadata }) => ({
    ...metadata,
    frameIds: Array.from({ length: audio.length / FRAME_SIZE }, (_, index) => audio[index * FRAME_SIZE]),
  }));
}

test("matches prototype threshold equality, minimum speech, and silence trimming", () => {
  const results = compareSegments(({ push, flush }) => {
    push(0.499, 12);
    flush();
    push(0, 12);
    push(0.5);
    push(0.35);
    push(0.349, 16);
    push(0.5);
    push(0.35, 2);
    push(0.349, 15);
    push(0.349);
    push(0.5);
    push(0.35, 2);
    flush();
  });

  assert.deepEqual(results, [
    { reason: "silence", durationMs: 576, frameIds: Array.from({ length: 18 }, (_, i) => 33 + i) },
    { reason: "flush", durationMs: 416, frameIds: Array.from({ length: 13 }, (_, i) => 52 + i) },
  ]);
});

test("matches prototype hard cap and single-frame continuation", () => {
  const results = compareSegments(({ push, flush }) => {
    push(1, 156);
    push(0.35);
    flush();
    push(1);
    flush();
  });

  assert.deepEqual(results, [
    { reason: "max-duration", durationMs: 4992, frameIds: Array.from({ length: 156 }, (_, i) => i + 1) },
    { reason: "flush", durationMs: 32, frameIds: [157] },
  ]);
});

test("matches prototype pause counting across a forced boundary", () => {
  const results = compareSegments(({ push, flush }) => {
    push(1, 146);
    push(0, 16);
    push(0.35);
    flush();
  });

  assert.deepEqual(results, [
    { reason: "max-duration", durationMs: 4992, frameIds: Array.from({ length: 156 }, (_, i) => i + 1) },
  ]);
});

test("matches prototype reset, duration rounding, and pause precedence", () => {
  const results = compareSegments(({ push, reset, flush }) => {
    push(0, 5);
    push(1);
    reset();
    push(1, 2);
    push(0, 3);
    flush();
  }, { preSpeechMs: 33, minSpeechMs: 33, silenceMs: 65, postSpeechMs: 33, maxSegmentMs: 175 });

  assert.deepEqual(results, [
    { reason: "silence", durationMs: 128, frameIds: [7, 8, 9, 10] },
  ]);
});

test("matches prototype validation of configuration, frame size, and probability", () => {
  for (const Segmenter of [SpeechSegmenter, PrototypeSegmenter]) {
    assert.throws(() => new Segmenter({ activationThreshold: 0.35 }, () => {}), /Invalid.*configuration/);
    assert.throws(() => new Segmenter({ maxSegmentMs: 415 }, () => {}), /Incompatible.*durations/);
    assert.throws(() => new Segmenter({ postSpeechMs: 513 }, () => {}), /Incompatible.*durations/);

    const segmenter = new Segmenter({}, () => {});
    assert.throws(() => segmenter.processFrame(new Float32Array(FRAME_SIZE - 1), 0), /512-sample/);
    assert.throws(() => segmenter.processFrame(new Float32Array(FRAME_SIZE), Number.NaN), /Invalid.*probability/);
  }
});
