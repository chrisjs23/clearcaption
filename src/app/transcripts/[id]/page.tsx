import { notFound } from "next/navigation";
import { requirePageAccount } from "../../../lib/auth/account";
import { readTranscript } from "../../../lib/transcripts/queries";
import { LibraryNav } from "../library-nav";
import { TranscriptDetail } from "./transcript-detail";

export default async function TranscriptPage({ params }: PageProps<"/transcripts/[id]">) {
  const account = await requirePageAccount();
  const { id } = await params;
  const record = await readTranscript(account, id);
  if (record.status === 404) notFound();
  if (record.status !== 200) return (
    <main className="mx-auto max-w-4xl px-6 py-12">
      <LibraryNav isAdmin={account.role === "admin"} />
      <h1 className="mb-4 text-4xl font-semibold tracking-tight">Saved transcript</h1>
      <p role="alert">Could not load this transcript. Reload this page to try again.</p>
    </main>
  );
  return <TranscriptDetail key={record.data.id} transcript={record.data}
    isOwner={record.data.owner_id === account.id} isAdmin={account.role === "admin"} />;
}
