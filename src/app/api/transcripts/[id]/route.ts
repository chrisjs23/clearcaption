import { getAccount } from "../../../../lib/auth/account";

export async function GET(_request: Request, { params }: RouteContext<"/api/transcripts/[id]">) {
  const account = await getAccount();
  if (account.status !== 200) return new Response(null, { status: account.status });
  const { id } = await params;
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) {
    return new Response(null, { status: 404 });
  }
  let query = account.client.from("transcripts")
    .select("id,owner_id,title,content,created_at,updated_at,duration_seconds")
    .eq("id", id);
  if (account.role === "user") query = query.eq("owner_id", account.id);
  const { data, error } = await query.maybeSingle();
  if (error) return new Response(null, { status: 503 });
  if (!data) return new Response(null, { status: 404 });
  return Response.json(data, { headers: { "Cache-Control": "private, no-store" } });
}
