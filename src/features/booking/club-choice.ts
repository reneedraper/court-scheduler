// Pure: puts the courts that could take a booking in the order we try
// them (decisions.md, "Club choice"):
//   1. a club where the person is already a member (no new member record),
//   2. single-sport courts before shared ones (keeps Riverside's flexible
//      courts free for either sport),
//   3. the court that strands the fewest unbookable minutes next to it,
//   4. a stable tiebreaker: club id, then court id, then activity.
import { Temporal } from "temporal-polyfill";

import type { OpenSlot } from "@/clubs/adapter";
import type { SlotCandidate } from "@/features/availability/merge";

export interface ChoiceContext {
  start: Temporal.Instant;
  end: Temporal.Instant;
  /** Clubs where the person already has a member record. */
  memberClubIds: ReadonlySet<string>;
  /** Each club's open slots for the day and sport (every length). */
  slotsByClub: ReadonlyMap<string, readonly OpenSlot[]>;
}

export function rankCandidates(
  candidates: readonly SlotCandidate[],
  context: ChoiceContext,
): SlotCandidate[] {
  const scored = candidates.map((candidate) => ({
    candidate,
    member: context.memberClubIds.has(candidate.clubId) ? 0 : 1,
    shared: candidate.sharedCourt ? 1 : 0,
    gap: unusableGapMinutes(
      context.start,
      context.end,
      (context.slotsByClub.get(candidate.clubId) ?? []).filter(
        (slot) => slot.courtId === candidate.courtId,
      ),
    ),
  }));
  return scored
    .sort(
      (a, b) =>
        a.member - b.member ||
        a.shared - b.shared ||
        a.gap - b.gap ||
        a.candidate.clubId.localeCompare(b.candidate.clubId) ||
        a.candidate.courtId.localeCompare(b.candidate.courtId) ||
        a.candidate.activity.localeCompare(b.candidate.activity),
    )
    .map((s) => s.candidate);
}

/**
 * Minutes left free next to the booking that are too short for anyone to
 * book (shorter than the court's shortest slot). The court's free time is
 * the union of its open slots; the booking sits inside one free stretch,
 * leaving a piece before and after it. A piece of 0 is perfect (it touches
 * another booking or opening/closing time); a piece at least one slot long
 * can still be booked. Returns 0 when the slots don't cover the booking.
 */
export function unusableGapMinutes(
  start: Temporal.Instant,
  end: Temporal.Instant,
  courtSlots: readonly Pick<OpenSlot, "start" | "end">[],
): number {
  if (courtSlots.length === 0) return 0;
  const shortest = Math.min(
    ...courtSlots.map((s) => s.start.until(s.end).total("minutes")),
  );
  const stretch = freeStretches(courtSlots).find(
    (s) =>
      Temporal.Instant.compare(s.start, start) <= 0 &&
      Temporal.Instant.compare(s.end, end) >= 0,
  );
  if (!stretch) return 0;

  const before = stretch.start.until(start).total("minutes");
  const after = end.until(stretch.end).total("minutes");
  return [before, after]
    .filter((piece) => piece > 0 && piece < shortest)
    .reduce((sum, piece) => sum + piece, 0);
}

interface Stretch {
  start: Temporal.Instant;
  end: Temporal.Instant;
}

/** Overlapping or touching slots joined into stretches, in time order. */
function freeStretches(
  slots: readonly Pick<OpenSlot, "start" | "end">[],
): Stretch[] {
  const sorted = [...slots].sort((a, b) =>
    Temporal.Instant.compare(a.start, b.start),
  );
  const stretches: Stretch[] = [];
  for (const slot of sorted) {
    const last = stretches.at(-1);
    if (last && Temporal.Instant.compare(slot.start, last.end) <= 0) {
      if (Temporal.Instant.compare(slot.end, last.end) > 0) last.end = slot.end;
    } else {
      stretches.push({ start: slot.start, end: slot.end });
    }
  }
  return stretches;
}
