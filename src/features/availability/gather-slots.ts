// Asks every club for open slots at once (the aggregator pattern). A club
// that is slow, failing or switched off by its circuit breaker is skipped
// and reported, so the others still show their times.
import type { Temporal } from "temporal-polyfill";

import type { ClubAdapter, OpenSlot, Sport } from "@/clubs/adapter";
import { ClubError } from "@/clubs/errors";

/**
 * The whole budget for one club, across all its calls. Riverside needs
 * several requests per answer, and each has its own 3 s timeout, so the
 * per-request timeout alone doesn't bound the club.
 */
export const CLUB_DEADLINE_MS = 3_000;

/**
 * - timeout: no answer within the deadline.
 * - error: the club failed (down, refused our key, unreadable answer).
 * - circuit_open: skipped without asking, after repeated failures.
 */
export type UnavailableReason = "timeout" | "error" | "circuit_open";

export type ClubSlotsResult =
  | { clubId: string; status: "ok"; slots: OpenSlot[] }
  | { clubId: string; status: "unavailable"; reason: UnavailableReason };

/** Where circuit breaker state lives (Postgres in the app). */
export interface CircuitBreaker {
  /** Clubs to skip right now. */
  openClubIds(now: Temporal.Instant): Promise<ReadonlySet<string>>;
  recordSuccess(clubId: string): Promise<void>;
  recordFailure(clubId: string, now: Temporal.Instant): Promise<void>;
}

export interface GatherOptions {
  date: Temporal.PlainDate;
  sport: Sport;
  now: Temporal.Instant;
  breaker: CircuitBreaker;
  deadlineMs?: number;
  /** Where failures are reported. Defaults to console.warn. */
  log?: (message: string) => void;
}

class DeadlineExceeded extends Error {}

/**
 * One result per adapter, in the adapters' order. Never throws for a club
 * problem: a failure, a timeout and an open circuit all come back as
 * "unavailable". If the breaker store itself fails, every club is asked
 * anyway: a broken breaker must not hide every time.
 */
export async function gatherClubSlots(
  adapters: readonly ClubAdapter[],
  options: GatherOptions,
): Promise<ClubSlotsResult[]> {
  const {
    date,
    sport,
    now,
    breaker,
    deadlineMs = CLUB_DEADLINE_MS,
    log = console.warn,
  } = options;

  const open = await breaker.openClubIds(now).catch((error: unknown) => {
    log(`Circuit breaker state unavailable: ${describe(error)}`);
    return new Set<string>();
  });

  return Promise.all(
    adapters.map(async (adapter): Promise<ClubSlotsResult> => {
      const { clubId } = adapter;
      if (open.has(clubId)) {
        return { clubId, status: "unavailable", reason: "circuit_open" };
      }

      try {
        const slots = await withDeadline(
          adapter.getOpenSlots(date, sport, now),
          deadlineMs,
        );
        await breaker.recordSuccess(clubId).catch((error: unknown) => {
          log(`${clubId}: recording success failed: ${describe(error)}`);
        });
        return { clubId, status: "ok", slots };
      } catch (error) {
        const reason = error instanceof DeadlineExceeded ? "timeout" : "error";
        log(`${clubId}: open slots ${reason}: ${describe(error)}`);
        await breaker.recordFailure(clubId, now).catch((e: unknown) => {
          log(`${clubId}: recording failure failed: ${describe(e)}`);
        });
        return { clubId, status: "unavailable", reason };
      }
    }),
  );
}

/** The promise's result, or DeadlineExceeded after `ms`. */
async function withDeadline<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new DeadlineExceeded(`no answer within ${ms} ms`)),
      ms,
    );
  });
  try {
    return await Promise.race([promise, deadline]);
  } finally {
    clearTimeout(timer);
  }
}

/** For logs. Open-slot calls carry a date and a sport, no personal data. */
function describe(error: unknown): string {
  if (error instanceof ClubError) return `${error.kind}: ${error.message}`;
  return error instanceof Error ? `${error.name}: ${error.message}` : "unknown";
}
