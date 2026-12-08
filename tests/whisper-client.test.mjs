import assert from "node:assert/strict";
import { test } from "node:test";
import { WhisperClient } from "../src/lib/transcription/whisper-client.ts";

class FakeWorker {
  requests = [];
  terminations = 0;

  postMessage(message, transfer) {
    this.requests.push(structuredClone(message, { transfer }));
  }

  respond(request, fields) {
    this.onmessage?.({ data: { id: request.id, ...fields } });
  }

  terminate() {
    this.terminations++;
  }
}

function setup(t) {
  const workers = [];
  const client = new WhisperClient(() => {
    const worker = new FakeWorker();
    workers.push(worker);
    return worker;
  });
  t.after(() => client.dispose());
  return { client, workers };
}

async function ready(client, workers) {
  const initialization = client.initialize();
  await Promise.resolve();
  const worker = workers.at(-1);
  worker.respond(worker.requests[0], { type: "ready" });
  await initialization;
  return worker;
}

test("shares initialization, transfers audio and correlates out-of-order replies", async (t) => {
  const { client, workers } = setup(t);
  const firstInit = client.initialize();
  assert.equal(firstInit, client.initialize());
  const worker = await ready(client, workers);
  assert.equal(workers.length, 1);
  assert.equal(worker.requests.length, 1);
  assert.equal(worker.requests[0].type, "initialize");

  const input = Float32Array.of(0.5, 1);
  const first = client.transcribe(input, "en");
  const second = client.transcribe(Float32Array.of(-0.5), "es");
  await Promise.resolve();
  assert.equal(input.buffer.byteLength, 0);
  const [, firstRequest, secondRequest] = worker.requests;
  assert.equal(firstRequest.language, "en");
  assert.equal(secondRequest.language, "es");
  assert.deepEqual(firstRequest.audio, Float32Array.of(0.5, 1));
  assert.deepEqual(secondRequest.audio, Float32Array.of(-0.5));
  worker.respond({ id: 999 }, { type: "result", text: "unknown request" });
  worker.respond(secondRequest, { type: "result", text: "second" });
  assert.equal(await second, "second");
  worker.respond(firstRequest, { type: "result", text: "first" });
  assert.equal(await first, "first");
});

test("retries failed model loads and keeps the model after a segment fails", async (t) => {
  const { client, workers } = setup(t);
  const failure = assert.rejects(client.initialize(), /WebGPU unavailable/);
  await Promise.resolve();
  const [firstWorker] = workers;
  firstWorker.respond(firstWorker.requests[0], { type: "error", message: "WebGPU unavailable" });
  await failure;
  assert.equal(firstWorker.terminations, 1);

  const worker = await ready(client, workers);
  const segmentFailure = assert.rejects(client.transcribe(new Float32Array(1), "en"), /invalid segment/);
  await Promise.resolve();
  worker.respond(worker.requests[1], { type: "error", message: "invalid segment" });
  await segmentFailure;
  const retry = client.transcribe(new Float32Array(1), "en");
  await Promise.resolve();
  worker.respond(worker.requests[2], { type: "result", text: "" });
  assert.equal(await retry, "");
  assert.equal(worker.terminations, 0);
});

test("initialization times out at 300 seconds and can be retried immediately", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { client, workers } = setup(t);
  const first = assert.rejects(client.initialize(), /five minutes/);
  await Promise.resolve();
  const [worker] = workers;
  t.mock.timers.tick(299_999);
  assert.equal(worker.terminations, 0);
  t.mock.timers.tick(1);
  assert.equal(worker.terminations, 1);
  const retry = ready(client, workers);
  await first;
  assert.equal(await retry, workers[1]);
});

test("inference times out at 60 seconds, rejecting all pending audio", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { client, workers } = setup(t);
  const worker = await ready(client, workers);
  const first = assert.rejects(client.transcribe(new Float32Array(1), "en"), /60 seconds/);
  const second = assert.rejects(client.transcribe(new Float32Array(1), "en"), /60 seconds/);
  await Promise.resolve();
  t.mock.timers.tick(59_999);
  assert.equal(worker.terminations, 0);
  t.mock.timers.tick(1);
  await Promise.all([first, second]);
  assert.equal(worker.terminations, 1);
  assert.equal(await ready(client, workers), workers[1]);
});

test("worker transport failures and disposal cancel requests and ignore late replies", async (t) => {
  const { client, workers } = setup(t);
  const worker = await ready(client, workers);
  const broken = assert.rejects(client.transcribe(new Float32Array(1), "en"), /could not be read/);
  await Promise.resolve();
  const staleReply = worker.onmessage;
  worker.onmessageerror();
  assert.equal(worker.terminations, 1);

  const replacement = await ready(client, workers);
  const pending = assert.rejects(client.transcribe(new Float32Array(1), "en"), /disposed/);
  await Promise.resolve();
  staleReply({ data: { id: replacement.requests[1].id, type: "result", text: "stale" } });
  client.dispose();
  client.dispose();
  await Promise.all([broken, pending]);
  assert.equal(replacement.terminations, 1);
  await assert.rejects(client.initialize(), /disposed/);
});

test("disposal releases the worker while its model is still loading", async (t) => {
  const { client, workers } = setup(t);
  const pending = assert.rejects(client.initialize(), /disposed/);
  await Promise.resolve();
  const [worker] = workers;
  assert.equal(worker.requests[0].type, "initialize");
  client.dispose();
  await pending;
  assert.equal(worker.terminations, 1);
  assert.equal(worker.onmessage, null);
});

test("construction and postMessage failures both permit initialization retry", async (t) => {
  const workers = [];
  let attempts = 0;
  const client = new WhisperClient(() => {
    attempts++;
    if (attempts === 1) throw new Error("worker constructor failed");
    const worker = new FakeWorker();
    if (attempts === 2) {
      worker.postMessage = () => { throw new Error("postMessage failed"); };
    }
    workers.push(worker);
    return worker;
  });
  t.after(() => client.dispose());

  await assert.rejects(client.initialize(), /constructor failed/);
  await assert.rejects(client.initialize(), /postMessage failed/);
  assert.equal(workers[0].terminations, 1);
  assert.equal(await ready(client, workers), workers[1]);
});

test("a replacement worker must reload and transcribe within the inference deadline", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { client, workers } = setup(t);
  const original = await ready(client, workers);
  original.onerror({ message: "device lost" });
  const failure = assert.rejects(client.transcribe(Float32Array.of(1), "fr"), /60 seconds/);
  assert.equal(workers[1].requests[0].type, "transcribe");
  assert.equal(workers[1].requests[0].language, "fr");
  t.mock.timers.tick(60_000);
  await failure;
  assert.equal(workers[1].terminations, 1);
});
