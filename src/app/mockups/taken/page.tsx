import Link from "next/link";
import { AppShell, CourtPanel, ScreenTitle } from "@/components/ui/app-shell";
import { Banner } from "@/components/ui/banner";
import { buttonStyles } from "@/components/ui/button-styles";
import { TimeSlotPicker } from "@/components/ui/time-slot-picker.client";
import { MockupNav } from "../_components/mockup-nav";
import { NEAREST_TIMES } from "../_data";

export const metadata = { title: "Time taken · Deuce mockup" };

export default function TakenMockup() {
  return (
    <AppShell>
      <ScreenTitle>
        Pickles<span className="text-ball">!</span>
      </ScreenTitle>
      <Banner tone="out" title="Someone beat you to it">
        9:00–10:30 AM on Wednesday just got booked at both clubs. Nothing was
        charged or held.
      </Banner>
      <Banner tone="info" title="Riverside isn’t responding">
        These times are from Northside only. Try again in a minute for more.
      </Banner>
      <CourtPanel>
        <TimeSlotPicker groups={NEAREST_TIMES} />
      </CourtPanel>
      <Link
        href="/mockups/confirming"
        className={buttonStyles({
          size: "lg",
          fullWidth: true,
          className: "lg:w-auto lg:self-end",
        })}
      >
        Book this time
      </Link>
      <MockupNav />
    </AppShell>
  );
}
