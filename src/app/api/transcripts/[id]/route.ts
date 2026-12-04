import { getAccount } from "../../../../lib/auth/account";
import { accessError, apiError, hasOnly, jsonObject, sameOrigin } from "../../../../lib/transcripts/http";
import { maxTranscriptBytes, transcriptText, uuidPattern } from "../../../../lib/transcripts/input";
import { readTranscript } from "../../../../lib/transcripts/queries";

type Context = RouteContext<"/api/transcripts/[id]">;

export async function GET(_request: Request, { params }: Context) {
  const account = await getAccount();
  if (account.status !== 200) return accessError(account.status);
  const result = await readTranscript(account, (await params).id);
  if (result.status === 404) return apiError(404, "Transcript not found.");
  if (result.status !== 200) return apiError(503, "Could not load the transcript.");
  return Response.json(result.data, { headers: { "Cache-Control": "private, no-store" } });
}

export async function PATCH(request: Request, { params }: Context) {
  if (!sameOrigin(request)) return apiError(403, "Open this workspace to save changes.");
  const account = await getAccount();
  if (account.status !== 200) return accessError(account.status);
  const { id } = await params;
  if (!uuidPattern.test(id)) return apiError(404, "Transcript not found.");
  const body = await jsonObject(request, maxTranscriptBytes);
  if (body instanceof Response) return body;
  if (!Object.keys(body).length || !hasOnly(body, ["title", "content"])) {
    return apiError(400, "Only the title and text can be edited.");
  }
  if (("title" in body && !transcriptText(body.title, 160)) ||
      ("content" in body && !transcriptText(body.content, 100_000))) {
    return apiError(400, "Enter a title of up to 160 characters and nonempty text of up to 100,000 characters.");
  }
  const { data, error } = await account.client.from("transcripts").update(body)
    .eq("id", id).eq("owner_id", account.id).select("id").maybeSingle();
  if (error) return apiError(503, "Could not confirm the update. Please retry.");
  if (!data) return apiError(404, "Transcript not found.");
  return Response.json({ id: data.id });
}

export async function DELETE(request: Request, { params }: Context) {
  if (!sameOrigin(request)) return apiError(403, "Open this workspace to delete a transcript.");
  const account = await getAccount();
  if (account.status !== 200) return accessError(account.status);
  const { id } = await params;
  if (!uuidPattern.test(id)) return apiError(404, "Transcript not found.");
  const { data, error } = await account.client.from("transcripts").delete()
    .eq("id", id).eq("owner_id", account.id).select("id").maybeSingle();
  if (error) return apiError(503, "Could not confirm deletion. Please check your library.");
  if (!data) return apiError(404, "Transcript not found.");
  return new Response(null, { status: 204 });
}
