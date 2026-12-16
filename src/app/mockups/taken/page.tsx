import { AppShell } from "@/components/ui/app-shell";
import { NotBookedScreen } from "../../book/book-outcomes.client";
import { MockupNav } from "../_components/mockup-nav";
import { MockupSiteNav } from "../_components/mockup-site-nav";
import { MISSED, MOCKUP_PATHS, NEAREST_TIMES } from "../_data";

export const metadata = { title: "Time taken · Deuce mockup" };

/**
 * The real "nothing booked" screen, with the booking's own copy: someone
 * beat you to a pickleball time while Riverside wasn't answering.
 */
export default function TakenMockup() {
  return (
    <AppShell headerAction={<MockupSiteNav signedIn />}>
      <NotBookedScreen
        state={{
          step: "not-booked",
          title: "Someone beat you to it",
          message: `${MISSED.timeLabel} on ${MISSED.dateLabel} just got booked. Nothing was held for you.`,
          note: {
            title: "Riverside is not responding",
            message:
              "These times are from the clubs that answered. Try again in a minute for more.",
          },
          nearest: NEAREST_TIMES,
        }}
        sport={MISSED.sport}
        timesHref={MOCKUP_PATHS.times}
        paths={MOCKUP_PATHS}
      />
      <MockupNav />
    </AppShell>
  );
}
