import { Temporal } from "temporal-polyfill";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ClubAdapter, OpenSlot } from "@/clubs/adapter";
import { ClubError } from "@/clubs/errors";

import {
  CLUB_DEADLINE_MS,
  gatherClubSlots,
  type CircuitBreaker,
} from "./gather-slots";

const DATE = Temporal.PlainDate.from("2026-12-17");
const NOW = Temporal.Instant.from("2026-12-17T14:00:00Z");

const SLOT: OpenSlot = {
  courtId: "A-T1",
  courtName: "Tennis Court 1",
  sharedCourt: false,
  sport: "tennis",
  activity: "tennis",
  start: Temporal.Instant.from("2026-12-17T16:00:00Z"),
  end: Temporal.Instant.from("2026-12-17T17:00:00Z"),
};

/** Only getOpenSlots is used here; the rest would fail loudly. */
function adapter(
  clubId: string,
  getOpenSlots: ClubAdapter["getOpenSlots"],
): ClubAdapter {
  return { clubId, getOpenSlots } as ClubAdapter;
}
const answering = (clubId: string, slots: OpenSlot[] = [SLOT]) =>
  adapter(clubId, async () => slots);
const failing = (clubId: string, error: unknown) =>
  adapter(clubId, async () => {
    throw error;
  });
const silent = (clubId: string) =>
  adapter(clubId, () => new Promise<OpenSlot[]>(() => {}));

/** Records calls; `open` clubs are skipped. */
function breaker(open: string[] = []) {
  const calls: string[] = [];
  const store: CircuitBreaker = {
    openClubIds: async () => new Set(open),
    recordSuccess: async (clubId) => {
      calls.push(`success ${clubId}`);
    },
    recordFailure: async (clubId) => {
      calls.push(`failure ${clubId}`);
    },
  };
  return { store, calls };
}

const quiet = () => {};
const options = (store: CircuitBreaker) => ({
  date: DATE,
  sport: "tennis" as const,
  now: NOW,
  breaker: store,
  log: quiet,
});

describe("gatherClubSlots", () => {
  it("returns each club's slots in the adapters' order", async () => {
    const results = await gatherClubSlots(
      [answering("riverside", []), answering("northside")],
      options(breaker().store),
    );

    expect(results).toEqual([
      { clubId: "riverside", status: "ok", slots: [] },
      { clubId: "northside", status: "ok", slots: [SLOT] },
    ]);
  });

  it("returns no results when there are no clubs", async () => {
    expect(await gatherClubSlots([], options(breaker().store))).toEqual([]);
  });

  it("passes the date, sport and time to each club", async () => {
    const getOpenSlots = vi.fn(async () => []);

    await gatherClubSlots([adapter("northside", getOpenSlots)], {
      ...options(breaker().store),
      sport: "pickleball",
    });

    expect(getOpenSlots).toHaveBeenCalledWith(DATE, "pickleball", NOW);
  });

  it("marks a failing club unavailable and keeps the others", async () => {
    const down = new ClubError(
      "riverside",
      "unavailable",
      "GET x returned 503",
    );

    const results = await gatherClubSlots(
      [answering("northside"), failing("riverside", down)],
      options(breaker().store),
    );

    expect(results).toEqual([
      { clubId: "northside", status: "ok", slots: [SLOT] },
      { clubId: "riverside", status: "unavailable", reason: "error" },
    ]);
  });

  it("treats an unexpected exception like a club failure", async () => {
    const results = await gatherClubSlots(
      [failing("riverside", new TypeError("x is undefined"))],
      options(breaker().store),
    );

    expect(results).toEqual([
      { clubId: "riverside", status: "unavailable", reason: "error" },
    ]);
  });

  it("skips a club whose circuit is open without calling it", async () => {
    const getOpenSlots = vi.fn(async () => [SLOT]);

    const results = await gatherClubSlots(
      [adapter("riverside", getOpenSlots)],
      options(breaker(["riverside"]).store),
    );

    expect(results).toEqual([
      { clubId: "riverside", status: "unavailable", reason: "circuit_open" },
    ]);
    expect(getOpenSlots).not.toHaveBeenCalled();
  });

  it("records a success for a club that answers", async () => {
    const { store, calls } = breaker();

    await gatherClubSlots([answering("northside")], options(store));

    expect(calls).toEqual(["success northside"]);
  });

  it("records a failure for a club that fails", async () => {
    const { store, calls } = breaker();

    await gatherClubSlots([failing("riverside", new Error())], options(store));

    expect(calls).toEqual(["failure riverside"]);
  });

  it("records nothing for a club skipped by its circuit", async () => {
    const { store, calls } = breaker(["riverside"]);

    await gatherClubSlots([answering("riverside")], options(store));

    expect(calls).toEqual([]);
  });

  it("asks every club when the breaker state can't be read", async () => {
    const store: CircuitBreaker = {
      ...breaker().store,
      openClubIds: async () => {
        throw new Error("connection refused");
      },
    };

    const results = await gatherClubSlots(
      [answering("northside")],
      options(store),
    );

    expect(results).toEqual([
      { clubId: "northside", status: "ok", slots: [SLOT] },
    ]);
  });

  it("still returns a club's slots when recording its success fails", async () => {
    const store: CircuitBreaker = {
      ...breaker().store,
      recordSuccess: async () => {
        throw new Error("connection refused");
      },
    };

    const results = await gatherClubSlots(
      [answering("northside")],
      options(store),
    );

    expect(results).toEqual([
      { clubId: "northside", status: "ok", slots: [SLOT] },
    ]);
  });

  it("still reports a failing club when recording its failure fails", async () => {
    const store: CircuitBreaker = {
      ...breaker().store,
      recordFailure: async () => {
        throw new Error("connection refused");
      },
    };

    const results = await gatherClubSlots(
      [failing("riverside", new Error())],
      options(store),
    );

    expect(results).toEqual([
      { clubId: "riverside", status: "unavailable", reason: "error" },
    ]);
  });

  it("logs the club and error kind without throwing", async () => {
    const log = vi.fn();
    const down = new ClubError(
      "riverside",
      "auth",
      "the club refused our API key",
    );

    await gatherClubSlots([failing("riverside", down)], {
      ...options(breaker().store),
      log,
    });

    expect(log).toHaveBeenCalledWith(
      "riverside: open slots error: auth: riverside: the club refused our API key",
    );
  });

  describe("deadline", () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it("marks a club that hasn't answered by the deadline as timed out", async () => {
      const pending = gatherClubSlots(
        [answering("northside"), silent("riverside")],
        options(breaker().store),
      );
      await vi.advanceTimersByTimeAsync(CLUB_DEADLINE_MS);

      expect(await pending).toEqual([
        { clubId: "northside", status: "ok", slots: [SLOT] },
        { clubId: "riverside", status: "unavailable", reason: "timeout" },
      ]);
    });

    it("waits for a club that answers just before the deadline", async () => {
      const slow = adapter(
        "riverside",
        () =>
          new Promise((resolve) =>
            setTimeout(() => resolve([SLOT]), CLUB_DEADLINE_MS - 1),
          ),
      );

      const pending = gatherClubSlots([slow], options(breaker().store));
      await vi.advanceTimersByTimeAsync(CLUB_DEADLINE_MS);

      expect(await pending).toEqual([
        { clubId: "riverside", status: "ok", slots: [SLOT] },
      ]);
    });

    it("records a failure for a club that times out", async () => {
      const { store, calls } = breaker();

      const pending = gatherClubSlots([silent("riverside")], options(store));
      await vi.advanceTimersByTimeAsync(CLUB_DEADLINE_MS);
      await pending;

      expect(calls).toEqual(["failure riverside"]);
    });

    it("leaves no timer running once every club has answered", async () => {
      await gatherClubSlots([answering("northside")], options(breaker().store));

      expect(vi.getTimerCount()).toBe(0);
    });
  });
});
