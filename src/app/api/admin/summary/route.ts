import { getAccount, getProfileCount } from "../../../../lib/auth/account";

export async function GET() {
  const account = await getAccount();
  if (account.status !== 200) return new Response(null, { status: account.status });
  if (account.role !== "admin") return new Response(null, { status: 403 });
  const { error, count } = await getProfileCount(account.client);
  if (error) return new Response(null, { status: 503 });
  return Response.json({ profileCount: count }, { headers: { "Cache-Control": "private, no-store" } });
}
