/** Accept one headword, including hyphenated compounds and contractions. */
export function normalizeDictionaryWord(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const word = value.trim().normalize("NFC").replaceAll("’", "'");
  if ([...word].length > 64) return null;
  return /^\p{L}[\p{L}\p{M}]*(?:[-']\p{L}[\p{L}\p{M}]*)*$/u.test(word) ? word : null;
}
