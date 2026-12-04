import "server-only";
import https from "node:https";
import type { IncomingMessage } from "node:http";

export type LookupResult = { definitions: string[] } | { status: 429 | 503 | 504 };

function definitionsFrom(value: unknown): string[] {
  if (!Array.isArray(value)) throw new Error("Invalid dictionary response");
  // The provider returns spelling suggestions as strings for an unknown headword.
  if (value.every(entry => typeof entry === "string")) return [];
  const definitions = new Set<string>();
  for (const entry of value) {
    if (!entry || !Array.isArray(entry.shortdef)) throw new Error("Invalid dictionary entry");
    for (const text of entry.shortdef) {
      if (typeof text !== "string") throw new Error("Invalid definition");
      if (text.trim()) definitions.add(text.trim());
      if (definitions.size === 5) return [...definitions];
    }
  }
  return [...definitions];
}

export async function lookupWord(word: string, key: string): Promise<LookupResult> {
  const url = new URL("https://www.dictionaryapi.com/api/v3/references/learners/json/" + encodeURIComponent(word));
  url.searchParams.set("key", key);
  const signal = AbortSignal.timeout(6000);
  let response: IncomingMessage | undefined;
  try {
    // A single native HTTPS request avoids Next's fetch URL cache/traces and does not follow redirects.
    response = await new Promise<IncomingMessage>((resolve, reject) => {
      https.get(url, { signal, headers: { Accept: "application/json" } }, resolve).on("error", reject);
    });
    if (response.statusCode === 429) return { status: 429 };
    if (response.statusCode !== 200) return { status: 503 };
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of response) {
      size += chunk.length;
      if (size > 4 * 1024 * 1024) return { status: 503 };
      chunks.push(chunk);
    }
    return { definitions: definitionsFrom(JSON.parse(Buffer.concat(chunks).toString("utf8"))) };
  } catch {
    // Provider bodies, transport exceptions and URLs can contain credential or query details.
    return { status: signal.aborted ? 504 : 503 };
  } finally {
    response?.destroy();
  }
}
