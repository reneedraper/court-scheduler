import { DrizzleQueryError } from "drizzle-orm";

import { ClubError } from "@/clubs/errors";

/**
 * An error as text that is safe to log: never personal data. Drizzle's
 * query errors carry every value in the query (phones, names, birth
 * dates, codes), and Postgres's own messages can quote a value, so a
 * database error is logged by its code and constraint only. Club errors
 * name the path, never the query string (see clubFetch).
 */
export function describeError(error: unknown): string {
  if (error instanceof ClubError) return `${error.kind}: ${error.message}`;
  if (error instanceof DrizzleQueryError) {
    return `DrizzleQueryError (${describeError(error.cause)})`;
  }
  if (isPostgresError(error)) {
    return [error.name, error.code, error.constraint_name]
      .filter(Boolean)
      .join(" ");
  }
  return error instanceof Error ? `${error.name}: ${error.message}` : "unknown";
}

interface PostgresErrorFields extends Error {
  code?: string;
  constraint_name?: string;
}

function isPostgresError(error: unknown): error is PostgresErrorFields {
  return error instanceof Error && error.name === "PostgresError";
}
