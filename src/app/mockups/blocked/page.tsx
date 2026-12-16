import { AppShell } from "@/components/ui/app-shell";
import { BlockedScreen } from "../../book/book-outcomes.client";
import { MockupNav } from "../_components/mockup-nav";
import { MockupSiteNav } from "../_components/mockup-site-nav";
import { MOCKUP_PATHS } from "../_data";

export const metadata = { title: "Can’t book · Deuce mockup" };

/** The real guardrail screen: signed in, with 3 bookings coming up. */
export default function BlockedMockup() {
  return (
    <AppShell headerAction={<MockupSiteNav signedIn />}>
      <BlockedScreen
        guardrail={{ kind: "limit", max: 3 }}
        timesHref={MOCKUP_PATHS.times}
        paths={MOCKUP_PATHS}
      />
      <MockupNav />
    </AppShell>
  );
}
