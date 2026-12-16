"use client";

import Link from "next/link";
import { useActionState } from "react";

import { CourtPanel, ScreenTitle } from "@/components/ui/app-shell";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button.client";
import { buttonStyles } from "@/components/ui/button-styles";
import { ResultTitle } from "@/components/ui/result-title.client";
import { RallyLoader } from "@/components/ui/rally-loader";
import { PhoneField } from "@/components/ui/phone-field.client";
import { TextField } from "@/components/ui/text-field.client";
import type { Sport } from "@/components/ui/sport";
import { bookAction, type BookState } from "@/features/booking/book-actions";
import type { Guardrail } from "@/features/booking/booking-service";
import { bookHref } from "@/features/availability/time-list-links";
import { CodeStep } from "@/features/identity/code-step.client";
import { signOutAction } from "@/features/identity/sign-in-actions";

import {
  BlockedScreen,
  BookedScreen,
  ConfirmingScreen,
  NotBookedScreen,
  PendingScreen,
} from "./book-outcomes.client";

type BookFormProps = {
  /** The time being booked, as the time list's link gave it. */
  slot: { sport: Sport; start: string; end: string };
  /** Tennis · Thursday, December 17 · 9:00–10:00 AM */
  summary: string;
  /** Back to the time list on this day and sport. */
  timesHref: string;
  /** The signed-in person's name, or null. */
  signedInAs: string | null;
  /** What stops a signed-in person booking this time, if anything. */
  guardrail: Guardrail | null;
};

/**
 * Not signed in: name, phone and member number, then the texted code,
 * then booking. Signed in: one tap to book. Every step posts the time
 * again in hidden inputs, and the action checks it again.
 */
export function BookForm({
  slot,
  summary,
  timesHref,
  signedInAs,
  guardrail,
}: BookFormProps) {
  const [state, formAction, pending] = useActionState<BookState, FormData>(
    bookAction,
    guardrail
      ? { step: "blocked", guardrail }
      : signedInAs
        ? { step: "confirm" }
        : { step: "details" },
  );

  const slotInputs = (
    <>
      <input type="hidden" name="sport" value={slot.sport} />
      <input type="hidden" name="start" value={slot.start} />
      <input type="hidden" name="end" value={slot.end} />
    </>
  );
  const summaryLine = <p className="font-semibold">{summary}</p>;

  if (state.step === "booked") {
    return <BookedScreen state={state} timesHref={timesHref} />;
  }
  if (state.step === "confirming") {
    return (
      <ConfirmingScreen
        state={state}
        sport={slot.sport}
        formAction={formAction}
      />
    );
  }
  if (state.step === "pending") {
    return (
      <PendingScreen
        state={state}
        formAction={formAction}
        isPending={pending}
        timesHref={timesHref}
      />
    );
  }
  if (state.step === "not-booked") {
    return (
      <NotBookedScreen state={state} sport={slot.sport} timesHref={timesHref} />
    );
  }

  if (state.step === "blocked") {
    return <BlockedScreen guardrail={state.guardrail} timesHref={timesHref} />;
  }

  if (state.step === "unavailable") {
    return (
      <>
        <ResultTitle>Not booked</ResultTitle>
        {summaryLine}
        <Banner tone="out" title="That time can’t be booked now">
          It may have started already. Pick another time.
        </Banner>
        <Link
          href={timesHref}
          className={buttonStyles({ className: "self-start" })}
        >
          See open times
        </Link>
      </>
    );
  }

  if (state.step === "confirm") {
    return (
      <>
        <ScreenTitle>Confirm your booking</ScreenTitle>
        {summaryLine}
        <form
          action={formAction}
          className="flex w-full max-w-md flex-col gap-4 md:gap-6"
        >
          {slotInputs}
          {state.error ? <Banner tone="out" title={state.error} /> : null}
          <CourtPanel>
            {pending ? (
              <div className="py-6">
                <RallyLoader sport={slot.sport} label="Booking your court…" />
              </div>
            ) : (
              <p className="text-lg text-pretty">
                Booking as{" "}
                <span className="font-semibold" translate="no">
                  {signedInAs}
                </span>
                .
              </p>
            )}
          </CourtPanel>
          <Button
            type="submit"
            name="intent"
            value="confirm"
            size="lg"
            fullWidth
            isPending={pending}
            className="md:w-auto md:self-end"
          >
            {pending ? "Booking…" : "Book it"}
          </Button>
        </form>
        <form action={signOutAction}>
          <input
            type="hidden"
            name="returnTo"
            value={bookHref(slot.sport, slot)}
          />
          <Button type="submit" variant="ghost" isDisabled={pending}>
            Not you? Sign out
          </Button>
        </form>
      </>
    );
  }

  if (state.step === "code") {
    return (
      <>
        <ScreenTitle>Check your texts</ScreenTitle>
        {summaryLine}
        <form
          action={formAction}
          className="flex w-full max-w-md flex-col gap-4 md:gap-6"
        >
          {slotInputs}
          <input
            type="hidden"
            name="firstName"
            value={state.values.firstName}
          />
          <input type="hidden" name="lastName" value={state.values.lastName} />
          <input type="hidden" name="phone" value={state.values.phone} />
          <input type="hidden" name="memberId" value={state.values.memberId} />
          <CodeStep
            last4={state.phone.slice(-4)}
            devCode={state.devCode}
            error={state.error}
            pending={pending}
            submitLabel="Verify and book"
            pendingLabel="Checking…"
          />
        </form>
      </>
    );
  }

  // A real <form>: browsers only offer autofill for fields inside one.
  return (
    <>
      <ScreenTitle>Who&rsquo;s playing?</ScreenTitle>
      {summaryLine}
      <form
        action={formAction}
        autoComplete="on"
        className="flex w-full max-w-md flex-col gap-4 md:gap-6"
      >
        {slotInputs}
        {state.error ? <Banner tone="out" title={state.error} /> : null}
        <CourtPanel>
          <TextField
            label="First name"
            name="firstName"
            autoComplete="given-name"
            defaultValue={state.values?.firstName}
            isRequired
          />
          <TextField
            label="Last name"
            name="lastName"
            autoComplete="family-name"
            defaultValue={state.values?.lastName}
            isRequired
          />
          <PhoneField
            label="Mobile phone"
            name="phone"
            autoComplete="tel"
            defaultValue={state.values?.phone}
            isRequired
            placeholder="(555) 555-0142…"
            description="We text a code to check it’s you. US numbers only."
          />
          <TextField
            label="Member number (optional)"
            name="memberId"
            autoComplete="off"
            spellCheck="false"
            defaultValue={state.values?.memberId}
            description="From Northside or Riverside, if you have one."
          />
        </CourtPanel>
        <Button
          type="submit"
          name="intent"
          value="send"
          size="lg"
          fullWidth
          isPending={pending}
          className="md:w-auto md:self-end"
        >
          {pending ? "Sending…" : "Text me a code"}
        </Button>
      </form>
    </>
  );
}
