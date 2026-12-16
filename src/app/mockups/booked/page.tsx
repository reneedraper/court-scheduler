import { AppShell } from "@/components/ui/app-shell";
import { BookedScreen } from "../../book/book-outcomes.client";
import { MockupNav } from "../_components/mockup-nav";
import { MockupSiteNav } from "../_components/mockup-site-nav";
import { CHOSEN, MOCKUP_PATHS } from "../_data";

export const metadata = { title: "Booked · Deuce mockup" };

/** The real booked screen with a fake booking. */
export default function BookedMockup() {
  return (
    <AppShell headerAction={<MockupSiteNav signedIn />}>
      <BookedScreen
        state={{
          step: "booked",
          booking: {
            clubName: "Riverside",
            courtName: "Court 3",
            sport: CHOSEN.sport,
            dateLabel: CHOSEN.dateLabel,
            timeLabel: CHOSEN.timeLabel,
            memberNumber: "20018",
            isNewMember: true,
          },
        }}
        timesHref={MOCKUP_PATHS.times}
        paths={MOCKUP_PATHS}
      />
      <MockupNav />
    </AppShell>
  );
}
