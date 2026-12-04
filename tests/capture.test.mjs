import assert from "node:assert/strict";
import { test } from "node:test";
import { openCapture } from "../src/lib/transcription/capture.ts";

function mockBrowser(t, options = {}) {
  const track = { stop: t.mock.fn() };
  const stream = { getTracks: () => [track] };
  const port = { onmessage: null, close: t.mock.fn() };
  const worklet = { port, connect: t.mock.fn(), disconnect: t.mock.fn() };
  const source = { connect: t.mock.fn(), disconnect: t.mock.fn() };
  const addModule = t.mock.fn(options.addModule ?? (async () => {}));
  const close = t.mock.fn(async () => {});
  const resume = t.mock.fn(options.resume ?? (async () => {}));
  const getUserMedia = t.mock.fn(options.getUserMedia ?? (async () => stream));
  const contextConstructor = t.mock.fn();
  const workletConstructor = t.mock.fn();
  const context = {
    sampleRate: options.sampleRate ?? 16_000,
    state: "running",
    destination: {},
    audioWorklet: { addModule },
    createMediaStreamSource: t.mock.fn(() => source),
    close,
    resume,
  };

  for (const [key, value] of Object.entries({
    navigator: { mediaDevices: { getUserMedia } },
    AudioContext: function (settings) {
      contextConstructor(settings);
      return context;
    },
    AudioWorkletNode: function (...args) {
      workletConstructor(...args);
      return worklet;
    },
  })) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => {
      if (original) Object.defineProperty(globalThis, key, original);
      else delete globalThis[key];
    });
  }
  return { stream, track, port, worklet, source, addModule, close, resume, getUserMedia, contextConstructor, workletConstructor, context };
}

test("opens an exact microphone with the prototype's mono worklet and closes it once", async (t) => {
  const browser = mockBrowser(t);
  const controller = new AbortController();
  const onSamples = t.mock.fn();
  const capture = await openCapture("mic-a", onSamples, controller.signal);

  assert.deepEqual(browser.getUserMedia.mock.calls[0].arguments, [{ audio: { deviceId: { exact: "mic-a" } } }]);
  assert.deepEqual(browser.contextConstructor.mock.calls[0].arguments, [{ sampleRate: 16_000 }]);
  assert.deepEqual(browser.addModule.mock.calls[0].arguments, ["/worklets/pcm-processor.js"]);
  assert.deepEqual(browser.workletConstructor.mock.calls[0].arguments, [
    browser.context, "pcm-processor", { channelCount: 1, channelCountMode: "explicit" },
  ]);
  assert.equal(browser.source.connect.mock.calls[0].arguments[0], browser.worklet);
  assert.equal(browser.worklet.connect.mock.calls[0].arguments[0], browser.context.destination);
  const deliver = browser.port.onmessage;
  const samples = Float32Array.of(0.25);
  deliver({ data: samples });
  assert.equal(onSamples.mock.calls[0].arguments[0], samples);

  await Promise.all([capture.stop(), capture.stop()]);
  controller.abort();
  deliver({ data: samples });
  assert.equal(onSamples.mock.callCount(), 1);
  assert.equal(browser.port.onmessage, null);
  for (const cleanup of [browser.port.close, browser.worklet.disconnect, browser.source.disconnect, browser.track.stop, browser.close]) {
    assert.equal(cleanup.mock.callCount(), 1);
  }
});

test("aborts a pending permission request and stops tracks from a late grant", async (t) => {
  const permission = Promise.withResolvers();
  const browser = mockBrowser(t, { getUserMedia: () => permission.promise });
  const controller = new AbortController();
  const opening = openCapture("default", () => {}, controller.signal);
  controller.abort();

  await assert.rejects(opening, { name: "AbortError" });
  assert.deepEqual(browser.getUserMedia.mock.calls[0].arguments, [{ audio: true }]);
  permission.resolve(browser.stream);
  await permission.promise;

  assert.equal(browser.track.stop.mock.callCount(), 1);
  assert.equal(browser.contextConstructor.mock.callCount(), 0);
});

test("closes tracks and the context when worklet setup fails", async (t) => {
  const browser = mockBrowser(t, {
    addModule: async () => { throw new Error("Worklet load failed"); },
  });
  await assert.rejects(openCapture("", () => {}, new AbortController().signal), /Worklet load failed/);
  assert.equal(browser.track.stop.mock.callCount(), 1);
  assert.equal(browser.close.mock.callCount(), 1);
  assert.equal(browser.workletConstructor.mock.callCount(), 0);
});

test("aborts worklet setup before a late module load can connect the graph", async (t) => {
  const moduleLoad = Promise.withResolvers();
  const browser = mockBrowser(t, { addModule: () => moduleLoad.promise });
  const controller = new AbortController();
  const opening = openCapture("default", () => {}, controller.signal);
  await Promise.resolve();
  assert.equal(browser.addModule.mock.callCount(), 1);
  controller.abort();

  await assert.rejects(opening, { name: "AbortError" });
  moduleLoad.resolve();
  await moduleLoad.promise;
  assert.equal(browser.track.stop.mock.callCount(), 1);
  assert.equal(browser.close.mock.callCount(), 1);
  assert.equal(browser.workletConstructor.mock.callCount(), 0);
});

test("reports permission denial without opening an audio context", async (t) => {
  const browser = mockBrowser(t, {
    getUserMedia: async () => { throw new DOMException("Permission denied", "NotAllowedError"); },
  });
  await assert.rejects(openCapture("", () => {}, new AbortController().signal), /Microphone permission was denied/);
  assert.equal(browser.contextConstructor.mock.callCount(), 0);
});

test("drops queued samples and disconnects the graph when resume is aborted", async (t) => {
  const resume = Promise.withResolvers();
  const resuming = Promise.withResolvers();
  const browser = mockBrowser(t, {
    resume: () => {
      resuming.resolve();
      return resume.promise;
    },
  });
  const controller = new AbortController();
  const onSamples = t.mock.fn();
  const opening = openCapture("default", onSamples, controller.signal);
  await resuming.promise;
  const deliver = browser.port.onmessage;
  controller.abort();

  await assert.rejects(opening, { name: "AbortError" });
  deliver({ data: Float32Array.of(0.25) });
  resume.resolve();
  await resume.promise;
  assert.equal(onSamples.mock.callCount(), 0);
  for (const cleanup of [browser.port.close, browser.worklet.disconnect, browser.source.disconnect, browser.track.stop, browser.close]) {
    assert.equal(cleanup.mock.callCount(), 1);
  }
});

test("rejects an unsupported sample rate and releases the granted microphone", async t => {
  const browser = mockBrowser(t, { sampleRate: 48_000 });
  await assert.rejects(openCapture("", () => {}, new AbortController().signal), /16 kHz/);
  assert.equal(browser.track.stop.mock.callCount(), 1);
  assert.equal(browser.close.mock.callCount(), 1);
  assert.equal(browser.addModule.mock.callCount(), 0);
});
