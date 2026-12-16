import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { env } from "@/env";

/**
 * Refreshes the Supabase session cookie on each page request, since
 * Server Components can't write cookies. It protects nothing: pages and
 * actions check the session themselves (getCurrentPerson).
 */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const key = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  // Not configured: nothing to refresh. Sign-in explains what's missing.
  if (!url || !key) return response;

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
        // Stops a CDN caching a response that carries someone's session.
        for (const [header, value] of Object.entries(headers)) {
          response.headers.set(header, value);
        }
      },
    },
  });

  // Nothing between creating the client and this call: it's what
  // refreshes an expired token (Supabase's SSR guide).
  await supabase.auth.getClaims();
  return response;
}

export const config = {
  matcher: [
    // Skip static files, images and API routes (the send-sms hook has no
    // session to refresh).
    "/((?!api/|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
