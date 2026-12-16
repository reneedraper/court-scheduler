"use server";

import { Temporal } from "temporal-polyfill";
import { z } from "zod";

import { loadClubSummaries } from "@/clubs/load";
import { getCurrentPerson } from "@/features/identity/current-person";
import type { E164 } from "@/features/identity/phone";
import {
  checkDetails,
  detailsFromForm,
  sendPhoneCode,
  verifyPhoneCode,
  type PersonDetailsValues,
} from "@/features/identity/phone-code";

import { parseBookQuery, type BookQuery } from "./book-query";
import { requestBooking, type BookingRequest } from "./booking-service";

export type BookDetailsValues = PersonDetailsValues & { memberId: string };

export type BookState =
  /** Not signed in: name, phone and an optional member number. */
  | { step: "details"; values?: BookDetailsValues; error?: string }
  /** Waiting for the texted code. */
  | {
      step: "code";
      values: BookDetailsValues;
      phone: E164;
      /** The dev panel's code, shown only to this browser. */
      devCode: string | null;
      error?: string;
    }
  /** Signed in: one tap to book. */
  | { step: "confirm"; error?: string }
  /** STUB: booking isn't built yet, so nothing was booked. */
  | { step: "not-built"; signedInAs: string }
  /** The time in the form can't be booked (stale or edited). */
  | { step: "unavailable" };

// Northside's are like "mb_7d1w5k", Riverside's like "20002".
const memberIdSchema = z
  .string()
  .trim()
  .max(40)
  .regex(/^[A-Za-z0-9_-]*$/);

/**
 * One action for the whole booking form, picked by the submit button's
 * `intent`: "send" (details → text a code), "resend", "verify" (code →
 * signed in → book), "change" (back to the details) or "confirm" (already
 * signed in → book). A server action is a public endpoint, so the time and
 * the person are checked again here, never trusted from the page.
 */
export async function bookAction(
  _previous: BookState,
  form: FormData,
): Promise<BookState> {
  const intent = form.get("intent");
  const [slot, person] = await Promise.all([
    slotFromForm(form),
    intent === "confirm" ? getCurrentPerson() : null,
  ]);
  if (!slot) return { step: "unavailable" };

  if (intent === "confirm") {
    // The session may have ended (1 hour) since the page loaded.
    if (!person) return { step: "details" };
    return book(
      { personId: person.id, ...slot },
      `${person.firstName} ${person.lastName}`,
    );
  }

  const raw: BookDetailsValues = {
    ...detailsFromForm(form),
    memberId: String(form.get("memberId") ?? ""),
  };
  if (intent === "change") return { step: "details", values: raw };
  const details = checkDetails(raw);
  if (!details.ok) {
    return { step: "details", values: raw, error: details.error };
  }
  const memberId = memberIdSchema.safeParse(raw.memberId);
  if (!memberId.success) {
    return {
      step: "details",
      values: raw,
      error:
        "Check your member number: it has only letters, numbers, dashes and underscores. Or leave it blank.",
    };
  }
  const values = { ...details.values, memberId: memberId.data };
  const { phone } = details;

  if (intent === "verify") {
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
    return book(
      {
        personId: verified.personId,
        ...slot,
        ...(values.memberId ? { memberId: values.memberId } : {}),
      },
      `${values.firstName} ${values.lastName}`,
    );
  }

  const sent = await sendPhoneCode(phone);
  if (!sent.ok) return { step: "details", values, error: sent.error };
  return { step: "code", values, phone, devCode: sent.devCode };
}

async function slotFromForm(form: FormData): Promise<BookQuery | null> {
  const clubs = await loadClubSummaries();
  if (clubs.length === 0) return null;
  // Same zone as the page and the time list (decisions.md).
  const result = parseBookQuery(
    {
      sport: String(form.get("sport") ?? ""),
      start: String(form.get("start") ?? ""),
      end: String(form.get("end") ?? ""),
    },
    Temporal.Now.instant(),
    clubs[0]!.timeZone,
  );
  return result.kind === "ok" ? result.query : null;
}

async function book(
  request: BookingRequest,
  signedInAs: string,
): Promise<BookState> {
  const outcome = await requestBooking(request);
  switch (outcome.kind) {
    case "not_built":
      return { step: "not-built", signedInAs };
  }
}
