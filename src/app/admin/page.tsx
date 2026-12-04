import Link from "next/link";
import { Suspense } from "react";
import { requirePageAccount } from "../../lib/auth/account";
import { pageSize, summaryFields } from "../../lib/transcripts/queries";
import { LibraryNav } from "../transcripts/library-nav";
import { ListPager, pageNumber, TranscriptList } from "../transcripts/list-view";

async function DashboardLists({ account, profilesPage, transcriptsPage }: {
  account: Awaited<ReturnType<typeof requirePageAccount>>;
  profilesPage: number;
  transcriptsPage: number;
}) {
  const profilesStart = (profilesPage - 1) * pageSize;
  const transcriptsStart = (transcriptsPage - 1) * pageSize;
  const [profiles, transcripts] = await Promise.all([
    account.client.from("profiles").select("id,role,created_at", { count: "exact" })
      .order("created_at", { ascending: false }).order("id", { ascending: false })
      .range(profilesStart, profilesStart + pageSize - 1),
    account.client.from("transcripts").select(summaryFields, { count: "exact" })
      .order("created_at", { ascending: false }).order("id", { ascending: false })
      .range(transcriptsStart, transcriptsStart + pageSize - 1),
  ]);
  return <>
    <section className="mb-10" aria-labelledby="profiles-heading">
      <h2 id="profiles-heading" className="mb-4 text-2xl font-semibold">Application profiles{profiles.count !== null && `: ${profiles.count}`}</h2>
      {profiles.error ? <p role="alert">Could not load profiles. Reload this page to try again.</p> : <>
        {profiles.data.length ? (
          <ul className="divide-y divide-teal-900/20 border-y border-teal-900/20">
            {profiles.data.map(profile => <li key={profile.id} className="py-3">
              <Link className="break-all font-semibold text-teal-900 underline" href={`/admin/profiles/${profile.id}`}>{profile.id}</Link>
              <p className="mt-1 text-sm">{profile.role === "admin" ? "Administrator" : "Standard user"} · Joined <time dateTime={profile.created_at}>{profile.created_at.slice(0, 10)}</time></p>
            </li>)}
          </ul>
        ) : <p>No profiles on this page.</p>}
        <ListPager label="Profile pages" page={profilesPage} hasMore={profilesPage * pageSize < (profiles.count ?? 0)}
          href={n => `/admin?profilesPage=${n}&transcriptsPage=${transcriptsPage}`} />
      </>}
    </section>
    <section aria-labelledby="transcripts-heading">
      <h2 id="transcripts-heading" className="mb-4 text-2xl font-semibold">Saved transcripts{transcripts.count !== null && `: ${transcripts.count}`}</h2>
      {transcripts.error ? <p role="alert">Could not load saved transcripts. Reload this page to try again.</p> : <>
        <TranscriptList page={transcriptsPage} records={transcripts.data} showOwners />
        <ListPager label="Saved transcript pages" page={transcriptsPage} hasMore={transcriptsPage * pageSize < (transcripts.count ?? 0)}
          href={n => `/admin?profilesPage=${profilesPage}&transcriptsPage=${n}#transcripts-heading`} />
      </>}
    </section>
  </>;
}

export default async function AdminPage({ searchParams }: PageProps<"/admin">) {
  const account = await requirePageAccount(true);
  const query = await searchParams;
  const profilesPage = pageNumber(query.profilesPage);
  const transcriptsPage = pageNumber(query.transcriptsPage);
  return (
    <main className="mx-auto max-w-4xl px-6 py-12">
      <LibraryNav isAdmin current="admin" />
      <h1 className="mb-7 text-4xl font-semibold tracking-tight">Administration</h1>
      <Suspense key={`${profilesPage}-${transcriptsPage}`} fallback={<p role="status">Loading profiles and transcripts…</p>}>
        <DashboardLists account={account} profilesPage={profilesPage} transcriptsPage={transcriptsPage} />
      </Suspense>
    </main>
  );
}
