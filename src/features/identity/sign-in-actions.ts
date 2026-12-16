"use server";

import { redirect } from "next/navigation";

import { signedOutPage } from "./return-path";
import {
  checkDetails,
  detailsFromForm,
  sendPhoneCode,
  verifyPhoneCode,
  type PersonDetailsValues,
} from "./phone-code";
import type { E164 } from "./phone";
import { supabaseServerClient } from "./supabase-server";

export type SignInDetailsValues = PersonDetailsValues;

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
  const raw = detailsFromForm(form);
  if (form.get("intent") === "change") return { step: "details", values: raw };
  const details = checkDetails(raw);
  if (!details.ok) {
    return { step: "details", values: raw, error: details.error };
  }
  const { values, phone } = details;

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
    redirect(signedInPage(form));
  }

  const sent = await sendPhoneCode(phone);
  if (!sent.ok) return { step: "details", values, error: sent.error };
  return { step: "code", values, phone, devCode: sent.devCode };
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
