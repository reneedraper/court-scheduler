// Fake times for the Times mockup only. Nothing here talks to a club. The
// mockup turns these into the real time list's rows, so labels, groups and
// filters come from the app's own code.

export type MockSport = "tennis" | "pickleball";

/** The lengths each sport offers, like the clubs' reservation types. */
export const LENGTHS: Record<MockSport, number[]> = {
  tennis: [60],
  pickleball: [45, 90],
};

/**
 * Start times in minutes after midnight, every 15 minutes from 7:00 AM,
 * with some already booked, and each ending by 10:00 PM.
 */
export function fakeStarts(sport: MockSport, length: number): number[] {
  const starts: number[] = [];
  for (let start = 7 * 60, i = 0; start + length <= 22 * 60; start += 15, i++) {
    const booked = sport === "tennis" ? i % 4 === 3 : i % 5 === 2;
    if (booked || (length === 90 && i % 3 === 1)) continue;
    starts.push(start);
  }
  return starts;
}
