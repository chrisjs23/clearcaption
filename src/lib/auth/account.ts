import "server-only";
import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { getAuthConfig } from "./config";

type Account =
  | { status: 200; client: SupabaseClient; id: string; role: "user" | "admin" }
  | { status: 401 | 403 | 503 };

export async function getAccount(): Promise<Account> {
  const jar = await cookies();
  const config = getAuthConfig();
  if (!config) return { status: 503 };
  const client = createServerClient(config.url, config.key, {
    // Proxy handles response cookies. Each server render reads the forwarded session.
    cookies: { getAll: () => jar.getAll(), setAll() {} },
  });
  const { data, error } = await client.auth.getUser();
  if (error || !data.user) {
    if (error && (error.status === 0 || error.status === 429 || (error.status ?? 0) >= 500)) {
      return { status: 503 };
    }
    return { status: 401 };
  }

  const profile = await client.from("profiles").select("role").eq("id", data.user.id).maybeSingle();
  if (profile.error) return { status: 503 };
  const role: unknown = profile.data?.role;
  if (role !== "user" && role !== "admin") return { status: 403 };
  return { status: 200, client, id: data.user.id, role };
}

export async function requirePageAccount(adminOnly = false) {
  const account = await getAccount();
  if (account.status === 401) redirect("/sign-in");
  if (account.status === 503) redirect("/sign-in?unavailable=1");
  if (account.status !== 200 || (adminOnly && account.role !== "admin")) notFound();
  return account;
}

export async function getProfileCount(client: SupabaseClient) {
  return client.from("profiles").select("id", { head: true, count: "exact" });
}
