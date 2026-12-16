"use server";

import { Temporal } from "temporal-polyfill";
import { z } from "zod";

import type { Sport } from "@/clubs/adapter";
import { loadClubSummaries } from "@/clubs/load";
import {
  longDate,
  timeChoiceGroups,
  timeRangeLabel,
  type TimeChoiceGroup,
} from "@/features/availability/time-list";
import { getCurrentPerson } from "@/features/identity/current-person";
import type { E164 } from "@/features/identity/phone";
import {
  checkDetails,
  detailsFromForm,
  sendPhoneCode,
  verifyPhoneCode,
  type PersonDetailsValues,
} from "@/features/identity/phone-code";

import {
  describeBookQuery,
  parseBookQuery,
  type BookQuery,
} from "./book-query";
import {
  checkBookingStatus,
  requestBooking,
  type BookingOutcome,
  type BookingRequest,
  type Guardrail,
} from "./booking-service";
import type { BookingView } from "./ledger-service";
import { describeError } from "@/lib/describe-error";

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
  /** Booked at a club. */
  | { step: "booked"; booking: BookedCard }
  /** The club didn't answer in time; the page checks again by itself. */
  | {
      step: "confirming";
      bookingId: string;
      clubName: string;
      /** Checks made so far. */
      checks: number;
    }
  /** Still no answer after every check: it stays pending. */
  | {
      step: "pending";
      clubName: string;
      /** To check again by hand; null when we can't (signed out). */
      bookingId: string | null;
    }
  /** Nothing was booked: why, and the nearest open times if any. */
  | {
      step: "not-booked";
      title: string;
      message: string;
      /** A club that didn't answer, shown under the reason. */
      note?: { title: string; message: string };
      nearest: TimeChoiceGroup[];
    }
  /** The time in the form can't be booked (stale or edited). */
  | { step: "unavailable" }
  /**
   * Signed in, and a guardrail stops this time (limit, overlap, or they
   * have it already). Only ever the starting state, set by the page.
   */
  | { step: "blocked"; guardrail: Guardrail };

/** What the booked screen's ticket shows, formatted in the club's zone. */
export interface BookedCard {
  clubName: string;
  courtName: string;
  sport: Sport;
  dateLabel: string;
  timeLabel: string;
  memberNumber: string | null;
  isNewMember: boolean;
}

/** Automatic checks before "Confirming…" gives up and says pending. */
const CONFIRM_CHECKS = 3;

// Northside's are like "mb_7d1w5k", Riverside's like "20002".
const memberIdSchema = z
  .string()
  .trim()
  .max(40)
  .regex(/^[A-Za-z0-9_-]*$/);

/**
 * One action for the whole booking form, picked by the submit button's
 * `intent`: "send" (details → text a code), "resend", "verify" (code →
 * signed in → book), "change" (back to the details), "confirm" (already
 * signed in → book) or "check" (ask again whether a club that didn't
 * answer has the booking). A server action is a public endpoint, so the time and
 * the person are checked again here, never trusted from the page.
 */
export async function bookAction(
  _previous: BookState,
  form: FormData,
): Promise<BookState> {
  const intent = form.get("intent");
  if (intent === "check") return checkStep(form);
  const [slot, person] = await Promise.all([
    slotFromForm(form),
    intent === "confirm" ? getCurrentPerson() : null,
  ]);
  if (!slot) return { step: "unavailable" };

  if (intent === "confirm") {
    // The session may have ended (1 hour) since the page loaded.
    if (!person) return { step: "details" };
    return book({ personId: person.id, ...slot });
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
    return book({
      personId: verified.personId,
      ...slot,
      ...(values.memberId ? { memberId: values.memberId } : {}),
    });
  }

  const sent = await sendPhoneCode(phone);
  if (!sent.ok) return { step: "details", values, error: sent.error };
  return { step: "code", values, phone, devCode: sent.devCode };
}

async function slotFromForm(form: FormData): Promise<BookQuery | null> {
  const timeZone = await bookingTimeZone();
  if (!timeZone) return null;
  const result = parseBookQuery(
    {
      sport: String(form.get("sport") ?? ""),
      start: String(form.get("start") ?? ""),
      end: String(form.get("end") ?? ""),
    },
    Temporal.Now.instant(),
    timeZone,
  );
  return result.kind === "ok" ? result.query : null;
}

/** Same zone as the page and the time list (decisions.md). */
async function bookingTimeZone(): Promise<string | null> {
  const clubs = await loadClubSummaries();
  return clubs[0]?.timeZone ?? null;
}

async function book(request: BookingRequest): Promise<BookState> {
  const [outcome, timeZone] = await Promise.all([
    requestBooking(request).catch((error: unknown): BookingOutcome => {
      console.error("booking failed", describeError(error));
      return { kind: "error" };
    }),
    bookingTimeZone(),
  ]);
  return outcomeState(outcome, request, timeZone ?? "UTC");
}

function outcomeState(
  outcome: BookingOutcome,
  request: BookQuery,
  timeZone: string,
): BookState {
  const notBooked = (
    title: string,
    message: string,
    extra: Partial<Extract<BookState, { step: "not-booked" }>> = {},
  ): BookState => ({
    step: "not-booked",
    title,
    message,
    nearest: [],
    ...extra,
  });

  switch (outcome.kind) {
    case "booked":
      return { step: "booked", booking: bookedCard(outcome.booking) };
    case "pending":
      return {
        step: "confirming",
        bookingId: outcome.bookingId,
        clubName: outcome.clubName,
        checks: 0,
      };
    case "taken": {
      const { dateLabel, timeLabel } = describeBookQuery(request, timeZone);
      return notBooked(
        "Someone beat you to it",
        `${timeLabel} on ${dateLabel} just got booked. Nothing was held for you.`,
        {
          nearest: nearestGroups(outcome.nearest, request.sport, timeZone),
          ...(outcome.unanswered.length > 0
            ? {
                note: {
                  title: `${listNames(outcome.unanswered)} ${isOrAre(outcome.unanswered)} not responding`,
                  message:
                    "These times are from the clubs that answered. Try again in a minute for more.",
                },
              }
            : {}),
        },
      );
    }
    case "unanswered":
      return notBooked(
        `${listNames(outcome.unanswered)} ${isOrAre(outcome.unanswered)} not responding`,
        "We couldn’t check this time with the club. Try again in a minute, or pick another time.",
        { nearest: nearestGroups(outcome.nearest, request.sport, timeZone) },
      );
    case "limit":
      return notBooked(
        `You have ${outcome.max} bookings coming up`,
        `That’s the most at once for one phone number, counting everyone who books with it. Book again once one has been played or cancelled.`,
      );
    case "overlap":
      return notBooked(
        "You’re already booked then",
        "You have another booking at an overlapping time.",
      );
    case "name_mismatch":
      return notBooked(
        "Check your name",
        "The club has your phone number under a different name. Check the spelling, or add your member number.",
      );
    case "error":
      return notBooked(
        "Something went wrong",
        "We couldn’t finish booking. Try again in a minute.",
      );
  }
}

/** "Confirming with Northside…": ask whether the club has it now. */
async function checkStep(form: FormData): Promise<BookState> {
  const clubName = String(form.get("clubName") ?? "").slice(0, 80);
  const checks = Number(form.get("checks") ?? 0) + 1;
  const bookingId = z.uuid().safeParse(form.get("bookingId"));
  const person = await getCurrentPerson();
  if (!bookingId.success || !person) {
    return { step: "pending", clubName, bookingId: null };
  }

  const outcome = await checkBookingStatus(person.id, bookingId.data).catch(
    (error: unknown) => {
      console.error("checking a booking failed", describeError(error));
      return { kind: "pending", clubName } as const;
    },
  );
  switch (outcome.kind) {
    case "booked":
      return { step: "booked", booking: bookedCard(outcome.booking) };
    case "not_booked":
      return {
        step: "not-booked",
        title: `${clubName || "The club"} didn’t book it`,
        message: "Nothing was booked. Pick another time.",
        nearest: [],
      };
    case "not_found":
      return { step: "pending", clubName, bookingId: null };
    case "pending":
      return checks >= CONFIRM_CHECKS
        ? {
            step: "pending",
            clubName: outcome.clubName,
            bookingId: bookingId.data,
          }
        : {
            step: "confirming",
            bookingId: bookingId.data,
            clubName: outcome.clubName,
            checks,
          };
  }
}

function bookedCard(booking: BookingView): BookedCard {
  const day = booking.start.toZonedDateTimeISO(booking.timeZone).toPlainDate();
  return {
    clubName: booking.clubName,
    courtName: booking.courtName,
    sport: booking.sport,
    dateLabel: longDate(day),
    timeLabel: timeRangeLabel(booking.start, booking.end, booking.timeZone),
    memberNumber: booking.memberNumber,
    isNewMember: booking.membershipCreated,
  };
}

/** One group, "Nearest open times", in time order. */
function nearestGroups(
  times: readonly { start: Temporal.Instant; end: Temporal.Instant }[],
  sport: Sport,
  timeZone: string,
): TimeChoiceGroup[] {
  if (times.length === 0) return [];
  const slots = timeChoiceGroups(
    times.map(({ start, end }) => ({
      sport,
      start,
      end,
      lengthMinutes: start.until(end).total("minutes"),
      candidates: [],
    })),
    timeZone,
  ).flatMap((group) => group.slots);
  return [{ partOfDay: "morning", label: "Nearest open times", slots }];
}

/** "Northside", "Northside and Riverside". */
function listNames(names: readonly string[]): string {
  return new Intl.ListFormat("en-US", { type: "conjunction" }).format(names);
}

function isOrAre(names: readonly string[]): string {
  return names.length === 1 ? "is" : "are";
}
