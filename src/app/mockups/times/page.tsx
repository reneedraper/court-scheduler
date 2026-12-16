import Link from "next/link";
import { AppShell, CourtPanel, ScreenTitle } from "@/components/ui/app-shell";
import { buttonStyles } from "@/components/ui/button-styles";
import { DayPicker } from "@/components/ui/day-picker.client";
import { SportPicker } from "@/components/ui/sport-picker.client";
import { TimeSlotPicker } from "@/components/ui/time-slot-picker.client";
import { MockupNav } from "../_components/mockup-nav";
import { DAYS, TIME_GROUPS } from "../_data";

export const metadata = { title: "Times · Deuce mockup" };

export default function TimesMockup() {
  return (
    <AppShell
      headerAction={
        <Link
          href="/mockups/my-bookings"
          className="min-h-11 content-center text-sm font-semibold underline-offset-4 hover:underline"
        >
          My bookings
        </Link>
      }
    >
      <ScreenTitle>Book a court</ScreenTitle>
      <SportPicker defaultSport="tennis" />
      <DayPicker days={DAYS} />
      <CourtPanel>
        <TimeSlotPicker groups={TIME_GROUPS} defaultValue="0900-90" />
      </CourtPanel>
      <div className="sticky bottom-4">
        <Link
          href="/mockups/book"
          className={buttonStyles({ size: "lg", fullWidth: true })}
        >
          Book 9:00 AM
        </Link>
      </div>
      <MockupNav />
    </AppShell>
  );
}
