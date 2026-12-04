import assert from "node:assert/strict";
import test from "node:test";
import { textFilename } from "../src/lib/export-text.ts";

test("exports work without titles and filenames remain safe across platforms", () => {
  assert.equal(textFilename(""), "transcript.txt");
  assert.equal(textFilename(" Team notes.TXT  "), "Team notes.txt");
  assert.equal(textFilename("NUL.txt"), "_NUL.txt");
  assert.equal(textFilename("../notes:part*2"), "-notes-part-2.txt");
  assert.equal(textFilename("notes\u202e"), "notes.txt");
  assert.ok(Buffer.byteLength(textFilename("😀".repeat(100))) < 256);
});
