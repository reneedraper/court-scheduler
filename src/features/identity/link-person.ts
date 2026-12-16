import "server-only";

import { and, asc, eq, isNull, or, sql } from "drizzle-orm";

import type { Db } from "@/db/client";
import { people } from "@/db/schema";

import type { E164 } from "./phone";

export interface SignInDetails {
  /** The Supabase Auth user for this phone (the JWT's `sub`). */
  authUserId: string;
  phone: E164;
  firstName: string;
  lastName: string;
}

/**
 * Finds or creates the person signing in, linked to their phone's sign-in
 * account. Called after the code checks out, so the phone is proven.
 *
 * A person matches on phone plus first and last name (any case, extra
 * spaces ignored), so Dana and Eli Whitfield sharing a phone stay two
 * people. Someone already linked to this account wins over an unlinked
 * record; among equals, the oldest wins. Matching them to club members is
 * a separate step.
 */
export async function linkPersonAtSignIn(
  db: Db,
  details: SignInDetails,
): Promise<string> {
  const firstName = tidyName(details.firstName);
  const lastName = tidyName(details.lastName);

  return db.transaction(async (tx) => {
    // Two sign-ins for the same phone at once must not both create the
    // person. A transaction-level lock, because the pooler drops session
    // locks between transactions.
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${signInLockKey(details.phone)}, 0))`,
    );

    const [match] = await tx
      .select({ id: people.id, authUserId: people.authUserId })
      .from(people)
      .where(
        and(
          eq(people.phoneE164, details.phone),
          sql`lower(${people.firstName}) = lower(${firstName})`,
          sql`lower(${people.lastName}) = lower(${lastName})`,
          or(
            isNull(people.authUserId),
            eq(people.authUserId, details.authUserId),
          ),
        ),
      )
      .orderBy(
        sql`${people.authUserId} is null`,
        asc(people.createdAt),
        asc(people.id),
      )
      .limit(1);

    if (match) {
      if (match.authUserId === null) {
        await tx
          .update(people)
          .set({ authUserId: details.authUserId })
          .where(eq(people.id, match.id));
      }
      return match.id;
    }

    const [created] = await tx
      .insert(people)
      .values({
        firstName,
        lastName,
        phoneE164: details.phone,
        authUserId: details.authUserId,
      })
      .returning({ id: people.id });
    return created.id;
  });
}

/** The advisory lock that serializes sign-ins for one phone. */
export function signInLockKey(phone: E164): string {
  return `sign-in:${phone}`;
}

/** Trims and collapses inner whitespace: " Mary  Ann " → "Mary Ann". */
export function tidyName(name: string): string {
  return name.trim().replace(/\s+/g, " ");
}
