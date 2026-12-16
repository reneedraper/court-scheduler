import { Suspense } from "react";
import { Temporal } from "temporal-polyfill";

import { AppShell, CourtPanel, ScreenTitle } from "@/components/ui/app-shell";
import { RallyLoader } from "@/components/ui/rally-loader";
import { SPORT_LABEL } from "@/components/ui/sport";
import type { MergedSlot } from "@/features/availability/merge";
import {
  longDate,
  parseTimeListQuery,
  timeListView,
} from "@/features/availability/time-list";

import { TimeList } from "../../times/time-list.client";
import { MockupNav } from "../_components/mockup-nav";
import { MyBookingsLink } from "../_components/my-bookings-link";
import { fakeStarts, LENGTHS } from "../_fake-times";

export const metadata = { title: "Times · Deuce mockup" };

const TZ = "America/Denver";
/** The mockups' fixed "now": 6 AM on their first day, so every part is ahead. */
const NOW = Temporal.PlainDate.from("2026-12-16")
  .toZonedDateTime({
    timeZone: TZ,
    plainTime: Temporal.PlainTime.from("06:00"),
  })
  .toInstant();

/**
 * The real time list (the same component and the same view as /times)
 * with fake times, so the mockup shows what the app shows: the compact
 * layout on phones, the two panes on tablets and desktops. Filters and
 * the Book button stay inside /mockups.
 */
export default function TimesMockup({
  searchParams,
}: PageProps<"/mockups/times">) {
  return (
    <AppShell width="full" headerAction={<MyBookingsLink />}>
      <ScreenTitle>Book a court</ScreenTitle>
      <Suspense
        fallback={
          <CourtPanel className="items-center py-10">
            <RallyLoader label="Finding open courts…" />
          </CourtPanel>
        }
      >
        <FakeTimes searchParams={searchParams} />
      </Suspense>
      <MockupNav />
    </AppShell>
  );
}

async function FakeTimes({
  searchParams,
}: Pick<PageProps<"/mockups/times">, "searchParams">) {
  const today = NOW.toZonedDateTimeISO(TZ).toPlainDate();
  const { date, sport, length, part } = parseTimeListQuery(
    await searchParams,
    today,
  );
  const slots: MergedSlot[] = LENGTHS[sport].flatMap((minutes) =>
    fakeStarts(sport, minutes).map((minute) => {
      const start = date
        .toZonedDateTime({
          timeZone: TZ,
          plainTime: Temporal.PlainTime.from({
            hour: Math.floor(minute / 60),
            minute: minute % 60,
          }),
        })
        .toInstant();
      return {
        sport,
        start,
        end: start.add({ minutes }),
        lengthMinutes: minutes,
        candidates: [],
      };
    }),
  );
  const view = timeListView(
    slots,
    { date, ...(length === undefined ? {} : { length }) },
    NOW,
    TZ,
  );

  return (
    <TimeList
      sport={sport}
      date={date.toString()}
      {...view}
      part={part}
      emptyMessage={`No open ${SPORT_LABEL[sport].toLowerCase()} courts on ${longDate(date)}. Try another day.`}
      paths={{ times: "/mockups/times", book: "/mockups/book" }}
    />
  );
}
