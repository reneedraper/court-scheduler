import { AppShell, ScreenTitle } from "@/components/ui/app-shell";

import { MockupNav } from "../_components/mockup-nav";
import { MyBookingsLink } from "../_components/my-bookings-link";
import { DesktopTimes } from "./desktop-times.client";

export const metadata = { title: "Times (desktop) · Deuce mockup" };

/** For comparing with /times on a big screen; phones use the compact one. */
export default function DesktopTimesMockup() {
  return (
    <AppShell width="full" headerAction={<MyBookingsLink />}>
      <ScreenTitle>Book a court</ScreenTitle>
      <DesktopTimes />
      <MockupNav />
    </AppShell>
  );
}
