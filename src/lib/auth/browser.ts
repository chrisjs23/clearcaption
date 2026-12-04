import { createBrowserClient } from "@supabase/ssr";
import { getAuthConfig } from "./config";

export function browserClient() {
  const config = getAuthConfig();
  if (!config) throw new Error("Account access is unavailable.");
  return createBrowserClient(config.url, config.key, {
    cookieOptions: { secure: window.location.protocol === "https:", sameSite: "lax" },
    auth: { detectSessionInUrl: false },
  });
}
