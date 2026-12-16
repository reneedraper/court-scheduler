import Link from "next/link";
import { AppShell, CourtPanel, ScreenTitle } from "@/components/ui/app-shell";
import { buttonStyles } from "@/components/ui/button-styles";
import { DayPicker } from "@/components/ui/day-picker.client";
import { SportPicker } from "@/components/ui/sport-picker.client";
import { TimeSlotPicker } from "@/components/ui/time-slot-picker.client";
import { MockupNav } from "../_components/mockup-nav";
import { MyBookingsLink } from "../_components/my-bookings-link";
import { DAYS, TIME_GROUPS } from "../_data";

export const metadata = { title: "Times · Deuce mockup" };

export default function TimesMockup() {
  return (
    <AppShell headerAction={<MyBookingsLink />}>
      <ScreenTitle>Book a court</ScreenTitle>
      <div className="flex flex-col items-start gap-6">
        <SportPicker />
        <div className="max-w-full min-w-0">
          <DayPicker days={DAYS} />
        </div>
      </div>
      <CourtPanel>
        <TimeSlotPicker groups={TIME_GROUPS} defaultValue="0900-90" />
      </CourtPanel>
      <div className="sticky bottom-4 lg:flex lg:justify-end">
        <Link
          href="/mockups/book"
          className={buttonStyles({
            size: "lg",
            fullWidth: true,
            className: "lg:w-auto",
          })}
        >
          Book 9:00 AM
        </Link>
      </div>
      <MockupNav />
    </AppShell>
  );
}
