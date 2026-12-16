import { AppShell, ScreenTitle } from "@/components/ui/app-shell";

import { MockupNav } from "../_components/mockup-nav";
import { MyBookingsLink } from "../_components/my-bookings-link";
import { CompactTimes } from "./compact-times.client";

export const metadata = { title: "Times (compact) · Deuce mockup" };

/** For comparing with /times on a phone: same data shape, less chrome. */
export default function CompactTimesMockup() {
  return (
    <AppShell headerAction={<MyBookingsLink />}>
      <ScreenTitle>Book a court</ScreenTitle>
      <CompactTimes />
      <MockupNav />
    </AppShell>
  );
}
