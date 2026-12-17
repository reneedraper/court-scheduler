import { z } from "zod";

// The optional member number on the sign-in and booking forms. Northside's
// look like "mb_7d1w5k", Riverside's like "20002". No I/O.

const memberIdSchema = z
  .string()
  .trim()
  .max(40)
  .regex(/^[A-Za-z0-9_-]*$/);

export type CheckedMemberId =
  /** "" when left blank. */
  { ok: true; memberId: string } | { ok: false; error: string };

/** Trims a typed member number and checks it could be one. */
export function checkMemberId(raw: string): CheckedMemberId {
  const parsed = memberIdSchema.safeParse(raw);
  return parsed.success
    ? { ok: true, memberId: parsed.data }
    : {
        ok: false,
        error:
          "Check your member number: it has only letters, numbers, dashes and underscores. Or leave it blank.",
      };
}
