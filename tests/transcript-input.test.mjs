import test from "node:test";
import assert from "node:assert/strict";
import { jsonObject, sameOrigin } from "../src/lib/transcripts/http.ts";
import { transcriptText, validDuration } from "../src/lib/transcripts/input.ts";

test("validates transcript text by Unicode characters and database text constraints", () => {
  assert.equal(transcriptText("🎙".repeat(160), 160), true);
  assert.equal(transcriptText("🎙".repeat(161), 160), false);
  for (const text of [" \t\n", "ab\0c", "\uD800", "\uDFFF"]) {
    assert.equal(transcriptText(text, 160), false);
  }
  assert.equal(transcriptText("\n  phrase  \n", 160), true);
  for (const duration of [null, undefined, 0, 2147483647]) assert.equal(validDuration(duration), true);
  for (const duration of [-1, 1.5, 2147483648, "2"]) assert.equal(validDuration(duration), false);
});

test("JSON requests enforce the byte limit while streaming without a length header", async () => {
  const body = JSON.stringify({ title: "🎙" });
  const bytes = new TextEncoder().encode(body);
  function make() {
    const stream = new ReadableStream({
      start(controller) {
        for (const byte of bytes) controller.enqueue(Uint8Array.of(byte));
        controller.close();
      },
    });
    return new Request("https://example.test/api/transcripts", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: stream, duplex: "half",
    });
  }
  assert.deepEqual(await jsonObject(make(), bytes.length), { title: "🎙" });
  assert.equal((await jsonObject(make(), bytes.length - 1)).status, 413);
});

test("accepts the browser's addressed origin and rejects missing or cross-origin mutations", () => {
  const url = "http://127.0.0.1:3000/api/preferences";
  const host = "localhost:3000";
  assert.equal(sameOrigin(new Request(url, { headers: { host, origin: "http://localhost:3000" } })), true);
  for (const origin of ["https://outside.test", "https://localhost:3000", "null"]) {
    assert.equal(sameOrigin(new Request(url, { headers: { host, origin } })), false);
  }
  assert.equal(sameOrigin(new Request(url, { headers: { host } })), false);
});
