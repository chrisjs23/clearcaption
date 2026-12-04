import { getAccount, getProfileCount } from "../../../../lib/auth/account";

export async function GET() {
  const account = await getAccount();
  if (account.status !== 200) return new Response(null, { status: account.status });
  if (account.role !== "admin") return new Response(null, { status: 403 });
  const [profiles, transcripts] = await Promise.all([
    getProfileCount(account.client),
    account.client.from("transcripts").select("id", { head: true, count: "exact" }),
  ]);
  if (profiles.error || transcripts.error) return new Response(null, { status: 503 });
  return Response.json({ profileCount: profiles.count, transcriptCount: transcripts.count }, {
    headers: { "Cache-Control": "private, no-store" },
  });
}
