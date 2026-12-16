import type { Metadata } from "next";
import { Suspense } from "react";
import { Temporal } from "temporal-polyfill";

import { loadClubSummaries } from "@/clubs/load";
import { AppShell, CourtPanel, ScreenTitle } from "@/components/ui/app-shell";
import { Banner } from "@/components/ui/banner";
import { HeaderLink } from "@/components/ui/header-link";
import { RallyLoader } from "@/components/ui/rally-loader";
import { SPORT_LABEL } from "@/components/ui/sport";
import { getOpenTimes } from "@/features/availability/availability-service";
import {
  longDate,
  parseTimeListQuery,
  timeListView,
} from "@/features/availability/time-list";

import { TimeList } from "./time-list.client";

export const metadata: Metadata = { title: "Book a court · Deuce" };

export default function TimesPage({ searchParams }: PageProps<"/times">) {
  return (
    // Full width: filters and "Your booking" beside the times on desktop.
    <AppShell
      width="full"
      headerAction={<HeaderLink href="/my-bookings">My bookings</HeaderLink>}
    >
      <ScreenTitle>Book a court</ScreenTitle>
      <Suspense
        fallback={
          // The sport is in the URL, which the static shell can't read, so
          // the first load always rallies tennis (cacheComponents).
          <CourtPanel className="items-center py-10">
            <RallyLoader label="Finding open courts…" />
          </CourtPanel>
        }
      >
        <Times searchParams={searchParams} />
      </Suspense>
    </AppShell>
  );
}

async function Times({
  searchParams,
}: Pick<PageProps<"/times">, "searchParams">) {
  // Independent: read the URL and load the clubs at the same time.
  const [params, clubs] = await Promise.all([
    searchParams,
    loadClubSummaries(),
  ]);
  if (clubs.length === 0) {
    return (
      <Banner tone="out" title="No clubs to book">
        No club is set up yet, so there are no times to show.
      </Banner>
    );
  }

  // Both clubs are in Denver. Days and times follow the first club's zone;
  // clubs in different zones would need a zone per row (decisions.md).
  const timeZone = clubs[0]!.timeZone;
  const now = Temporal.Now.instant();
  const today = now.toZonedDateTimeISO(timeZone).toPlainDate();
  const {
    date,
    sport,
    length: askedLength,
    part,
  } = parseTimeListQuery(params, today);
  const { slots, unavailable } = await getOpenTimes(date, sport);

  const view = timeListView(
    slots,
    { date, ...(askedLength === undefined ? {} : { length: askedLength }) },
    now,
    timeZone,
  );
  const names = new Map(clubs.map((club) => [club.id, club.name]));
  const noneAnswering = unavailable.length === clubs.length;

  return (
    <TimeList
      sport={sport}
      date={date.toString()}
      {...view}
      part={part}
      emptyMessage={
        noneAnswering
          ? "No club is answering right now, so there are no times to show. Try again in a minute."
          : `No open ${SPORT_LABEL[sport].toLowerCase()} courts on ${longDate(date)}. Try another day.`
      }
      notices={unavailable.map(({ clubId }) => (
        <Banner
          key={clubId}
          title={`${names.get(clubId) ?? clubId} isn’t answering`}
        >
          {noneAnswering
            ? "We’ll ask again when you reload."
            : "Its times are missing for now, so the list shows the other club only."}
        </Banner>
      ))}
    />
  );
}
