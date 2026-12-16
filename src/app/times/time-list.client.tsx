"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useOptimistic, useState, useTransition, type ReactNode } from "react";

import { CourtPanel } from "@/components/ui/app-shell";
import { Button } from "@/components/ui/button.client";
import { buttonStyles } from "@/components/ui/button-styles";
import { DayPicker } from "@/components/ui/day-picker.client";
import {
  FilterSelect,
  LabelledFilterSelect,
} from "@/components/ui/filter-select.client";
import { LengthPicker } from "@/components/ui/length-picker.client";
import { ANY_TIME } from "@/components/ui/part-of-day-picker.client";
import { RallyLoader } from "@/components/ui/rally-loader";
import { SPORT_LABEL, SPORTS, type Sport } from "@/components/ui/sport";
import { SportPicker } from "@/components/ui/sport-picker.client";
import { TimeSlotPicker } from "@/components/ui/time-slot-picker.client";
import type { PartOfDay } from "@/features/availability/merge";
import type {
  DayChoice,
  PartOfDayChoice,
  TimeChoiceGroup,
} from "@/features/availability/time-list";
import { bookHref, timesHref } from "@/features/availability/time-list-links";

type Filters = { sport: Sport; date: string; length?: number };

type TimeListProps = Filters & {
  days: DayChoice[];
  /** Every length the list has; the picker shows when there are two or more. */
  lengths: number[];
  /** The time of day from the URL, if any. */
  part?: PartOfDay;
  /** The time-of-day filter; empty hides it (see partOfDayChoices). */
  partChoices: PartOfDayChoice[];
  /** Every part of the day; the time-of-day filter narrows them here. */
  groups: TimeChoiceGroup[];
  /** Shown in the panel when there are no times. */
  emptyMessage: string;
  /** Club notices, e.g. one that isn't answering. */
  notices?: ReactNode;
  /**
   * Where filters and the Book button go. Only the mockup changes them,
   * so it can show this very component without leaving /mockups.
   */
  paths?: { times: string; book: string };
};

const APP_PATHS = { times: "/times", book: "/book" };

/**
 * The filters live in the URL, so a shared or reloaded link shows the same
 * list. Picking a sport, day or length updates the pickers at once
 * (useOptimistic) and shows the loader while the server fetches the new
 * times. The time of day only narrows the times already here, so it filters
 * at once, with no server trip and no club calls, and just rewrites the URL.
 */
export function TimeList({
  sport,
  date,
  length,
  days,
  lengths,
  part,
  partChoices,
  groups,
  emptyMessage,
  notices,
  paths = APP_PATHS,
}: TimeListProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [shown, setShown] = useOptimistic<Filters>({ sport, date, length });
  // A selection belongs to the list it was made in; a new list starts empty.
  const listKey = `${sport}|${date}|${length ?? ""}`;
  const [selection, setSelection] = useState<{ list: string; id: string }>();
  // Kept across day, sport and length changes: someone after evenings
  // wants evenings tomorrow too. Only applied while it has times here.
  const [chosenPart, setChosenPart] = useState(part);
  const activePart = partChoices.find(
    (choice) => choice.value === chosenPart && choice.count > 0,
  );
  const visibleGroups = activePart
    ? groups.filter((group) => group.partOfDay === activePart.value)
    : groups;

  const selected =
    selection?.list === listKey
      ? visibleGroups
          .flatMap((group) => group.slots)
          .find((slot) => slot.id === selection.id)
      : undefined;

  const count = visibleGroups.reduce(
    (sum, group) => sum + group.slots.length,
    0,
  );
  const timesWord = count === 1 ? "time" : "times";
  const dayLabel = days.find((day) => day.value === date)?.fullLabel ?? date;

  function show(next: Filters) {
    startTransition(() => {
      setShown(next);
      router.replace(timesHref({ ...next, part: chosenPart }, paths.times), {
        scroll: false,
      });
    });
  }

  function showPart(value: string) {
    const next = value === ANY_TIME ? undefined : (value as PartOfDay);
    setChosenPart(next);
    // Native history: Next keeps its router in step, and the page isn't
    // fetched again (docs: linking-and-navigating, Native History API).
    window.history.replaceState(
      null,
      "",
      timesHref({ ...shown, part: next }, paths.times),
    );
  }

  const showSport = (next: Sport) => show({ sport: next, date: shown.date });
  const showLength = (next: number) => show({ ...shown, length: next });
  const shownLength = lengths.length > 0 ? shown.length : undefined;
  const partOptions = [
    { id: ANY_TIME, label: "Any time" },
    ...partChoices.map(({ value, label, count }) => ({
      id: value,
      label,
      count,
    })),
  ];
  const hasTimes = !isPending && visibleGroups.length > 0;

  // Rendered twice, once per layout; the other copy is display:none, so
  // only one is ever in the accessibility tree.
  const bookButton = (className: string) =>
    selected ? (
      <Link
        href={bookHref(sport, selected, paths.book)}
        className={buttonStyles({ size: "lg", fullWidth: true, className })}
      >
        {/* The pills show starts; the range lives here. */}
        Book {selected.label}
      </Link>
    ) : (
      <Button size="lg" fullWidth isDisabled className={className}>
        Pick a time
      </Button>
    );

  return (
    <div className="grid gap-4 md:grid-cols-[17.5rem_minmax(0,1fr)] md:items-start md:gap-6 lg:gap-10">
      {/* Tablets and desktops: what you're booking, on the left. Sticky,
          so the Book button stays in reach while the times scroll. */}
      <aside className="flex flex-col items-start gap-6 max-md:hidden md:sticky md:top-6">
        <SportPicker sport={shown.sport} onSportChange={showSport} />
        {shownLength !== undefined ? (
          <LengthPicker
            lengths={lengths}
            value={shownLength}
            onLengthChange={showLength}
            isDisabled={lengths.length < 2}
          />
        ) : null}
        {/* The same dropdown phones get: one control for both. */}
        {partChoices.length > 0 ? (
          <LabelledFilterSelect
            label="Time of day"
            value={activePart?.value ?? ANY_TIME}
            onChange={showPart}
            options={partOptions}
          />
        ) : null}
        <section
          aria-labelledby="your-booking"
          className="flex flex-col gap-4 self-stretch rounded-court border-2 border-line p-4"
        >
          <h2
            id="your-booking"
            className="font-display text-sm font-bold tracking-widest text-line/80 uppercase"
          >
            Your booking
          </h2>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            <dt className="text-line/70">Sport</dt>
            <dd className="font-semibold">{SPORT_LABEL[shown.sport]}</dd>
            <dt className="text-line/70">Day</dt>
            <dd className="font-semibold">{dayLabel}</dd>
            <dt className="text-line/70">Time</dt>
            <dd className="font-semibold tabular-nums">
              {selected ? selected.label : "Not picked yet"}
            </dd>
            {shownLength !== undefined ? (
              <>
                <dt className="text-line/70">Length</dt>
                <dd className="font-semibold">{shownLength} min</dd>
              </>
            ) : null}
          </dl>
          {/* One line even for "11:45 AM–12:30 PM" in the 17.5rem column. */}
          {bookButton("px-5 text-lg whitespace-nowrap")}
        </section>
      </aside>

      <div className="flex min-w-0 flex-col gap-4 md:gap-6">
        <div className="flex flex-col gap-3">
          {/* Phones: sport, length and time of day as one row of dropdowns,
              above the day strip, which people change most (rec.us). */}
          <div className="flex flex-wrap gap-2 md:hidden">
            <FilterSelect
              label="Sport"
              value={shown.sport}
              onChange={(next) => showSport(next as Sport)}
              options={SPORTS.map((id) => ({ id, label: SPORT_LABEL[id] }))}
            />
            {shownLength !== undefined ? (
              <FilterSelect
                label="Length"
                value={String(shownLength)}
                onChange={(next) => showLength(Number(next))}
                options={lengths.map((minutes) => ({
                  id: String(minutes),
                  label: `${minutes} min`,
                }))}
                isDisabled={lengths.length < 2}
              />
            ) : null}
            {partChoices.length > 0 ? (
              <FilterSelect
                label="Time of day"
                value={activePart?.value ?? ANY_TIME}
                onChange={showPart}
                options={partOptions}
              />
            ) : null}
          </div>
          <div className="max-w-full min-w-0">
            <DayPicker
              days={days}
              value={shown.date}
              onDayChange={(next) => show({ ...shown, date: next })}
            />
          </div>
        </div>
        {notices}
        {/* Says the list changed: picking a day or sport swaps it silently. */}
        <p aria-live="polite" className="sr-only">
          {isPending
            ? "Finding open courts…"
            : `${count} ${activePart ? `${activePart.label.toLowerCase()} ` : ""}${timesWord} on ${dayLabel}`}
        </p>
        {isPending ? (
          // The live region above already says it; the loader is for eyes.
          <div aria-hidden="true">
            <CourtPanel className="items-center py-10">
              <RallyLoader sport={shown.sport} label="Finding open courts…" />
            </CourtPanel>
          </div>
        ) : (
          <CourtPanel>
            {visibleGroups.length > 0 ? (
              <TimeSlotPicker
                groups={visibleGroups}
                value={selected?.id ?? null}
                onSlotChange={(id) => setSelection({ list: listKey, id })}
              />
            ) : (
              <p className="text-lg text-pretty">{emptyMessage}</p>
            )}
          </CourtPanel>
        )}
        {/* Phones: the Book button follows the thumb down the list. */}
        {hasTimes ? (
          <div className="sticky bottom-4 md:hidden">{bookButton("")}</div>
        ) : null}
      </div>
    </div>
  );
}
