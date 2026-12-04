import Link from "next/link";
import { getProfileCount, requirePageAccount } from "../../lib/auth/account";
import { SignOutButton } from "../sign-out-button";

export default async function AdminPage() {
  const account = await requirePageAccount(true);
  const profiles = await getProfileCount(account.client);
  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <header className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <p className="font-semibold text-teal-800">ClearCaption</p>
        <nav aria-label="Account and workspace" className="flex flex-wrap items-center gap-4">
          <Link href="/transcribe" className="underline">Transcription workspace</Link>
          <SignOutButton />
        </nav>
      </header>
      <h1 className="mb-4 text-4xl font-semibold tracking-tight">Administration</h1>
      {profiles.error ? <p role="alert">Could not load the profile count. Please reload to try again.</p>
        : <p>Application profiles: {profiles.count}</p>}
    </main>
  );
}
