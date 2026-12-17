import "server-only";

import { and, eq, sql } from "drizzle-orm";

import type { ClubAdapter, ClubMember } from "@/clubs/adapter";
import type { Db } from "@/db/client";
import { clubMembers, people } from "@/db/schema";
import type { E164 } from "@/features/identity/phone";

import { matchByPhone, pickDuplicate, trustMemberId } from "./member-match";
import { describeError } from "@/lib/describe-error";

// Finds the member record a person books under at each club, silently and
// only after their phone is verified (decisions.md: never show other
// members' details). The ladder, per club:
//   1. a record already linked to the person (no club call),
//   2. the member number they typed, if the club knows it, it has their
//      verified phone, and no other person of ours books under it,
//   3. members on their verified phone with their name,
//   4. nobody on the phone: create one, but only at the club we book.
// Members on the phone under another name block that club: no guessing,
// and no near-duplicate records.

export interface BookingPerson {
  id: string;
  firstName: string;
  lastName: string;
  phone: E164;
  birthDate: string | null;
}

export type ClubIdentity =
  | { kind: "member"; rowId: string; externalId: string }
  | { kind: "create" }
  | { kind: "name_mismatch" }
  /** The club failed while we looked. */
  | { kind: "unavailable" };

export interface Identities {
  byClub: Map<string, ClubIdentity>;
  /** Known about the person from any club, for creating a member elsewhere. */
  hints: { birthDate?: string; email?: string };
}

export async function loadBookingPerson(
  db: Db,
  personId: string,
): Promise<BookingPerson | null> {
  const [row] = await db
    .select({
      id: people.id,
      firstName: people.firstName,
      lastName: people.lastName,
      phone: people.phoneE164,
      birthDate: people.birthDate,
    })
    .from(people)
    .where(eq(people.id, personId));
  return row ? { ...row, phone: row.phone as E164 } : null;
}

/**
 * The person's identity at each of `adapters`' clubs. Clubs are asked in
 * parallel; a club that fails is "unavailable", never an error.
 */
export async function resolveIdentities(
  db: Db,
  adapters: readonly ClubAdapter[],
  person: BookingPerson,
  memberId: string | undefined,
  log: (message: string) => void = console.warn,
): Promise<Identities> {
  const linked = await db
    .select()
    .from(clubMembers)
    .where(eq(clubMembers.personId, person.id));

  type Found =
    | { kind: "matches"; members: ClubMember[] }
    | { kind: "create" | "name_mismatch" | "unavailable" };

  const found = await Promise.all(
    adapters.map(async (adapter): Promise<[string, Found]> => {
      const { clubId } = adapter;
      const mine = linked.filter((row) => row.clubId === clubId);
      if (mine.length > 0) {
        return [clubId, { kind: "matches", members: mine.map(rowToMember) }];
      }
      try {
        if (memberId) {
          const byId = await adapter.getMember(memberId);
          if (
            byId &&
            trustMemberId(person.phone, byId) &&
            !(await linkedToSomeoneElse(db, clubId, byId.externalId, person.id))
          ) {
            return [clubId, { kind: "matches", members: [byId] }];
          }
        }
        const match = matchByPhone(
          person,
          person.phone,
          await adapter.findMembersByPhone(person.phone),
        );
        return [
          clubId,
          match.kind === "match"
            ? { kind: "matches", members: match.members }
            : { kind: match.kind === "none" ? "create" : "name_mismatch" },
        ];
      } catch (error) {
        log(`${clubId}: member lookup failed: ${describeError(error)}`);
        return [clubId, { kind: "unavailable" }];
      }
    }),
  );

  // Birth dates we're sure of, to pick between duplicate records.
  const known = new Set<string>();
  if (person.birthDate) known.add(person.birthDate);
  for (const [, f] of found) {
    if (f.kind === "matches" && f.members.length === 1) {
      const birthDate = f.members[0]!.birthDate;
      if (birthDate) known.add(birthDate);
    }
  }

  const hints: Identities["hints"] = {};
  if (person.birthDate) hints.birthDate = person.birthDate;
  const chosen = new Map(
    found.flatMap(([clubId, f]) =>
      f.kind === "matches" ? [[clubId, pickDuplicate(f.members, known)]] : [],
    ),
  );
  for (const member of chosen.values()) {
    hints.birthDate ??= member.birthDate ?? undefined;
    hints.email ??= member.email ?? undefined;
  }

  // Each club's record saved and linked at once, not one after another.
  const byClub = new Map<string, ClubIdentity>(
    await Promise.all(
      found.map(async ([clubId, f]): Promise<[string, ClubIdentity]> => {
        const member = chosen.get(clubId);
        if (f.kind === "matches" && member) {
          const rowId = await saveMember(db, clubId, member, person.id, false);
          return [
            clubId,
            { kind: "member", rowId, externalId: member.externalId },
          ];
        }
        return [
          clubId,
          { kind: f.kind === "matches" ? "unavailable" : f.kind },
        ];
      }),
    ),
  );
  return { byClub, hints };
}

/**
 * Links the club record behind a member number typed at sign-in, on the
 * same terms as at booking (it must have the verified phone, and no other
 * person of ours may book under it), so later bookings use it without
 * asking. Records on the phone under the person's name are linked too, as a
 * booking would. Creates nothing at any club, and a club that fails is
 * skipped.
 */
export async function linkMemberNumber(
  db: Db,
  adapters: readonly ClubAdapter[],
  personId: string,
  memberId: string,
  log: (message: string) => void = console.warn,
): Promise<void> {
  const person = await loadBookingPerson(db, personId);
  if (!person) return;
  await resolveIdentities(db, adapters, person, memberId, log);
}

export type EnsureResult =
  | { kind: "member"; rowId: string; externalId: string }
  /** The club refused the details. */
  | { kind: "rejected"; reason: string };

/**
 * Creates the person's member record at the club we are about to book.
 * Throws ClubError when the club fails (for a write: we don't know if it
 * created one; a later lookup finds it).
 */
export async function createClubMember(
  db: Db,
  adapter: ClubAdapter,
  person: BookingPerson,
  hints: Identities["hints"],
): Promise<EnsureResult> {
  const result = await adapter.createMember({
    firstName: person.firstName,
    lastName: person.lastName,
    phone: person.phone,
    ...(hints.birthDate ? { birthDate: hints.birthDate } : {}),
    ...(hints.email ? { email: hints.email } : {}),
  });
  switch (result.kind) {
    case "created":
      return {
        kind: "member",
        rowId: await saveMember(
          db,
          adapter.clubId,
          result.member,
          person.id,
          true,
        ),
        externalId: result.member.externalId,
      };
    case "exists": {
      // Northside's duplicate guard: it already has them (a race with
      // another of their requests). Book under that record.
      const member: ClubMember = {
        externalId: result.externalId,
        firstName: person.firstName,
        lastName: person.lastName,
        phoneRaw: person.phone,
        phoneE164: person.phone,
        email: null,
        birthDate: null,
      };
      return {
        kind: "member",
        rowId: await saveMember(db, adapter.clubId, member, person.id, false),
        externalId: result.externalId,
      };
    }
    case "rejected":
      return { kind: "rejected", reason: result.reason };
  }
}

/**
 * True when our copy of this club record already belongs to another
 * person. A second name on the same phone mustn't book under the first
 * person's record by typing its number.
 */
async function linkedToSomeoneElse(
  db: Db,
  clubId: string,
  externalId: string,
  personId: string,
): Promise<boolean> {
  const [row] = await db
    .select({ personId: clubMembers.personId })
    .from(clubMembers)
    .where(
      and(
        eq(clubMembers.clubId, clubId),
        eq(clubMembers.externalId, externalId),
      ),
    );
  return row?.personId != null && row.personId !== personId;
}

/**
 * Upserts a club's member record and links it to the person, unless it
 * is already linked to someone. Returns our row id.
 */
async function saveMember(
  db: Db,
  clubId: string,
  member: ClubMember,
  personId: string,
  createdByUs: boolean,
): Promise<string> {
  const [row] = await db
    .insert(clubMembers)
    .values({
      clubId,
      externalId: member.externalId,
      personId,
      firstName: member.firstName,
      lastName: member.lastName,
      phoneRaw: member.phoneRaw,
      phoneE164: member.phoneE164,
      email: member.email,
      birthDate: member.birthDate,
      createdByUs,
    })
    .onConflictDoUpdate({
      target: [clubMembers.clubId, clubMembers.externalId],
      set: {
        personId: sql`coalesce(${clubMembers.personId}, excluded.person_id)`,
        createdByUs: sql`${clubMembers.createdByUs} or excluded.created_by_us`,
        syncedAt: sql`now()`,
      },
    })
    .returning({ id: clubMembers.id });
  return row!.id;
}

function rowToMember(row: typeof clubMembers.$inferSelect): ClubMember {
  return {
    externalId: row.externalId,
    firstName: row.firstName,
    lastName: row.lastName,
    phoneRaw: row.phoneRaw,
    phoneE164: row.phoneE164 as E164 | null,
    email: row.email,
    birthDate: row.birthDate,
  };
}
