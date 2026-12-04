import { getAccount } from "../../../lib/auth/account";
import { dictionaryLookup } from "../../../lib/dictionary/lookup";
import { lookupWord } from "../../../lib/dictionary/provider";

export const runtime = "nodejs";

export async function POST(request: Request) {
  return dictionaryLookup(request, {
    getAccount, lookupWord, key: process.env.MERRIAM_WEBSTER_API_KEY,
  });
}
