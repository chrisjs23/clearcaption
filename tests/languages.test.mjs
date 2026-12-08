import assert from "node:assert/strict";
import test from "node:test";
import { commonLanguages, defaultLanguage, otherLanguages } from "../src/lib/transcription/languages.ts";

test("the language selector starts with English and groups all 99 codes exactly once", () => {
  assert.equal(defaultLanguage, "en");
  assert.deepEqual(commonLanguages.map(([code]) => code),
    [defaultLanguage, "zh", "hi", "es", "ar", "fr", "bn", "pt", "id", "ur"]);

  const labels = otherLanguages.map(([, label]) => label);
  assert.deepEqual(labels, labels.toSorted((a, b) => a.localeCompare(b, "en")));
  const codes = [...commonLanguages, ...otherLanguages].map(([code]) => code);
  assert.equal(codes.length, 99);
  assert.equal(new Set(codes).size, 99);
});
