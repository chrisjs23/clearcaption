"use client";

import { useState, type FormEvent } from "react";
import { browserClient } from "../../lib/auth/browser";

export function SignInForm() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    setError("");
    setPending(true);
    try {
      const result = await browserClient().auth.signInWithPassword({ email, password });
      if (!result.error) {
        window.location.replace("/transcribe");
        return;
      }
      setError(result.error.code === "invalid_credentials"
        ? "Email or password is incorrect."
        : "Sign-in is unavailable. Please try again.");
    } catch {
      setError("Sign-in is unavailable. Please try again.");
    }
    setPending(false);
  }

  return (
    <form method="post" onSubmit={signIn} className="grid gap-2">
      <label htmlFor="email" className="font-semibold">Email</label>
      <input id="email" name="email" type="email" autoComplete="username" required
        className="mb-2 rounded border border-teal-900/40 bg-white px-3 py-2" />
      <label htmlFor="password" className="font-semibold">Password</label>
      <input id="password" name="password" type="password" autoComplete="current-password" required
        className="mb-2 rounded border border-teal-900/40 bg-white px-3 py-2" />
      {error && <p role="alert">{error}</p>}
      <button disabled={pending} className="justify-self-start rounded-lg bg-teal-900 px-5 py-2 font-semibold text-white disabled:opacity-60">
        {pending ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
