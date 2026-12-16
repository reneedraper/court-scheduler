import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

import { authSessions, authUsers } from "./auth-schema";

// Every table enables row-level security with no policies. The app connects
// as the postgres role, which bypasses RLS, so this only shuts Supabase's
// public Data API (anon and authenticated roles) out of our tables.

const createdAt = timestamp({ withTimezone: true }).notNull().defaultNow();
const updatedAt = timestamp({ withTimezone: true })
  .notNull()
  .defaultNow()
  .$onUpdate(() => new Date());

export const sport = pgEnum("sport", ["tennis", "pickleball"]);

/**
 * holding: we reserved the slot in our DB and are about to call the club.
 * pending: we called the club and don't know the outcome yet (timeout).
 * confirmed: the club booked it.
 * failed: the club refused, or a stale hold was cleared.
 * cancelled: the club confirmed the cancellation.
 *
 * holding, pending and confirmed count as "taking the court" in the
 * exclusion constraints (see the hand-written migration).
 */
export const bookingStatus = pgEnum("booking_status", [
  "holding",
  "pending",
  "confirmed",
  "failed",
  "cancelled",
]);

/**
 * One row per club we book into. The adapter code lives in src/clubs/;
 * `adapter` picks which one. API keys are encrypted by the app
 * (AES-256-GCM) and added with a script, never in a migration.
 */
export const clubs = pgTable("clubs", {
  /** A short slug, e.g. "northside". */
  id: text().primaryKey(),
  name: text().notNull(),
  /** Which adapter talks to this club, e.g. "northside-v1". */
  adapter: text().notNull(),
  baseUrl: text().notNull(),
  apiKeyEncrypted: text().notNull(),
  /** IANA time zone from the club's own data, e.g. "America/Denver". */
  timezone: text().notNull(),
  enabled: boolean().notNull().default(true),
  /** Circuit breaker, shared by every serverless instance. */
  failureCount: integer().notNull().default(0),
  openUntil: timestamp({ withTimezone: true }),
  /** Riverside member sync: the newest updatedAt we have seen. */
  memberSyncCursor: timestamp({ withTimezone: true }),
  createdAt,
  updatedAt,
}).enableRLS();

/** One human, across every club. Links to their club member records. */
export const people = pgTable(
  "people",
  {
    id: uuid().primaryKey().defaultRandom(),
    firstName: text().notNull(),
    lastName: text().notNull(),
    /** Verified with a one-time code. Family members can share one. */
    phoneE164: text("phone_e164").notNull(),
    birthDate: date(),
    /**
     * The Supabase Auth user (one per phone number) this person signs in
     * with. Several people can share one when they share a phone, e.g.
     * Dana and Eli Whitfield. Null until they first verify a code.
     */
    authUserId: uuid().references(() => authUsers.id, {
      onDelete: "set null",
    }),
    createdAt,
    updatedAt,
  },
  (t) => [index().on(t.phoneE164), index().on(t.authUserId)],
).enableRLS();

/**
 * Which person each signed-in device is acting as. A sign-in account is a
 * phone, and a phone can belong to several people, so the person is chosen
 * per session (by the name typed at sign-in). Storing it on the shared
 * account would let Dana signing in on her laptop turn Eli's open session
 * on his phone into hers.
 *
 * Always read and write this through src/features/identity/session-person.ts,
 * which also checks the person belongs to the session's account.
 */
export const sessionPeople = pgTable(
  "session_people",
  {
    sessionId: uuid()
      .primaryKey()
      .references(() => authSessions.id, { onDelete: "cascade" }),
    personId: uuid()
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    createdAt,
    updatedAt,
  },
  (t) => [index().on(t.personId)],
).enableRLS();

/**
 * A member record at one club, copied from the club's API. A person can
 * have several at one club (Riverside has duplicates from the front desk).
 */
export const clubMembers = pgTable(
  "club_members",
  {
    id: uuid().primaryKey().defaultRandom(),
    clubId: text()
      .notNull()
      .references(() => clubs.id),
    /** The club's own id: Northside "mb_7d1w5k", Riverside "20002". */
    externalId: text().notNull(),
    personId: uuid().references(() => people.id, { onDelete: "set null" }),
    firstName: text().notNull(),
    lastName: text().notNull(),
    /** Exactly as the club returned it. */
    phoneRaw: text().notNull(),
    /** Null when the raw phone can't be parsed. */
    phoneE164: text("phone_e164"),
    email: text(),
    birthDate: date(),
    /** True when our app created this member at the club. */
    createdByUs: boolean().notNull().default(false),
    syncedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    createdAt,
    updatedAt,
  },
  (t) => [
    unique().on(t.clubId, t.externalId),
    index().on(t.clubId, t.phoneE164),
    index().on(t.personId),
  ],
).enableRLS();

/**
 * A booking made through our app. The flow is a saga: insert as holding
 * (the exclusion constraints stop double booking), commit, call the club,
 * then mark it confirmed or failed. Before inserting a hold, clear stale
 * holds (holdExpiresAt in the past) on that court, so a crashed request
 * can't block it forever.
 */
export const bookings = pgTable(
  "bookings",
  {
    id: uuid().primaryKey().defaultRandom(),
    personId: uuid()
      .notNull()
      .references(() => people.id),
    clubId: text()
      .notNull()
      .references(() => clubs.id),
    /** Null until we know (or create) the member at the club. */
    clubMemberId: uuid().references(() => clubMembers.id),
    /** The club's own court id: Northside "A-T1", Riverside "3". */
    courtId: text().notNull(),
    /** As the club named it when we booked, e.g. "Tennis Court 1". */
    courtName: text().notNull(),
    sport: sport().notNull(),
    /** Northside reservation type id or Riverside activity code. */
    activity: text().notNull(),
    startsAt: timestamp({ withTimezone: true }).notNull(),
    endsAt: timestamp({ withTimezone: true }).notNull(),
    status: bookingStatus().notNull().default("holding"),
    /** The club's booking id, once it has one. */
    externalId: text(),
    holdExpiresAt: timestamp({ withTimezone: true }),
    failureReason: text(),
    createdAt,
    updatedAt,
  },
  (t) => [
    unique().on(t.clubId, t.externalId),
    index().on(t.personId, t.startsAt),
    index().on(t.clubMemberId),
    check("bookings_ends_after_starts", sql`${t.endsAt} > ${t.startsAt}`),
    check(
      "bookings_hold_has_expiry",
      sql`${t.status} <> 'holding' or ${t.holdExpiresAt} is not null`,
    ),
  ],
).enableRLS();

/**
 * The on-screen dev panel's codes, one per phone. The send_sms hook writes
 * the code here instead of texting it, and the request that asked for it
 * takes it (reading deletes it), so only the browser that asked sees it.
 * Unused when codes go out by Twilio.
 */
export const devCodes = pgTable("dev_codes", {
  phoneE164: text("phone_e164").primaryKey(),
  code: text().notNull(),
  expiresAt: timestamp({ withTimezone: true }).notNull(),
  createdAt,
}).enableRLS();

/**
 * Fixed-window request counters, shared by every serverless instance:
 * one row per limit and client, e.g. code sends from one IP. The key
 * holds a hash of the IP, never the IP itself.
 */
export const rateLimits = pgTable("rate_limits", {
  key: text().primaryKey(),
  hits: integer().notNull(),
  windowStartedAt: timestamp({ withTimezone: true }).notNull(),
}).enableRLS();
