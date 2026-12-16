import "server-only";

import { and, eq, gt, isNotNull, ne, or, sql } from "drizzle-orm";
import type { Temporal } from "temporal-polyfill";

import type { Db } from "@/db/client";
import { clubs } from "@/db/schema";

import type { CircuitBreaker } from "./gather-slots";

/** Failures in a row before a club is skipped. */
export const FAILURE_THRESHOLD = 3;
/** How long a club is skipped once its circuit opens. */
export const COOL_DOWN_SECONDS = 30;

/**
 * Circuit breaker state in the clubs table, shared by every serverless
 * instance. Each change is one atomic UPDATE, so instances failing at the
 * same moment can't lose each other's counts.
 *
 * After the cool-down the next request tries the club again (half-open).
 * The failure count is still at the threshold, so one more failure opens
 * the circuit straight away; one success closes it.
 */
export function createCircuitBreaker(db: Db): CircuitBreaker {
  return {
    async openClubIds(now) {
      const rows = await db
        .select({ id: clubs.id })
        .from(clubs)
        .where(gt(clubs.openUntil, toDate(now)));
      return new Set(rows.map((r) => r.id));
    },

    async recordSuccess(clubId) {
      // Only write when there is something to reset: success is the
      // common case and shouldn't cost a write every time.
      await db
        .update(clubs)
        .set({ failureCount: 0, openUntil: null })
        .where(
          and(
            eq(clubs.id, clubId),
            or(ne(clubs.failureCount, 0), isNotNull(clubs.openUntil)),
          ),
        );
    },

    async recordFailure(clubId, now) {
      const openUntil = toDate(now.add({ seconds: COOL_DOWN_SECONDS }));
      await db
        .update(clubs)
        .set({
          failureCount: sql`${clubs.failureCount} + 1`,
          openUntil: sql`case when ${clubs.failureCount} + 1 >= ${FAILURE_THRESHOLD} then ${openUntil.toISOString()}::timestamptz else ${clubs.openUntil} end`,
        })
        .where(eq(clubs.id, clubId));
    },
  };
}

function toDate(instant: Temporal.Instant): Date {
  return new Date(instant.epochMilliseconds);
}
