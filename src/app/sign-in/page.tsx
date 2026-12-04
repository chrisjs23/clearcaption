import Link from "next/link";
import { getAuthConfig } from "../../lib/auth/config";
import { SignInForm } from "./sign-in-form";

export default async function SignInPage({ searchParams }: {
  searchParams: Promise<{ unavailable?: string }>;
}) {
  const { unavailable } = await searchParams;
  const configured = Boolean(getAuthConfig());
  return (
    <main className="mx-auto max-w-lg px-6 py-16">
      <p className="mb-3 font-semibold text-teal-800">ClearCaption</p>
      <h1 className="mb-6 text-4xl font-semibold tracking-tight">Sign in</h1>
      {(unavailable || !configured) && <p role="alert" className="mb-4">
        Account access is temporarily unavailable. Please try again later.
      </p>}
      {configured && <SignInForm />}
      <Link href="/compatibility" className="mt-6 inline-block underline">Browser compatibility</Link>
    </main>
  );
}
