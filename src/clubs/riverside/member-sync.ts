import "server-only";

import { and, eq, sql } from "drizzle-orm";
import { Temporal } from "temporal-polyfill";

import type { Db } from "@/db/client";
import { clubMembers, clubs } from "@/db/schema";
import { toE164, type E164 } from "@/features/identity/phone";

import type { ClubMember } from "../adapter";
import type { RiversideMemberStore } from "./adapter";
import type { RiversideClient, RiversideMember } from "./client";

const PAGE_SIZE = 100;
/** Stops a misbehaving API (hasMore forever) from looping without end. */
const MAX_PAGES = 100;
/**
 * Members per insert: 8 values each stays far under Postgres's 65,535
 * parameters a query (a first sync can bring up to 10,000 members).
 */
const UPSERT_CHUNK = 500;

/**
 * Copies new and changed Riverside members into club_members. Riverside
 * has no member search, so we keep our own copy and sync it right before
 * each identity match (no cron: the app is only online for a few days).
 *
 * Safe to run twice at once: club pages are fetched with no transaction
 * open (we never hold a DB transaction across a club call), then written
 * in one short transaction with idempotent upserts, and the cursor only
 * moves forward. Two overlapping syncs just do the same work twice.
 */
export async function syncRiversideMembers(
  db: Db,
  clubId: string,
  client: RiversideClient,
): Promise<{ synced: number }> {
  const [club] = await db
    .select({ cursor: clubs.memberSyncCursor })
    .from(clubs)
    .where(eq(clubs.id, clubId));
  if (!club) throw new Error(`Unknown club ${clubId}`);

  // Ask from one second before the cursor: Riverside's "updated since"
  // might be strictly after, and members changed in the same second as
  // the cursor must not be skipped. Re-reading a few is harmless.
  const updatedSince = club.cursor
    ? Temporal.Instant.fromEpochMilliseconds(club.cursor.getTime())
        .subtract({ seconds: 1 })
        .toString()
    : undefined;

  const byNumber = new Map<number, RiversideMember>();
  for (let page = 1; page <= MAX_PAGES; page++) {
    const result = await client.listMembers({
      updatedSince,
      page,
      pageSize: PAGE_SIZE,
    });
    // Later pages hold later changes, so the last copy of a member wins.
    for (const member of result.members)
      byNumber.set(member.memberNumber, member);
    if (!result.hasMore) break;
  }
  const members = [...byNumber.values()];
  if (members.length === 0) return { synced: 0 };

  const newest = members.reduce((latest, member) =>
    Temporal.Instant.compare(member.updatedAt, latest.updatedAt) > 0
      ? member
      : latest,
  ).updatedAt;

  await db.transaction(async (tx) => {
    for (let i = 0; i < members.length; i += UPSERT_CHUNK) {
      await upsertMembers(tx, clubId, members.slice(i, i + UPSERT_CHUNK));
    }
    await tx
      .update(clubs)
      .set({
        memberSyncCursor: sql`greatest(${clubs.memberSyncCursor}, ${newest}::timestamptz)`,
      })
      .where(eq(clubs.id, clubId));
  });

  return { synced: members.length };
}

/** Idempotent: inserts new members and refreshes known ones. */
async function upsertMembers(
  tx: Parameters<Parameters<Db["transaction"]>[0]>[0],
  clubId: string,
  members: readonly RiversideMember[],
): Promise<void> {
  await tx
    .insert(clubMembers)
    .values(
      members.map((member) => ({
        clubId,
        externalId: String(member.memberNumber),
        firstName: member.firstName,
        lastName: member.lastName,
        phoneRaw: member.phone,
        phoneE164: toE164(member.phone),
        email: member.email ?? null,
        birthDate: member.dateOfBirth ?? null,
      })),
    )
    .onConflictDoUpdate({
      target: [clubMembers.clubId, clubMembers.externalId],
      // person_id and created_by_us are ours, so they are left alone.
      set: {
        firstName: sql`excluded.first_name`,
        lastName: sql`excluded.last_name`,
        phoneRaw: sql`excluded.phone_raw`,
        phoneE164: sql`excluded.phone_e164`,
        email: sql`excluded.email`,
        birthDate: sql`excluded.birth_date`,
        syncedAt: sql`now()`,
      },
    });
}

/** Syncs, then looks the phone up in our copy. */
export function createRiversideMemberStore(
  db: Db,
  clubId: string,
  client: RiversideClient,
): RiversideMemberStore {
  return {
    async findByPhone(phone: E164): Promise<ClubMember[]> {
      await syncRiversideMembers(db, clubId, client);
      const rows = await db
        .select()
        .from(clubMembers)
        .where(
          and(eq(clubMembers.clubId, clubId), eq(clubMembers.phoneE164, phone)),
        );
      return rows.map((row) => ({
        externalId: row.externalId,
        firstName: row.firstName,
        lastName: row.lastName,
        phoneRaw: row.phoneRaw,
        phoneE164: row.phoneE164 as E164 | null,
        email: row.email,
        birthDate: row.birthDate,
      }));
    },
  };
}
