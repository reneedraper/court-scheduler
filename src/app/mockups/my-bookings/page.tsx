import { AppShell, ScreenTitle } from "@/components/ui/app-shell";
import { BookingCard } from "@/components/ui/booking-card";
import { MockupNav } from "../_components/mockup-nav";
import { CancelBookingDemo } from "../_components/cancel-booking.client";

export const metadata = { title: "My bookings · Deuce mockup" };

export default function MyBookingsMockup() {
  return (
    <AppShell>
      <ScreenTitle>My bookings</ScreenTitle>
      <section aria-labelledby="upcoming" className="flex flex-col gap-4">
        <h2
          id="upcoming"
          className="font-display text-2xl font-extrabold uppercase"
        >
          Upcoming
        </h2>
        <div className="grid items-start gap-4 md:grid-cols-2">
          <BookingCard
            headingLevel={3}
            clubName="Riverside"
            courtName="Court 3"
            sport="tennis"
            dateLabel="Wednesday, December 16"
            timeLabel="9:00–10:30 AM"
            memberNumber="20018"
          >
            <CancelBookingDemo summary="Riverside, Court 3, Wednesday 9:00 AM" />
          </BookingCard>
          <BookingCard
            headingLevel={3}
            status="pending"
            clubName="Northside"
            courtName="Pickleball 2"
            sport="pickleball"
            dateLabel="Saturday, December 19"
            timeLabel="10:00–11:00 AM"
            memberNumber="mb_7d1w5k"
          >
            <p className="text-sm text-pretty text-line/80">
              Northside hasn&rsquo;t confirmed yet. We&rsquo;ll check again next
              time you open this page.
            </p>
          </BookingCard>
        </div>
      </section>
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
          <BookingCard
            headingLevel={3}
            status="cancelled"
            clubName="Northside"
            courtName="Court 1"
            sport="tennis"
            dateLabel="Monday, December 14"
            timeLabel="6:00–7:00 PM"
          />
        </div>
      </details>
      <MockupNav />
    </AppShell>
  );
}
