import { getAccount } from "../../../lib/auth/account";
import { accessError, apiError, hasOnly, jsonObject, sameOrigin } from "../../../lib/transcripts/http";
import { maxTranscriptBytes, transcriptText, uuidPattern, validDuration } from "../../../lib/transcripts/input";
import { listOwnTranscripts, pageSize } from "../../../lib/transcripts/queries";

export async function GET(request: Request) {
  const account = await getAccount();
  if (account.status !== 200) return accessError(account.status);
  const rawPage = new URL(request.url).searchParams.get("page") ?? "1";
  const page = Number(rawPage);
  if (!/^[1-9]\d*$/.test(rawPage) || !Number.isSafeInteger(page * pageSize)) {
    return apiError(400, "Choose a positive page number.");
  }
  const result = await listOwnTranscripts(account, page);
  if (!result) return apiError(503, "Could not load your transcripts. Please retry.");
  return Response.json(result, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return apiError(403, "Open this workspace to save changes.");
  const account = await getAccount();
  if (account.status !== 200) return accessError(account.status);
  const body = await jsonObject(request, maxTranscriptBytes);
  if (body instanceof Response) return body;
  const { title, content, request_id, duration_seconds } = body;
  if (!hasOnly(body, ["title", "content", "duration_seconds", "request_id"]) ||
      typeof request_id !== "string" || !uuidPattern.test(request_id) || !validDuration(duration_seconds)) {
    return apiError(400, "Invalid transcript save request.");
  }
  if (!transcriptText(title, 160) || !transcriptText(content, 100_000)) {
    return apiError(400, "Enter a title of up to 160 characters and nonempty text of up to 100,000 characters.");
  }

  // The database supplies the owner from the verified user's session.
  const { data, error } = await account.client.from("transcripts")
    .insert({ title, content, duration_seconds: duration_seconds ?? null, client_request_id: request_id })
    .select("id").single();
  if (!error) return Response.json({ id: data.id }, { status: 201 });
  if (error.code === "23505") {
    // A previous or concurrent attempt may already have committed this save.
    const existing = await account.client.from("transcripts").select("id,title,content,duration_seconds")
      .eq("owner_id", account.id).eq("client_request_id", request_id).maybeSingle();
    if (!existing.error && existing.data) {
      const row = existing.data;
      if (row.title === title && row.content === content && row.duration_seconds === (duration_seconds ?? null)) {
        return Response.json({ id: row.id });
      }
      return Response.json({ id: row.id, error: "An earlier version of this draft was already saved." }, { status: 409 });
    }
  }
  return apiError(503, "Could not confirm your save. Please retry.");
}
