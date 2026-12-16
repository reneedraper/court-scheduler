// Applies supabase/migrations to the hosted Supabase database.
// Reads DATABASE_MIGRATION_URL (the session pooler, port 5432) from
// .env.local. Extra arguments are passed on, e.g. `npm run db:push -- --dry-run`.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const url = process.env.DATABASE_MIGRATION_URL;
if (!url) {
  console.error("DATABASE_MIGRATION_URL is not set (see .env.example).");
  process.exit(1);
}

const { status } = spawnSync(
  "npx",
  ["supabase", "db", "push", `--remote=${url}`, ...process.argv.slice(2)],
  { stdio: "inherit" },
);
process.exit(status ?? 1);
