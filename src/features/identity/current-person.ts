import "server-only";

import { io } from "next/cache";
import { cache } from "react";

import { db } from "@/db/client";
import { env } from "@/env";

import { findSessionPerson } from "./session-person";
import { supabaseServerClient } from "./supabase-server";

export interface CurrentPerson {
  id: string;
  firstName: string;
  lastName: string;
}

/**
 * The person signed in on this device, or null. Checks the JWT signature
 * (getClaims, never getSession), then the 1-hour limit and the person in
 * one query. Cached per request, with no arguments so React.cache can
 * match calls.
 */
export const getCurrentPerson = cache(
  async (): Promise<CurrentPerson | null> => {
    // Always per request, never in the prerendered shell: it depends on
    // cookies and the clock (token expiry, the 1-hour limit), and on
    // settings that may only exist at runtime.
    await io();
    if (
      !env.NEXT_PUBLIC_SUPABASE_URL ||
      !env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
    ) {
      return null;
    }
    const supabase = await supabaseServerClient();
    const { data } = await supabase.auth.getClaims();
    const claims = data?.claims;
    if (!claims?.session_id || !claims.sub) return null;

    const found = await findSessionPerson(db, {
      sessionId: claims.session_id,
      userId: claims.sub,
    });
    return found.status === "ok" ? found.person : null;
  },
);
