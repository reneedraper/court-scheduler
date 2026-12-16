import "server-only";

import { and, eq, gt, isNull, or, sql } from "drizzle-orm";

import { authSessions } from "@/db/auth-schema";
import type { Db } from "@/db/client";
import { people, sessionPeople } from "@/db/schema";

/**
 * Sessions end one hour after sign-in, active or not. Supabase's time-box
 * is only checked when a token refreshes, so a session can outlive it by
 * up to one token lifetime; this check closes that gap on every request.
 */
export const SESSION_MAX_AGE_MS = 60 * 60 * 1000;

/** The ids from the signed-in user's verified JWT (`session_id`, `sub`). */
export interface SessionRef {
  sessionId: string;
  userId: string;
}

export type SessionPerson =
  /** Too old, ended, or not this user's session: sign them out. */
  | { status: "expired" }
  /** Signed in, but hasn't said who they are yet: ask for their name. */
  | { status: "no-person" }
  | {
      status: "ok";
      person: { id: string; firstName: string; lastName: string };
    };

/** A live session: this user's, under an hour old and not ended. */
function liveSession(ref: SessionRef, now: Date) {
  return and(
    eq(authSessions.id, ref.sessionId),
    eq(authSessions.userId, ref.userId),
    gt(authSessions.createdAt, new Date(now.getTime() - SESSION_MAX_AGE_MS)),
    or(isNull(authSessions.notAfter), gt(authSessions.notAfter, now)),
  );
}

/**
 * Who this session is acting as. A person counts only while they are still
 * linked to the session's sign-in account, so a stale or forged row in
 * session_people can't hand one phone's session someone else's bookings.
 */
export async function findSessionPerson(
  db: Db,
  ref: SessionRef,
  now = new Date(),
): Promise<SessionPerson> {
  const [row] = await db
    .select({
      personId: people.id,
      firstName: people.firstName,
      lastName: people.lastName,
    })
    .from(authSessions)
    .leftJoin(sessionPeople, eq(sessionPeople.sessionId, authSessions.id))
    .leftJoin(
      people,
      and(
        eq(people.id, sessionPeople.personId),
        eq(people.authUserId, authSessions.userId),
      ),
    )
    .where(liveSession(ref, now));

  if (!row) return { status: "expired" };
  if (row.personId === null) return { status: "no-person" };
  return {
    status: "ok",
    person: {
      id: row.personId,
      firstName: row.firstName ?? "",
      lastName: row.lastName ?? "",
    },
  };
}

/**
 * Sets who this session is acting as, replacing any earlier choice. Does
 * nothing and returns false unless the session is live and the person is
 * linked to the session's sign-in account. One statement, so the check and
 * the write can't be split by another request.
 */
export async function chooseSessionPerson(
  db: Db,
  ref: SessionRef,
  personId: string,
  now = new Date(),
): Promise<boolean> {
  const written = await db
    .insert(sessionPeople)
    .select(
      db
        .select({
          sessionId: authSessions.id,
          personId: people.id,
          createdAt: sql<Date>`now()`.as("created_at"),
          updatedAt: sql<Date>`now()`.as("updated_at"),
        })
        .from(authSessions)
        .innerJoin(people, eq(people.authUserId, authSessions.userId))
        .where(and(liveSession(ref, now), eq(people.id, personId))),
    )
    .onConflictDoUpdate({
      target: sessionPeople.sessionId,
      set: { personId: sql`excluded.person_id`, updatedAt: sql`now()` },
    })
    .returning({ sessionId: sessionPeople.sessionId });
  return written.length === 1;
}
