import { notFound } from "next/navigation";
import { uuidPattern } from "../../../../lib/transcripts/input";
import { pageSize, summaryFields } from "../../../../lib/transcripts/queries";
import { requirePageAccount } from "../../../../lib/auth/account";
import { LibraryNav } from "../../../transcripts/library-nav";
import { ListPager, pageNumber, TranscriptList } from "../../../transcripts/list-view";

export default async function ProfilePage({ params, searchParams }: PageProps<"/admin/profiles/[id]">) {
  const account = await requirePageAccount(true);
  const { id } = await params;
  if (!uuidPattern.test(id)) notFound();
  const page = pageNumber((await searchParams).page);
  const profile = await account.client.from("profiles")
    .select("id,role,caption_size,high_contrast,auto_scroll,created_at").eq("id", id).maybeSingle();
  if (!profile.error && !profile.data) notFound();

  const start = (page - 1) * pageSize;
  const records = profile.data && await account.client.from("transcripts")
    .select(summaryFields, { count: "exact" })
    .eq("owner_id", id).order("created_at", { ascending: false }).order("id", { ascending: false })
    .range(start, start + pageSize - 1);

  return (
    <main className="mx-auto max-w-4xl px-6 py-12">
      <LibraryNav isAdmin />
      <h1 className="mb-5 text-4xl font-semibold tracking-tight">Application profile</h1>
      {profile.error || !profile.data ? <p role="alert">Could not load this profile. Reload this page to try again.</p> : <>
        <dl className="mb-8 grid grid-cols-[auto_1fr] gap-x-5 gap-y-2">
          <dt>Profile ID</dt><dd className="break-all">{profile.data.id}</dd>
          <dt>Role</dt><dd>{profile.data.role === "admin" ? "Administrator" : "Standard user"}</dd>
          <dt>Joined</dt><dd><time dateTime={profile.data.created_at}>{profile.data.created_at.slice(0, 10)}</time></dd>
          <dt>Caption size</dt><dd>{profile.data.caption_size}</dd>
          <dt>High contrast</dt><dd>{profile.data.high_contrast ? "On" : "Off"}</dd>
          <dt>Auto-scroll</dt><dd>{profile.data.auto_scroll ? "On" : "Off"}</dd>
        </dl>
        <h2 className="mb-4 text-2xl font-semibold">Saved transcripts{records?.count != null && `: ${records.count}`}</h2>
        {!records || records.error ? <p role="alert">Could not load transcripts. Reload this page to try again.</p> : <>
          <TranscriptList records={records.data} page={page} />
          <ListPager label="Profile transcript pages" page={page} hasMore={page * pageSize < (records.count ?? 0)}
            href={n => `/admin/profiles/${id}?page=${n}`} />
        </>}
      </>}
    </main>
  );
}
