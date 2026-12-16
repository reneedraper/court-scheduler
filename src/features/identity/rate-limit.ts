import "server-only";

import { createHash } from "node:crypto";

import { sql } from "drizzle-orm";

import type { Db } from "@/db/client";
import { rateLimits } from "@/db/schema";

// Per-IP limits on texting and checking codes. Supabase's own per-IP
// limits see our server's address, not the visitor's, so they are one
// bucket for everyone: without these, one script could use them up and
// stop every visitor signing in (security review, 2026-12-16).

export interface Limit {
  /** Which limit, e.g. "code-send". */
  name: string;
  /** Requests allowed in one window. */
  max: number;
  windowSeconds: number;
}

/**
 * Counts one request from `client` and says whether it is within the
 * limit. Fixed windows: the first request after a window ends starts a
 * new one. One atomic upsert, so concurrent requests can't lose counts.
 */
export async function allowRequest(
  db: Db,
  limit: Limit,
  client: string,
  now: Date = new Date(),
): Promise<boolean> {
  // ISO strings: a Date inside sql`` isn't sent as a timestamp.
  const windowStart = sql`${new Date(now.getTime() - limit.windowSeconds * 1000).toISOString()}::timestamptz`;
  const at = sql`${now.toISOString()}::timestamptz`;
  const [row] = await db
    .insert(rateLimits)
    .values({
      key: `${limit.name}:${hashClient(client)}`,
      hits: 1,
      windowStartedAt: now,
    })
    .onConflictDoUpdate({
      target: rateLimits.key,
      set: {
        hits: sql`case when ${rateLimits.windowStartedAt} <= ${windowStart} then 1 else ${rateLimits.hits} + 1 end`,
        windowStartedAt: sql`case when ${rateLimits.windowStartedAt} <= ${windowStart} then ${at} else ${rateLimits.windowStartedAt} end`,
      },
    })
    .returning({ hits: rateLimits.hits });
  return row!.hits <= limit.max;
}

/** IPs are personal data: keep a hash, not the address. */
function hashClient(client: string): string {
  return createHash("sha256").update(client).digest("base64url").slice(0, 22);
}

/**
 * The visitor's IP from the request headers. On Vercel the platform sets
 * x-forwarded-for itself, so a visitor can't choose it; behind another
 * proxy, check it does the same. No header (local dev) is one client.
 */
export function clientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || headers.get("x-real-ip")?.trim() || "unknown";
}
