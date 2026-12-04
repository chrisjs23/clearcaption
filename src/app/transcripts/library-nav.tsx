"use client";

import Link from "next/link";
import { SignOutButton } from "../sign-out-button";

export function LibraryNav({ isAdmin, current, confirmLeave }: {
  isAdmin: boolean;
  current?: "library" | "admin";
  confirmLeave?: () => boolean;
}) {
  const links = [
    { href: "/transcribe", label: "Transcription workspace" },
    { href: "/transcripts", label: "My transcripts", current: current === "library" },
    ...(isAdmin ? [{ href: "/admin", label: "Administration", current: current === "admin" }] : []),
  ];
  return (
    <header className="mb-10 flex flex-wrap items-baseline justify-between gap-4">
      <p className="font-semibold text-teal-800">ClearCaption</p>
      <nav aria-label="Account and workspace" className="flex flex-wrap items-center gap-x-5 gap-y-2">
        {links.map(link => <Link key={link.href} className="underline" href={link.href}
          aria-current={link.current ? "page" : undefined}
          onNavigate={event => { if (confirmLeave && !confirmLeave()) event.preventDefault(); }}>
          {link.label}
        </Link>)}
        <SignOutButton confirmLeave={confirmLeave} />
      </nav>
    </header>
  );
}
