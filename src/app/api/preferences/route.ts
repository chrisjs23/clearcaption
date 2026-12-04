import { getAccount } from "../../../lib/auth/account";
import { accessError, apiError, hasOnly, jsonObject, sameOrigin } from "../../../lib/transcripts/http";

const fields = "caption_size,high_contrast,auto_scroll";

export async function GET() {
  const account = await getAccount();
  if (account.status !== 200) return accessError(account.status);
  const { data, error } = await account.client.from("profiles").select(fields).eq("id", account.id).single();
  if (error) return apiError(503, "Could not load your caption preferences.");
  return Response.json(data, { headers: { "Cache-Control": "private, no-store" } });
}

export async function PATCH(request: Request) {
  if (!sameOrigin(request)) return apiError(403, "Open this workspace to save preferences.");
  const account = await getAccount();
  if (account.status !== 200) return accessError(account.status);
  const body = await jsonObject(request, 1024);
  if (body instanceof Response) return body;
  const { caption_size, high_contrast, auto_scroll } = body;
  if (!hasOnly(body, ["caption_size", "high_contrast", "auto_scroll"]) ||
      typeof caption_size !== "string" || !["small", "medium", "large"].includes(caption_size) ||
      typeof high_contrast !== "boolean" || typeof auto_scroll !== "boolean") {
    return apiError(400, "Choose a caption size, contrast setting and scrolling preference.");
  }
  const { data, error } = await account.client.from("profiles")
    .update({ caption_size, high_contrast, auto_scroll }).eq("id", account.id).select(fields).single();
  if (error) return apiError(503, "Could not save your caption preferences. Please retry.");
  return Response.json(data);
}
