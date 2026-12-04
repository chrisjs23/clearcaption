export const uuidPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
// Also accept JSON clients that escape all non-BMP characters as surrogate pairs.
export const maxTranscriptBytes = 1_210_000;

export function transcriptText(value: unknown, limit: number): value is string {
  // The database measures Unicode characters, not JavaScript UTF-16 code units.
  return typeof value === "string" && value.trim().length > 0 &&
    !/[\u0000\uD800-\uDFFF]/u.test(value) && [...value].length <= limit;
}

export function validDuration(value: unknown): value is number | null | undefined {
  return value === undefined || value === null ||
    (typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 2_147_483_647);
}
