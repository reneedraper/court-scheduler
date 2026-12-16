"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { db } from "@/db/client";
import { env } from "@/env";

import { takeDevCode } from "./code-sender";
import { linkPersonAtSignIn, tidyName } from "./link-person";
import { toE164, type E164 } from "./phone";
import { chooseSessionPerson } from "./session-person";
import { supabaseServerClient } from "./supabase-server";

export interface SignInDetailsValues {
  firstName: string;
  lastName: string;
  phone: string;
}

export type SignInState =
  | { step: "details"; values?: SignInDetailsValues; error?: string }
  | {
      step: "code";
      values: SignInDetailsValues;
      phone: E164;
      /** The dev panel's code, shown only to this browser. */
      devCode: string | null;
      error?: string;
    };

const name = z.string().transform(tidyName).pipe(z.string().min(1).max(60));

const detailsSchema = z.object({
  firstName: name,
  lastName: name,
  phone: z.string().max(40),
});

const codeSchema = z.string().regex(/^\d{6}$/);

/**
 * One action for the whole sign-in form, picked by the submit button's
 * `intent`: "send" (details → text a code), "resend", "verify" or
 * "change" (back to the details, to fix the number).
 */
export async function signInAction(
  _previous: SignInState,
  form: FormData,
): Promise<SignInState> {
  const parsed = detailsSchema.safeParse({
    firstName: form.get("firstName") ?? "",
    lastName: form.get("lastName") ?? "",
    phone: form.get("phone") ?? "",
  });
  const raw: SignInDetailsValues = {
    firstName: String(form.get("firstName") ?? ""),
    lastName: String(form.get("lastName") ?? ""),
    phone: String(form.get("phone") ?? ""),
  };
  if (form.get("intent") === "change") return { step: "details", values: raw };
  if (!parsed.success) {
    return {
      step: "details",
      values: raw,
      error: "Enter your first and last name.",
    };
  }
  const phone = toE164(parsed.data.phone);
  if (!phone) {
    return {
      step: "details",
      values: raw,
      error: "Enter a 10-digit US phone number.",
    };
  }
  const values = { ...parsed.data, phone: raw.phone };

  if (form.get("intent") === "verify") {
    return verify(values, phone, String(form.get("code") ?? ""));
  }
  return sendCode(values, phone);
}

async function sendCode(
  values: SignInDetailsValues,
  phone: E164,
): Promise<SignInState> {
  const supabase = await supabaseServerClient();
  const { error } = await supabase.auth.signInWithOtp({ phone });
  if (error) {
    // Same wording whether or not the number has an account (decision B).
    const tooSoon =
      error.code === "over_sms_send_rate_limit" || error.status === 429;
    if (!tooSoon) console.error("sign-in: sending a code failed", error);
    return {
      step: "details",
      values,
      error: tooSoon
        ? "We just sent a code to this number. Wait a minute, then ask for a new one."
        : "We couldn’t send a code just now. Try again in a moment.",
    };
  }
  const devCode =
    env.CODE_SENDER === "dev-panel" ? await takeDevCode(db, phone) : null;
  return { step: "code", values, phone, devCode };
}

async function verify(
  values: SignInDetailsValues,
  phone: E164,
  code: string,
): Promise<SignInState> {
  const retry = (error: string): SignInState => ({
    step: "code",
    values,
    phone,
    devCode: null,
    error,
  });
  if (!codeSchema.safeParse(code).success) {
    return retry("Enter the 6-digit code from the text.");
  }

  const supabase = await supabaseServerClient();
  const { error } = await supabase.auth.verifyOtp({
    phone,
    token: code,
    type: "sms",
  });
  if (error) {
    return retry(
      "That code didn’t work. It may have expired: check it, or send a new one.",
    );
  }

  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.session_id || !claims.sub) {
    return retry("Something went wrong signing you in. Try again.");
  }
  const ref = { sessionId: claims.session_id, userId: claims.sub };
  const personId = await linkPersonAtSignIn(db, {
    authUserId: ref.userId,
    phone,
    firstName: values.firstName,
    lastName: values.lastName,
  });
  if (!(await chooseSessionPerson(db, ref, personId))) {
    await supabase.auth.signOut({ scope: "local" });
    return retry("Something went wrong signing you in. Try again.");
  }
  redirect("/sign-in");
}

/** Signs this device out. Other devices on the same phone stay signed in. */
export async function signOutAction(): Promise<void> {
  const supabase = await supabaseServerClient();
  await supabase.auth.signOut({ scope: "local" });
  redirect("/sign-in");
}
