"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useOptimistic, useState, useTransition, type ReactNode } from "react";

import { CourtPanel } from "@/components/ui/app-shell";
import { Button } from "@/components/ui/button.client";
import { buttonStyles } from "@/components/ui/button-styles";
import { DayPicker } from "@/components/ui/day-picker.client";
import { FilterSelect } from "@/components/ui/filter-select.client";
import { LengthPicker } from "@/components/ui/length-picker.client";
import {
  ANY_TIME,
  PartOfDayPicker,
} from "@/components/ui/part-of-day-picker.client";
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
};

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
      router.replace(timesHref({ ...next, part: chosenPart }), {
        scroll: false,
      });
    });
  }

  function showPart(value: string) {
    const next = value === ANY_TIME ? undefined : (value as PartOfDay);
    setChosenPart(next);
    // Native history: Next keeps its router in step, and the page isn't
    // fetched again (docs: linking-and-navigating, Native History API).
    window.history.replaceState(null, "", timesHref({ ...shown, part: next }));
  }

  const showSport = (next: Sport) => show({ sport: next, date: shown.date });
  const showLength = (next: number) => show({ ...shown, length: next });
  const shownLength = lengths.length > 0 ? shown.length : undefined;
  const dayPicker = (
    <div className="max-w-full min-w-0">
      <DayPicker
        days={days}
        value={shown.date}
        onDayChange={(next) => show({ ...shown, date: next })}
      />
    </div>
  );

  return (
    <>
      {/* Phones: sport, length and time of day as one row of dropdowns,
          then the day strip, which people change most (rec.us pattern).
          Each set is display:none at the other size, so only one is ever
          in the accessibility tree. */}
      <div className="flex flex-col gap-3 md:hidden">
        <div className="flex flex-wrap gap-2">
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
              options={[
                { id: ANY_TIME, label: "Any time" },
                ...partChoices.map(({ value, label, count }) => ({
                  id: value,
                  label,
                  count,
                })),
              ]}
            />
          ) : null}
        </div>
        {dayPicker}
      </div>
      {/* Tablets and desktops: every choice in view. */}
      <div className="flex flex-col items-start gap-6 max-md:hidden">
        <SportPicker sport={shown.sport} onSportChange={showSport} />
        {dayPicker}
        {shownLength !== undefined ? (
          <LengthPicker
            lengths={lengths}
            value={shownLength}
            onLengthChange={showLength}
            isDisabled={lengths.length < 2}
          />
        ) : null}
        {partChoices.length > 0 ? (
          <PartOfDayPicker
            options={partChoices}
            value={activePart?.value ?? ANY_TIME}
            onPartChange={showPart}
          />
        ) : null}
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
        <>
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
          {visibleGroups.length > 0 ? (
            <div className="sticky bottom-4 md:flex md:justify-end">
              {selected ? (
                <Link
                  href={bookHref(sport, selected)}
                  className={buttonStyles({
                    size: "lg",
                    fullWidth: true,
                    className: "md:w-auto",
                  })}
                >
                  {/* The pills show starts; the range lives here. */}
                  Book {selected.label}
                </Link>
              ) : (
                <Button size="lg" fullWidth isDisabled className="md:w-auto">
                  Pick a time
                </Button>
              )}
            </div>
          ) : null}
        </>
      )}
    </>
  );
}
