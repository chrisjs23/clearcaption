"use client";

import { useState } from "react";
import { browserClient } from "../lib/auth/browser";

export function SignOutButton({ confirmLeave }: { confirmLeave?: () => boolean }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function signOut() {
    if (confirmLeave && !confirmLeave()) return;
    setPending(true);
    try {
      const result = await browserClient().auth.signOut({ scope: "local" });
      if (!result.error) {
        window.location.replace("/sign-in");
        return;
      }
    } catch {
      // Display the same recoverable error as a failed service response.
    }
    setPending(false);
    setError("Could not sign out. Please try again.");
  }
  return <>
    <button type="button" className="underline" onClick={signOut} disabled={pending}>
      {pending ? "Signing out…" : "Sign out"}
    </button>
    {error && <span role="alert">{error}</span>}
  </>;
}
