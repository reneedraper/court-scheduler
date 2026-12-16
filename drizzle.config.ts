import { existsSync } from "node:fs";

import { defineConfig } from "drizzle-kit";

// drizzle-kit only generates SQL; the Supabase CLI applies it.
// Generating doesn't touch a database, so the URL is only needed for
// drizzle-kit's studio and check commands.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./supabase/migrations",
  casing: "snake_case",
  migrations: { prefix: "supabase" },
  dbCredentials: { url: process.env.DATABASE_MIGRATION_URL ?? "" },
});
