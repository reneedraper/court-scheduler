import { pgSchema, timestamp, uuid } from "drizzle-orm/pg-core";

// Supabase Auth's own tables, described here only so our tables can
// reference them and our queries are typed. Supabase owns and migrates
// them: schema.ts imports these without re-exporting them, so drizzle-kit
// never generates SQL for the auth schema.

export { authUsers } from "drizzle-orm/supabase";

/** One row per signed-in device. Only the columns we read. */
export const authSessions = pgSchema("auth").table("sessions", {
  id: uuid().primaryKey(),
  userId: uuid().notNull(),
  /** Nullable in Supabase's schema; we treat a missing value as expired. */
  createdAt: timestamp({ withTimezone: true }),
  notAfter: timestamp({ withTimezone: true }),
});
