import { createServerClient, type SetAllCookies } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";
import { getAuthConfig } from "./lib/auth/config";

export async function proxy(request: NextRequest) {
  const config = getAuthConfig();
  if (!config) return NextResponse.next();

  // The page must see refreshed cookies on this request, and the browser on the next.
  const writes: Parameters<SetAllCookies>[0] = [];
  const headers = new Headers({ "Cache-Control": "private, no-store" });
  const client = createServerClient(config.url, config.key, {
    cookieOptions: { secure: request.nextUrl.protocol === "https:", sameSite: "lax" },
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookies, cacheHeaders) {
        for (const cookie of cookies) {
          request.cookies.set(cookie.name, cookie.value);
          writes.push(cookie);
        }
        for (const [name, value] of Object.entries(cacheHeaders)) headers.set(name, value);
      },
    },
  });
  await client.auth.getClaims();
  const response = NextResponse.next({ request });
  for (const { name, value, options } of writes) response.cookies.set(name, value, options);
  for (const [name, value] of headers) response.headers.set(name, value);
  return response;
}

export const config = { matcher: ["/transcribe/:path*", "/transcripts/:path*", "/admin/:path*", "/api/:path*"] };
