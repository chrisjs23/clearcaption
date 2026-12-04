import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { EventEmitter } from "node:events";
import { Readable } from "node:stream";
import https from "node:https";
import { dictionaryLookup } from "../src/lib/dictionary/lookup.ts";

// Next resolves this build-time marker to an empty module on the server.
const marker = registerHooks({ resolve(specifier, context, next) {
  if (specifier === "server-only" && context.parentURL?.endsWith("/dictionary/provider.ts")) {
    return { url: "data:text/javascript,export {};", shortCircuit: true };
  }
  return next(specifier, context);
} });
const { lookupWord } = await import("../src/lib/dictionary/provider.ts");
marker.deregister();

function post(body, origin = "https://demo.example") {
  return new Request("https://demo.example/api/dictionary", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: origin },
    body: JSON.stringify(body),
  });
}

function setup(t, data = "allowed", error = null) {
  const rpc = t.mock.fn(async () => ({ data, error }));
  const lookup = t.mock.fn(async () => ({ definitions: ["a synthetic definition"] }));
  const getAccount = t.mock.fn(async () => ({ status: 200, client: { rpc } }));
  return { rpc, options: { getAccount, key: "test-only-key", lookupWord: lookup } };
}

test("lookup validates session, origin, bounded JSON and a single word before spending quota", async t => {
  const { rpc, options } = setup(t);
  assert.equal((await dictionaryLookup(post({ word: "demo" }, "https://other.example"), options)).status, 403);
  assert.equal(options.getAccount.mock.callCount(), 0);
  for (const status of [401, 403, 503]) {
    const denied = { ...options, getAccount: async () => ({ status }) };
    assert.equal((await dictionaryLookup(post({ word: "sample" }), denied)).status, status);
  }
  for (const body of [{ word: "two words" }, { word: "a".repeat(65) }, { word: "x/y" },
    { word: "https://outside.example" }, { word: "sample", transcript: "extra" }, { word: 4 }, {}]) {
    assert.equal((await dictionaryLookup(post(body), options)).status, 400);
  }
  assert.equal((await dictionaryLookup(post({ word: "x".repeat(700) }), options)).status, 413);
  assert.equal((await dictionaryLookup(post({ word: "sample" }), { ...options, key: "" })).status, 503);
  assert.equal(rpc.mock.callCount(), 0);
  assert.equal(options.lookupWord.mock.callCount(), 0);
});

test("unknown, unavailable and exhausted reservations never call the provider", async t => {
  for (const [data, error, status] of [
    ["user_limit", null, 429], ["global_limit", null, 429], [null, null, 503],
    ["unknown", null, 503], ["allowed", { message: "internal-test" }, 503],
  ]) {
    const { rpc, options } = setup(t, data, error);
    const response = await dictionaryLookup(post({ word: "sample" }), options);
    assert.equal(response.status, status);
    assert.doesNotMatch(await response.text(), /internal-test/);
    assert.equal(rpc.mock.callCount(), 1);
    assert.equal(options.lookupWord.mock.callCount(), 0);
  }
});

test("reserves once and forwards only the normalized word and server key", async t => {
  const { rpc, options } = setup(t);
  const response = await dictionaryLookup(post({ word: "  re\u0301ader’s  " }), options);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(await response.json(), { definitions: ["a synthetic definition"] });
  assert.deepEqual(rpc.mock.calls[0].arguments, ["reserve_dictionary_lookup"]);
  assert.deepEqual(options.lookupWord.mock.calls[0].arguments, ["réader's", "test-only-key"]);
  assert.equal(options.lookupWord.mock.callCount(), 1);
});

test("provider failures have safe response bodies and do not retry", async t => {
  for (const status of [429, 503, 504]) {
    const { options } = setup(t);
    options.lookupWord = t.mock.fn(async () => ({ status }));
    const response = await dictionaryLookup(post({ word: "synthetic" }), options);
    assert.equal(response.status, status);
    assert.doesNotMatch(await response.text(), /test-only-key|synthetic/);
    assert.equal(options.lookupWord.mock.callCount(), 1);
  }
});

test("provider uses the fixed HTTPS API; parses definitions and suggestions, refuses redirects and bad replies", async t => {
  let expectedStatus;
  let payload;
  const get = t.mock.method(https, "get", (url, options, onResponse) => {
    assert.equal(url.origin, "https://www.dictionaryapi.com");
    assert.equal(url.pathname, "/api/v3/references/learners/json/test");
    assert.equal(url.searchParams.get("key"), "fake");
    assert.deepEqual(Object.keys(options.headers), ["Accept"]);
    const res = Readable.from([Buffer.from(payload)]);
    res.statusCode = expectedStatus;
    res.headers = { location: "https://elsewhere.example/" };
    queueMicrotask(() => onResponse(res));
    return new EventEmitter();
  });
  for (const [status, text, expected] of [
    [200, '[{"shortdef":[" First definition ","First definition","Second definition"]}]', { definitions: ["First definition", "Second definition"] }],
    [200, '["alternative"]', { definitions: [] }], [200, '[]', { definitions: [] }],
    [302, '[]', { status: 503 }], [429, '{}', { status: 429 }], [500, '[]', { status: 503 }],
    [200, 'upstream authentication error containing fake', { status: 503 }],
    [200, '[{"unexpected":true}]', { status: 503 }], [200, " ".repeat(4 * 1024 * 1024 + 1), { status: 503 }],
  ]) {
    expectedStatus = status;
    payload = text;
    const before = get.mock.callCount();
    assert.deepEqual(await lookupWord("test", "fake"), expected);
    assert.equal(get.mock.callCount(), before + 1);
  }
});

test("provider deadline includes waiting for headers and reports a sanitized timeout", async t => {
  t.mock.method(AbortSignal, "timeout", ms => {
    assert.equal(ms, 6000);
    return AbortSignal.abort();
  });
  const get = t.mock.method(https, "get", (_url, { signal }) => {
    assert.ok(signal.aborted);
    const req = new EventEmitter();
    queueMicrotask(() => req.emit("error", new Error("fixture timeout")));
    return req;
  });
  assert.deepEqual(await lookupWord("test", "fake"), { status: 504 });
  assert.equal(get.mock.callCount(), 1);
});
