import type { Metadata } from "next";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { Temporal } from "temporal-polyfill";

import { loadClubSummaries } from "@/clubs/load";
import { SiteNav } from "@/app/_components/site-nav";
import { AppShell, CourtPanel, ScreenTitle } from "@/components/ui/app-shell";
import { buttonStyles } from "@/components/ui/button-styles";
import { RallyLoader } from "@/components/ui/rally-loader";
import { SPORT_LABEL } from "@/components/ui/sport";
import { timesHref } from "@/features/availability/time-list-links";
import {
  describeBookQuery,
  parseBookQuery,
} from "@/features/booking/book-query";
import { checkGuardrail } from "@/features/booking/booking-service";
import { getCurrentPerson } from "@/features/identity/current-person";

import { BookForm } from "./book-form.client";

export const metadata: Metadata = { title: "Book · Deuce" };

export default function BookPage({ searchParams }: PageProps<"/book">) {
  return (
    <AppShell headerAction={<SiteNav />}>
      <Suspense
        fallback={
          <CourtPanel className="items-center py-10">
            <RallyLoader label="Getting your time ready…" />
          </CourtPanel>
        }
      >
        <Book searchParams={searchParams} />
      </Suspense>
    </AppShell>
  );
}

async function Book({
  searchParams,
}: Pick<PageProps<"/book">, "searchParams">) {
  // Independent: the URL, the clubs and who's signed in.
  const [params, clubs, person] = await Promise.all([
    searchParams,
    loadClubSummaries(),
    getCurrentPerson(),
  ]);
  if (clubs.length === 0) {
    return (
      <CantBook title="No clubs to book" href="/times">
        No club is set up yet, so there&rsquo;s nothing to book.
      </CantBook>
    );
  }

  // The same zone as the time list (decisions.md).
  const timeZone = clubs[0]!.timeZone;
  const result = parseBookQuery(params, Temporal.Now.instant(), timeZone);
  if (result.kind !== "ok") {
    return (
      <CantBook
        title={
          result.kind === "past"
            ? "That time has started"
            : "That link doesn’t work"
        }
        href="/times"
      >
        {result.kind === "past"
          ? "It’s too late to book it. Pick a later time."
          : "It doesn’t point to a time we can book. Pick one from the list."}
      </CantBook>
    );
  }

  const { query } = result;
  // Signed in: say now if they can't book it, before the confirm step.
  // Signed out we don't know who they are until the code (no lookups
  // before it), so the booking itself checks. It's the form's starting
  // state only: signing in with the code re-renders this page, and a
  // booking just made must not turn into "you've got this one".
  const guardrail = person
    ? await checkGuardrail(person.id, query.start, query.end)
    : null;

  const { dateLabel, timeLabel } = describeBookQuery(query, timeZone);
  const day = query.start.toZonedDateTimeISO(timeZone).toPlainDate();
  return (
    <BookForm
      // A new time (picked from the nearest times) starts a fresh form.
      key={`${query.sport}|${query.start}|${query.end}`}
      slot={{
        sport: query.sport,
        start: query.start.toString(),
        end: query.end.toString(),
      }}
      summary={`${SPORT_LABEL[query.sport]} · ${dateLabel} · ${timeLabel}`}
      timesHref={timesHref({ date: day.toString(), sport: query.sport })}
      signedInAs={person ? `${person.firstName} ${person.lastName}` : null}
      guardrail={guardrail}
    />
  );
}

function CantBook({
  title,
  href,
  children,
}: {
  title: string;
  href: string;
  children: ReactNode;
}) {
  return (
    <>
      <ScreenTitle>{title}</ScreenTitle>
      <p className="text-lg text-pretty">{children}</p>
      <Link href={href} className={buttonStyles({ className: "self-start" })}>
        See open times
      </Link>
    </>
  );
}
