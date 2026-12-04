import { Suspense } from "react";
import { requirePageAccount } from "../../lib/auth/account";
import { listOwnTranscripts } from "../../lib/transcripts/queries";
import { LibraryNav } from "./library-nav";
import { ListPager, pageNumber, TranscriptList } from "./list-view";

async function PersonalRecords({ account, page }: {
  account: Awaited<ReturnType<typeof requirePageAccount>>;
  page: number;
}) {
  const result = await listOwnTranscripts(account, page);
  if (!result) return <p role="alert">Could not load your transcripts. Reload this page to try again.</p>;
  return <>
    <TranscriptList records={result.transcripts} page={page} />
    <ListPager label="Transcript pages" page={page} hasMore={result.hasMore}
      href={n => `/transcripts?page=${n}`} />
  </>;
}

export default async function LibraryPage({ searchParams }: PageProps<"/transcripts">) {
  const account = await requirePageAccount();
  const query = await searchParams;
  const page = pageNumber(query.page);
  return (
    <main className="mx-auto max-w-4xl px-6 py-12">
      <LibraryNav isAdmin={account.role === "admin"} current="library" />
      <h1 className="mb-6 text-4xl font-semibold tracking-tight">My transcripts</h1>
      {query.deleted === "1" && <p role="status" className="mb-4">Transcript deleted.</p>}
      <Suspense key={page} fallback={<p role="status">Loading transcripts…</p>}>
        <PersonalRecords account={account} page={page} />
      </Suspense>
    </main>
  );
}
