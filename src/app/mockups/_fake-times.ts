// Fake times for the time-list mockups only. Nothing here talks to a club.

export type MockSport = "tennis" | "pickleball";
export type MockPart = "morning" | "afternoon" | "evening";

export const LENGTHS: Record<MockSport, number[]> = {
  tennis: [60],
  pickleball: [45, 90],
};

export const PARTS: {
  id: MockPart;
  label: string;
  from: number;
  to: number;
}[] = [
  { id: "morning", label: "Morning", from: 7 * 60, to: 12 * 60 },
  { id: "afternoon", label: "Afternoon", from: 12 * 60, to: 17 * 60 },
  { id: "evening", label: "Evening", from: 17 * 60, to: 21 * 60 + 1 },
];

export type MockSlot = { start: number; end: number; part: MockPart };

/** Starts every 15 minutes, 7:00 AM to 9:00 PM, with some already booked. */
export function fakeSlots(sport: MockSport, length: number): MockSlot[] {
  const slots: MockSlot[] = [];
  for (let start = 7 * 60, i = 0; start <= 21 * 60; start += 15, i++) {
    const booked = sport === "tennis" ? i % 4 === 3 : i % 5 === 2;
    if (booked || (length === 90 && i % 3 === 1)) continue;
    const part = PARTS.find((p) => start >= p.from && start < p.to)!.id;
    slots.push({ start, end: start + length, part });
  }
  return slots;
}

/** 7:00 AM, with a narrow no-break space like the real labels. */
export function clock(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")}\u202f${h < 12 ? "AM" : "PM"}`;
}

/** 5:00–5:45 PM, like Intl's formatRange: the period once when shared. */
export function range(slot: MockSlot): string {
  const start = clock(slot.start);
  const end = clock(slot.end);
  const samePeriod = start.slice(-2) === end.slice(-2);
  return `${samePeriod ? start.slice(0, -3) : start}–${end}`;
}
