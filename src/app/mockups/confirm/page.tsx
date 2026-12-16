import Link from "next/link";

import { AppShell, CourtPanel, ScreenTitle } from "@/components/ui/app-shell";
import { Button } from "@/components/ui/button.client";
import { buttonStyles } from "@/components/ui/button-styles";
import { MockupNav } from "../_components/mockup-nav";
import { MockupSiteNav } from "../_components/mockup-site-nav";
import { CHOSEN } from "../_data";

export const metadata = { title: "Confirm · Deuce mockup" };

/** Signed in: one tap to book, instead of the details and the code. */
export default function ConfirmMockup() {
  return (
    <AppShell headerAction={<MockupSiteNav signedIn />}>
      <ScreenTitle>Confirm your booking</ScreenTitle>
      <p className="font-semibold">
        Tennis · {CHOSEN.dateLabel} · {CHOSEN.timeLabel}
      </p>
      <div className="flex w-full max-w-md flex-col gap-4 md:gap-6">
        <CourtPanel>
          <p className="text-lg text-pretty">
            Booking as{" "}
            <span className="font-semibold" translate="no">
              Pat Lee
            </span>
            .
          </p>
        </CourtPanel>
        <Link
          href="/mockups/booked"
          className={buttonStyles({
            size: "lg",
            fullWidth: true,
            className: "md:w-auto md:self-end",
          })}
        >
          Book it
        </Link>
      </div>
      <div>
        <Button variant="ghost">Not you? Sign out</Button>
      </div>
      <MockupNav />
    </AppShell>
  );
}
