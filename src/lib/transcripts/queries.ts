import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { uuidPattern } from "./input";

export type TranscriptSummary = {
  id: string;
  owner_id: string;
  title: string;
  created_at: string;
  updated_at: string;
  duration_seconds: number | null;
};
export type Transcript = TranscriptSummary & { content: string };
type Account = { id: string; role: "user" | "admin"; client: SupabaseClient };

export const pageSize = 25;
export const summaryFields = "id,owner_id,title,created_at,updated_at,duration_seconds";

export async function listOwnTranscripts(account: Account, page: number) {
  const offset = (page - 1) * pageSize;
  if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(offset + pageSize)) return null;
  const { data, error } = await account.client.from("transcripts").select(summaryFields)
    .eq("owner_id", account.id)
    .order("created_at", { ascending: false }).order("id", { ascending: false })
    .range(offset, offset + pageSize);
  if (error) return null;
  return { transcripts: data.slice(0, pageSize) as TranscriptSummary[], hasMore: data.length > pageSize };
}

export async function readTranscript(account: Account, id: string): Promise<
  { status: 200; data: Transcript } | { status: 404 | 503 }
> {
  if (!uuidPattern.test(id)) return { status: 404 };
  let query = account.client.from("transcripts")
    .select("id,owner_id,title,content,created_at,updated_at,duration_seconds").eq("id", id);
  if (account.role === "user") query = query.eq("owner_id", account.id);
  const { data, error } = await query.maybeSingle();
  if (error) return { status: 503 };
  return data ? { status: 200, data } : { status: 404 };
}
