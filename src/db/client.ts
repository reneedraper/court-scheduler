import "server-only";

import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

import { env } from "@/env";

import * as schema from "./schema";

// Supabase's transaction pooler doesn't support prepared statements, and
// each serverless instance only needs a few connections. Only use
// transaction-level advisory locks (pg_advisory_xact_lock): a session lock
// would outlive the transaction on a pooled connection.
function createClient() {
  const sql = postgres(env.DATABASE_URL, {
    prepare: false,
    max: 3,
    idle_timeout: 20,
  });
  return drizzle(sql, { schema, casing: "snake_case" });
}

// Reuse one client across hot reloads in dev.
const globalForDb = globalThis as unknown as {
  db?: ReturnType<typeof createClient>;
};

export type Db = ReturnType<typeof createClient>;

export const db = globalForDb.db ?? createClient();

if (env.NODE_ENV !== "production") globalForDb.db = db;
