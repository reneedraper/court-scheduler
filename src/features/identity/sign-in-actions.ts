"use server";

import { redirect } from "next/navigation";
import { after } from "next/server";

import { rememberMemberNumber } from "@/features/booking/booking-service";
import { describeError } from "@/lib/describe-error";

import { signedOutPage } from "./return-path";
import {
  checkDetails,
  detailsFromForm,
  sendPhoneCode,
  verifyPhoneCode,
  type PersonDetailsValues,
} from "./phone-code";
import { checkMemberId } from "./member-id";
import type { E164 } from "./phone";
import { supabaseServerClient } from "./supabase-server";

/** What the person typed; the member number is optional ("" if blank). */
export type SignInDetailsValues = PersonDetailsValues & { memberId: string };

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

/**
 * One action for the whole sign-in form, picked by the submit button's
 * `intent`: "send" (details → text a code), "resend", "verify" or
 * "change" (back to the details, to fix the number).
 */
export async function signInAction(
  _previous: SignInState,
  form: FormData,
): Promise<SignInState> {
  const raw: SignInDetailsValues = {
    ...detailsFromForm(form),
    memberId: String(form.get("memberId") ?? ""),
  };
  if (form.get("intent") === "change") return { step: "details", values: raw };
  const details = checkDetails(raw);
  if (!details.ok) {
    return { step: "details", values: raw, error: details.error };
  }
  const checked = checkMemberId(raw.memberId);
  if (!checked.ok) {
    return { step: "details", values: raw, error: checked.error };
  }
  const values = { ...details.values, memberId: checked.memberId };
  const { phone } = details;

  if (form.get("intent") === "verify") {
    const verified = await verifyPhoneCode(
      values,
      phone,
      String(form.get("code") ?? ""),
    );
    if (!verified.ok) {
      return {
        step: "code",
        values,
        phone,
        devCode: null,
        error: verified.error,
      };
    }
    if (values.memberId) {
      linkAfterResponse(verified.personId, values.memberId);
    }
    redirect(signedInPage(form));
  }

  const sent = await sendPhoneCode(phone);
  if (!sent.ok) return { step: "details", values, error: sent.error };
  return { step: "code", values, phone, devCode: sent.devCode };
}

/**
 * Links the club record behind the typed number once the response has
 * gone, so sign-in doesn't wait on the clubs. Best effort: if it fails,
 * the next booking matches by phone and name as usual. Logs the error's
 * name only (decisions.md: no personal data in logs).
 */
function linkAfterResponse(personId: string, memberId: string): void {
  after(async () => {
    try {
      await rememberMemberNumber(personId, memberId);
    } catch (error) {
      console.error(
        "sign-in: linking a member number failed",
        describeError(error),
      );
    }
  });
}

/** Pages a sign-in may return to; anything else goes to /sign-in. */
const RETURN_PAGES = new Set(["/my-bookings"]);

function signedInPage(form: FormData): string {
  const returnTo = String(form.get("returnTo") ?? "");
  return RETURN_PAGES.has(returnTo) ? returnTo : "/sign-in";
}

/**
 * Signs this device out. Other devices on the same phone stay signed in.
 * Goes back to the page in the form's `returnTo` when it's one of ours
 * (a same-site path on the list, so it can't send anyone to another
 * site), else to sign-in.
 */
export async function signOutAction(form?: FormData): Promise<void> {
  const supabase = await supabaseServerClient();
  await supabase.auth.signOut({ scope: "local" });
  redirect(signedOutPage(String(form?.get("returnTo") ?? "")));
}
