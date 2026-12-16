import Link from "next/link";
import { AppShell, ScreenTitle } from "@/components/ui/app-shell";
import { BookingCard } from "@/components/ui/booking-card";
import { buttonStyles } from "@/components/ui/button-styles";
import { MockupNav } from "../_components/mockup-nav";
import { CHOSEN } from "../_data";

export const metadata = { title: "Booked · Deuce mockup" };

export default function BookedMockup() {
  return (
    <AppShell>
      <ScreenTitle>
        Game on<span className="text-ball">.</span>
      </ScreenTitle>
      <div className="md:max-w-xl">
        <BookingCard
          clubName="Riverside"
          courtName="Court 3"
          sport={CHOSEN.sport}
          dateLabel={CHOSEN.dateLabel}
          timeLabel={CHOSEN.timeLabel}
          memberNumber="20018"
          isNewMember
        />
      </div>
      <div className="flex flex-col gap-3 md:flex-row md:items-center">
        <Link
          href="/mockups/my-bookings"
          className={buttonStyles({
            variant: "line",
            fullWidth: true,
            className: "md:w-auto",
          })}
        >
          My bookings
        </Link>
        <Link
          href="/mockups/times"
          className={buttonStyles({ variant: "ghost" })}
        >
          Book another time
        </Link>
      </div>
      <MockupNav />
    </AppShell>
  );
}
