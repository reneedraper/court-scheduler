import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Temporal } from "temporal-polyfill";

import { SiteNav } from "@/app/_components/site-nav";
import { AppShell, CourtPanel, ScreenTitle } from "@/components/ui/app-shell";
import type { BookingStatus as BadgeStatus } from "@/components/ui/badge";
import { Banner } from "@/components/ui/banner";
import { BookingCard } from "@/components/ui/booking-card";
import { buttonStyles } from "@/components/ui/button-styles";
import { RallyLoader } from "@/components/ui/rally-loader";
import { longDate, timeRangeLabel } from "@/features/availability/time-list";
import { loadMyBookings } from "@/features/booking/booking-service";
import type { BookingView } from "@/features/booking/ledger-service";
import { getCurrentPerson } from "@/features/identity/current-person";
import { SignOutButton } from "@/features/identity/sign-out-button.client";

import { SignInForm } from "../sign-in/sign-in-form.client";
import { CancelBooking } from "./cancel-booking.client";

export const metadata: Metadata = { title: "My bookings · Deuce" };

export default function MyBookingsPage({
  searchParams,
}: PageProps<"/my-bookings">) {
  return (
    <AppShell headerAction={<SiteNav page="my-bookings" />}>
      <ScreenTitle>My bookings</ScreenTitle>
      <Suspense
        fallback={
          <CourtPanel className="items-center py-10">
            <RallyLoader label="Checking with the clubs…" />
          </CourtPanel>
        }
      >
        <MyBookings searchParams={searchParams} />
      </Suspense>
    </AppShell>
  );
}

async function MyBookings({
  searchParams,
}: Pick<PageProps<"/my-bookings">, "searchParams">) {
  const [person, params] = await Promise.all([
    getCurrentPerson(),
    searchParams,
  ]);
  if (!person) {
    return (
      <>
        <p className="text-pretty">
          Sign in with the name and phone you booked with to see your bookings.
        </p>
        <SignInForm returnTo="/my-bookings" />
      </>
    );
  }

  const { bookings, unanswered } = await loadMyBookings(person.id);
  const now = Temporal.Now.instant();
  const isUpcoming = (b: BookingView) =>
    b.status !== "cancelled" && Temporal.Instant.compare(b.end, now) > 0;
  const upcoming = bookings.filter(isUpcoming);
  // Most recent first.
  const earlier = bookings.filter((b) => !isUpcoming(b)).reverse();

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-2">
        <p className="text-pretty">
          Bookings for{" "}
          <span className="font-semibold" translate="no">
            {person.firstName} {person.lastName}
          </span>
          .
        </p>
        <SignOutButton>Not you? Sign out</SignOutButton>
      </div>
      {params.cancelled === "1" ? (
        <Banner title="Booking cancelled">
          The club confirmed it. It&rsquo;s under past and cancelled.
        </Banner>
      ) : null}
      {unanswered.map((name) => (
        <Banner key={name} title={`${name} isn’t answering`}>
          Its bookings show what we last knew. We&rsquo;ll check again when you
          reload.
        </Banner>
      ))}
      <section aria-labelledby="upcoming" className="flex flex-col gap-4">
        <h2
          id="upcoming"
          className="font-display text-2xl font-extrabold uppercase"
        >
          Upcoming
        </h2>
        {upcoming.length === 0 ? (
          <CourtPanel>
            <p className="text-lg text-pretty">
              Nothing coming up. Bookings you make on Deuce show here.
            </p>
            <Link
              href="/times"
              className={buttonStyles({ className: "self-start" })}
            >
              Book a court
            </Link>
          </CourtPanel>
        ) : (
          <div className="grid items-start gap-4 md:grid-cols-2">
            {upcoming.map((booking) => (
              <Card key={booking.id} booking={booking} now={now} />
            ))}
          </div>
        )}
      </section>
      {earlier.length > 0 ? (
        <details className="group rounded-court border-2 border-line/60">
          <summary className="flex min-h-11 cursor-default list-none items-center justify-between px-4 font-display text-xl font-bold uppercase [&::-webkit-details-marker]:hidden">
            Past and cancelled
            <span
              aria-hidden="true"
              className="transition-transform group-open:rotate-45 motion-reduce:transition-none"
            >
              +
            </span>
          </summary>
          <div className="grid items-start gap-4 p-4 pt-0 md:grid-cols-2">
            {earlier.map((booking) => (
              <Card key={booking.id} booking={booking} now={now} />
            ))}
          </div>
        </details>
      ) : null}
      <p className="text-sm text-pretty text-line/80">
        Only bookings made on Deuce show here, not ones made at a club&rsquo;s
        front desk.
      </p>
    </>
  );
}

function Card({
  booking,
  now,
}: {
  booking: BookingView;
  now: Temporal.Instant;
}) {
  const day = booking.start.toZonedDateTimeISO(booking.timeZone).toPlainDate();
  const timeLabel = timeRangeLabel(
    booking.start,
    booking.end,
    booking.timeZone,
  );
  const status = badgeStatus(booking.status);
  const canCancel =
    booking.status === "confirmed" &&
    Temporal.Instant.compare(booking.start, now) > 0;
  const started =
    booking.status === "confirmed" &&
    !canCancel &&
    Temporal.Instant.compare(booking.end, now) > 0;

  return (
    <BookingCard
      headingLevel={3}
      status={status}
      clubName={booking.clubName}
      courtName={booking.courtName}
      sport={booking.sport}
      dateLabel={longDate(day)}
      timeLabel={timeLabel}
      memberNumber={booking.memberNumber ?? undefined}
    >
      {canCancel ? (
        <CancelBooking
          bookingId={booking.id}
          summary={`${booking.clubName}, ${booking.courtName}, ${longDate(day)}, ${timeLabel}`}
        />
      ) : status === "pending" ? (
        <p className="text-sm text-pretty text-line/80">
          {booking.clubName} hasn&rsquo;t confirmed yet. We&rsquo;ll check again
          next time you open this page.
        </p>
      ) : started ? (
        <p className="text-sm text-pretty text-line/80">
          It has started, so it can&rsquo;t be cancelled here.
        </p>
      ) : null}
    </BookingCard>
  );
}

function badgeStatus(status: BookingView["status"]): BadgeStatus {
  switch (status) {
    case "confirmed":
      return "booked";
    case "cancelled":
      return "cancelled";
    default:
      // holding (still being booked) and pending (the club didn't answer).
      return "pending";
  }
}
