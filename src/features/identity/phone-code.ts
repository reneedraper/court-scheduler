import "server-only";

import { headers } from "next/headers";
import { z } from "zod";

import { db } from "@/db/client";
import { env } from "@/env";

import { takeDevCode } from "./code-sender";
import { linkPersonAtSignIn, tidyName } from "./link-person";
import { toE164, type E164 } from "./phone";
import { allowRequest, clientIp, type Limit } from "./rate-limit";
import { chooseSessionPerson } from "./session-person";
import { supabaseServerClient } from "./supabase-server";
import { describeError } from "@/lib/describe-error";

// The phone-code steps shared by sign-in and booking: check the details,
// text a code, then check the code and sign the person in.

/** What the person typed, kept as typed so the form can show it again. */
export interface PersonDetailsValues {
  firstName: string;
  lastName: string;
  phone: string;
}

const name = z.string().transform(tidyName).pipe(z.string().min(1).max(60));

const detailsSchema = z.object({
  firstName: name,
  lastName: name,
  phone: z.string().max(40),
});

const codeSchema = z.string().regex(/^\d{6}$/);

const WINDOW_SECONDS = 15 * 60;
const SEND_LIMIT: Limit = {
  name: "code-send",
  max: env.CODE_SENDS_PER_IP,
  windowSeconds: WINDOW_SECONDS,
};
const CHECK_LIMIT: Limit = {
  name: "code-check",
  max: env.CODE_CHECKS_PER_IP,
  windowSeconds: WINDOW_SECONDS,
};

const TOO_MANY =
  "Too many tries from this connection. Wait a few minutes, then try again.";

/**
 * Counts this request against `limit` for the visitor's IP. If the count
 * can't be read, let it through: a broken limiter mustn't stop everyone
 * signing in (like the circuit breaker). Logs the error's name only:
 * Drizzle's messages carry the query's values.
 */
async function withinLimit(limit: Limit): Promise<boolean> {
  const client = clientIp(await headers());
  try {
    return await allowRequest(db, limit, client);
  } catch (error) {
    console.error(
      `rate limit ${limit.name}: check failed, allowing`,
      describeError(error),
    );
    return true;
  }
}

/** The name and phone fields of a form, as typed. */
export function detailsFromForm(form: FormData): PersonDetailsValues {
  return {
    firstName: String(form.get("firstName") ?? ""),
    lastName: String(form.get("lastName") ?? ""),
    phone: String(form.get("phone") ?? ""),
  };
}

export type CheckedDetails =
  | { ok: true; values: PersonDetailsValues; phone: E164 }
  | { ok: false; error: string };

/** Tidies the names and checks the phone is a valid US number. */
export function checkDetails(raw: PersonDetailsValues): CheckedDetails {
  const parsed = detailsSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: "Enter your first and last name." };
  }
  const phone = toE164(parsed.data.phone);
  if (!phone) {
    return { ok: false, error: "Enter a 10-digit US phone number." };
  }
  return { ok: true, values: { ...parsed.data, phone: raw.phone }, phone };
}

export type SendCodeResult =
  | {
      ok: true;
      /** The dev panel's code, shown only to this browser. */
      devCode: string | null;
    }
  | { ok: false; error: string };

/** Texts a sign-in code (or puts it in the dev panel). */
export async function sendPhoneCode(phone: E164): Promise<SendCodeResult> {
  if (!(await withinLimit(SEND_LIMIT))) return { ok: false, error: TOO_MANY };
  const supabase = await supabaseServerClient();
  const { error } = await supabase.auth.signInWithOtp({ phone });
  if (error) {
    // Same wording whether or not the number has an account (decision B).
    const tooSoon =
      error.code === "over_sms_send_rate_limit" || error.status === 429;
    if (!tooSoon) {
      console.error("phone code: sending a code failed", describeError(error));
    }
    return {
      ok: false,
      error: tooSoon
        ? "We just sent a code to this number. Wait a minute, then ask for a new one."
        : "We couldn’t send a code just now. Try again in a moment.",
    };
  }
  const devCode =
    env.CODE_SENDER === "dev-panel" ? await takeDevCode(db, phone) : null;
  return { ok: true, devCode };
}

export type VerifyCodeResult =
  { ok: true; personId: string } | { ok: false; error: string };

/**
 * Checks the code, then signs this device in as the person: found or
 * created by phone and name, and chosen for this session.
 */
export async function verifyPhoneCode(
  values: PersonDetailsValues,
  phone: E164,
  code: string,
): Promise<VerifyCodeResult> {
  if (!codeSchema.safeParse(code).success) {
    return { ok: false, error: "Enter the 6-digit code from the text." };
  }
  if (!(await withinLimit(CHECK_LIMIT))) return { ok: false, error: TOO_MANY };

  const supabase = await supabaseServerClient();
  const { error } = await supabase.auth.verifyOtp({
    phone,
    token: code,
    type: "sms",
  });
  if (error) {
    return {
      ok: false,
      error:
        "That code didn’t work. It may have expired: check it, or send a new one.",
    };
  }

  const failed = {
    ok: false,
    error: "Something went wrong signing you in. Try again.",
  } as const;
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.session_id || !claims.sub) return failed;

  const ref = { sessionId: claims.session_id, userId: claims.sub };
  const personId = await linkPersonAtSignIn(db, {
    authUserId: ref.userId,
    phone,
    firstName: values.firstName,
    lastName: values.lastName,
  });
  if (!(await chooseSessionPerson(db, ref, personId))) {
    await supabase.auth.signOut({ scope: "local" });
    return failed;
  }
  return { ok: true, personId };
}
