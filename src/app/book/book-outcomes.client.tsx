"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { CourtPanel, ScreenTitle } from "@/components/ui/app-shell";
import { Banner } from "@/components/ui/banner";
import { BookingCard } from "@/components/ui/booking-card";
import { Button } from "@/components/ui/button.client";
import { buttonStyles } from "@/components/ui/button-styles";
import { ResultTitle } from "@/components/ui/result-title.client";
import { RallyLoader } from "@/components/ui/rally-loader";
import type { Sport } from "@/components/ui/sport";
import { TimeSlotPicker } from "@/components/ui/time-slot-picker.client";
import type { BookState } from "@/features/booking/book-actions";
import type { Guardrail } from "@/features/booking/booking-service";
import { bookHref } from "@/features/availability/time-list-links";

type StepOf<S extends BookState["step"]> = Extract<BookState, { step: S }>;

/** Where "Book another time" goes: the time list on this day and sport. */
type TimesLink = { timesHref: string };

/** The other pages a result links to. Only the mockups change them. */
export type OutcomePaths = { book: string; myBookings: string };

const APP_PATHS: OutcomePaths = { book: "/book", myBookings: "/my-bookings" };

export function BookedScreen({
  state,
  timesHref,
  paths = APP_PATHS,
}: { state: StepOf<"booked">; paths?: OutcomePaths } & TimesLink) {
  const { booking } = state;
  return (
    <>
      <ResultTitle>
        Game on<span className="text-ball">.</span>
      </ResultTitle>
      <div className="md:max-w-xl">
        <BookingCard
          clubName={booking.clubName}
          courtName={booking.courtName}
          sport={booking.sport}
          dateLabel={booking.dateLabel}
          timeLabel={booking.timeLabel}
          memberNumber={booking.memberNumber ?? undefined}
          isNewMember={booking.isNewMember}
        />
      </div>
      <div className="flex flex-wrap gap-3">
        <Link
          href={paths.myBookings}
          className={buttonStyles({ variant: "line" })}
        >
          My bookings
        </Link>
        <Link href={timesHref} className={buttonStyles({ variant: "ghost" })}>
          Book another time
        </Link>
      </div>
    </>
  );
}

/** First check soon; later ones give a slow club a little longer. */
const CHECK_DELAYS_MS = [1_500, 3_000, 5_000];

/**
 * "Confirming with Northside…": the club didn't answer the booking in
 * time, so this asks again by itself (the form's "check" intent) until it
 * knows, or gives up and says pending. Never claims booked or failed first.
 */
export function ConfirmingScreen({
  state,
  sport,
  formAction,
}: {
  state: StepOf<"confirming">;
  sport: Sport;
  formAction: (form: FormData) => void;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const { checks } = state;

  useEffect(() => {
    const delay = CHECK_DELAYS_MS[Math.min(checks, CHECK_DELAYS_MS.length - 1)];
    const timer = setTimeout(() => formRef.current?.requestSubmit(), delay);
    return () => clearTimeout(timer);
  }, [checks]);

  return (
    <>
      <ResultTitle className="sr-only">Confirming your booking</ResultTitle>
      <CourtPanel>
        <div className="py-10">
          <RallyLoader
            sport={sport}
            label={`Confirming with ${state.clubName}…`}
          />
        </div>
        <p className="text-center text-sm text-pretty text-line/80">
          The club is taking a moment. We&rsquo;ll tell you as soon as we know.
        </p>
      </CourtPanel>
      <form ref={formRef} action={formAction} hidden>
        <input type="hidden" name="intent" value="check" />
        <input type="hidden" name="bookingId" value={state.bookingId} />
        <input type="hidden" name="clubName" value={state.clubName} />
        <input type="hidden" name="checks" value={checks} />
      </form>
    </>
  );
}

export function PendingScreen({
  state,
  formAction,
  isPending,
  timesHref,
}: {
  state: StepOf<"pending">;
  formAction: (form: FormData) => void;
  isPending: boolean;
} & TimesLink) {
  return (
    <>
      <ResultTitle>Still confirming</ResultTitle>
      <Banner tone="info" title={`${state.clubName} hasn’t answered yet`}>
        It may already be yours. The court stays held for you until the club
        answers, and booking this time again just checks again: it never books
        twice.
      </Banner>
      <div className="flex flex-col gap-3 md:flex-row md:items-center">
        {state.bookingId ? (
          <form action={formAction}>
            <input type="hidden" name="intent" value="check" />
            <input type="hidden" name="bookingId" value={state.bookingId} />
            <input type="hidden" name="clubName" value={state.clubName} />
            <input type="hidden" name="checks" value="0" />
            <Button
              type="submit"
              variant="line"
              fullWidth
              isPending={isPending}
              className="md:w-auto"
            >
              {isPending ? "Checking…" : "Check again"}
            </Button>
          </form>
        ) : null}
        <Link href={timesHref} className={buttonStyles({ variant: "ghost" })}>
          See open times
        </Link>
      </div>
    </>
  );
}

/** Nothing was booked: why, then the nearest open times to pick from. */
export function NotBookedScreen({
  state,
  sport,
  timesHref,
  paths = APP_PATHS,
}: {
  state: StepOf<"not-booked">;
  sport: Sport;
  paths?: OutcomePaths;
} & TimesLink) {
  const [picked, setPicked] = useState<string | null>(null);
  const slots = state.nearest.flatMap((group) => group.slots);
  const chosen = slots.find((slot) => slot.id === picked);

  return (
    <>
      <ResultTitle>
        {sport === "pickleball" ? "Pickles" : "Out"}
        <span className="text-ball">!</span>
      </ResultTitle>
      <Banner tone="out" title={state.title}>
        {state.message}
      </Banner>
      {state.note ? (
        <Banner tone="info" title={state.note.title}>
          {state.note.message}
        </Banner>
      ) : null}
      {slots.length > 0 ? (
        <>
          <CourtPanel>
            <TimeSlotPicker
              groups={state.nearest}
              value={picked}
              onSlotChange={setPicked}
            />
          </CourtPanel>
          {chosen ? (
            <Link
              href={bookHref(sport, chosen, paths.book)}
              className={buttonStyles({
                size: "lg",
                fullWidth: true,
                className: "md:w-auto md:self-end",
              })}
            >
              Book {chosen.label}
            </Link>
          ) : null}
        </>
      ) : null}
      <Link
        href={timesHref}
        className={buttonStyles({
          variant: slots.length > 0 ? "ghost" : undefined,
          className: "self-start",
        })}
      >
        See all open times
      </Link>
    </>
  );
}

/** Copy per guardrail; the limit's title names the limit itself. */
const BLOCKED = {
  same: {
    title: () => "You’ve got this one",
    message: "You already have a booking at this time.",
    toBookings: true,
  },
  overlap: {
    title: () => "You’re already booked then",
    message:
      "You have another booking at an overlapping time. Cancel it in My bookings, or pick another time.",
    toBookings: false,
  },
  limit: {
    title: (max: number) => `You have ${max} bookings coming up`,
    message:
      "That’s the most at once for one phone number, counting everyone who books with it. Book again once one has been played or cancelled.",
    toBookings: false,
  },
} satisfies Record<
  Guardrail["kind"],
  { title: (max: number) => string; message: string; toBookings: boolean }
>;

/** Signed in, and a guardrail stops this time: say so before confirming. */
export function BlockedScreen({
  guardrail,
  timesHref,
  paths = APP_PATHS,
}: { guardrail: Guardrail; paths?: OutcomePaths } & TimesLink) {
  const { title, message, toBookings } = BLOCKED[guardrail.kind];
  return (
    <>
      <ScreenTitle>
        {title(guardrail.kind === "limit" ? guardrail.max : 0)}
      </ScreenTitle>
      <p className="text-lg text-pretty">{message}</p>
      <div className="flex flex-wrap gap-3">
        {toBookings ? (
          <Link href={paths.myBookings} className={buttonStyles()}>
            See my bookings
          </Link>
        ) : (
          <>
            <Link href={timesHref} className={buttonStyles()}>
              See open times
            </Link>
            <Link
              href={paths.myBookings}
              className={buttonStyles({ variant: "line" })}
            >
              My bookings
            </Link>
          </>
        )}
      </div>
    </>
  );
}
