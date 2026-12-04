import { accessError, apiError, hasOnly, jsonObject, sameOrigin } from "../transcripts/http.ts";
import { normalizeDictionaryWord } from "./word.ts";
import type { LookupResult } from "./provider.ts";

type LookupAccount = { status: 401 | 403 | 503 } | {
  status: 200;
  client: { rpc: (name: "reserve_dictionary_lookup") => PromiseLike<{ data: unknown; error: unknown }> };
};

type Dependencies = {
  getAccount: () => Promise<LookupAccount>;
  key?: string;
  lookupWord: (word: string, key: string) => Promise<LookupResult>;
};

export async function dictionaryLookup(request: Request, { getAccount, key, lookupWord }: Dependencies) {
  if (!sameOrigin(request)) return apiError(403, "Open the workspace to look up a word.");
  try {
    const account = await getAccount();
    if (account.status !== 200) return accessError(account.status);
    const body = await jsonObject(request, 512);
    if (body instanceof Response) return body;
    const word = normalizeDictionaryWord(body.word);
    if (!hasOnly(body, ["word"]) || !word) {
      return apiError(400, "Enter one word of up to 64 characters.");
    }
    if (!key?.trim()) return apiError(503, "The dictionary is currently unavailable.");
    const { data, error } = await account.client.rpc("reserve_dictionary_lookup");
    if (error) return apiError(503, "Dictionary usage could not be checked. Try again later.");
    if (data === "user_limit") return apiError(429, "You have reached your daily lookup limit. It resets at midnight UTC.");
    if (data === "global_limit") return apiError(429, "ClearCaption has reached its daily lookup limit. It resets at midnight UTC.");
    if (data !== "allowed") return apiError(503, "Dictionary usage could not be checked. Try again later.");
    const result = await lookupWord(word, key.trim());
    if ("definitions" in result) {
      return Response.json(result, { headers: { "Cache-Control": "private, no-store" } });
    }
    if (result.status === 429) return apiError(429, "The dictionary service has reached its request limit. Try again later.");
    if (result.status === 504) return apiError(504, "The dictionary took too long to respond. Try again later.");
    return apiError(503, "The dictionary is currently unavailable.");
  } catch {
    return apiError(503, "The dictionary is currently unavailable.");
  }
}
