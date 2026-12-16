import { describe, expect, it, vi } from "vitest";

import { createReferenceCache, withReferenceCache } from "./reference-cache";

const TTL = 1_000;

function setup() {
  let time = 0;
  const cache = createReferenceCache({ ttlMs: TTL, now: () => time });
  return {
    cache,
    advance: (ms: number) => {
      time += ms;
    },
  };
}

/** A loader that returns "v1", "v2", … and counts its calls. */
function counter() {
  let calls = 0;
  const load = vi.fn(async () => `v${++calls}`);
  return load;
}

describe("createReferenceCache", () => {
  it("loads a value the first time it's asked for", async () => {
    const { cache } = setup();

    expect(await cache.get("k", counter())).toBe("v1");
  });

  it("reuses the value within the TTL without loading again", async () => {
    const { cache, advance } = setup();
    const load = counter();
    await cache.get("k", load);
    advance(TTL - 1);

    expect(await cache.get("k", load)).toBe("v1");
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("loads again once the TTL has passed", async () => {
    const { cache, advance } = setup();
    const load = counter();
    await cache.get("k", load);
    advance(TTL);

    expect(await cache.get("k", load)).toBe("v2");
  });

  it("keeps different keys apart", async () => {
    const { cache } = setup();
    await cache.get("northside", async () => "north");

    expect(await cache.get("riverside", async () => "river")).toBe("river");
  });

  it("shares one load between calls that arrive while it runs", async () => {
    const { cache } = setup();
    const load = counter();

    const values = await Promise.all([
      cache.get("k", load),
      cache.get("k", load),
    ]);

    expect(values).toEqual(["v1", "v1"]);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("passes a failed load's error to the caller", async () => {
    const { cache } = setup();

    await expect(
      cache.get("k", async () => {
        throw new Error("club down");
      }),
    ).rejects.toThrow("club down");
  });

  it("asks again on the next call after a failed load", async () => {
    const { cache } = setup();
    await cache
      .get("k", async () => {
        throw new Error("club down");
      })
      .catch(() => {});

    expect(await cache.get("k", async () => "back")).toBe("back");
  });

  it("keeps a newer value when an older expired load fails later", async () => {
    const { cache, advance } = setup();
    let failOld!: (e: Error) => void;
    const old = cache.get(
      "k",
      () => new Promise<string>((_, reject) => (failOld = reject)),
    );
    advance(TTL);
    await cache.get("k", async () => "new");

    failOld(new Error("late failure"));
    await old.catch(() => {});

    expect(await cache.get("k", async () => "newer")).toBe("new");
  });
});

describe("withReferenceCache", () => {
  function client() {
    return {
      listCourts: vi.fn(async () => ["A-T1"]),
      getAvailability: vi.fn(async (date: string) => [date]),
    };
  }

  it("serves a listed method from the cache on the second call", async () => {
    const { cache } = setup();
    const raw = client();
    const wrapped = withReferenceCache(raw, cache, "northside", ["listCourts"]);

    await wrapped.listCourts();
    await wrapped.listCourts();

    expect(raw.listCourts).toHaveBeenCalledTimes(1);
  });

  it("returns the listed method's own value", async () => {
    const { cache } = setup();
    const wrapped = withReferenceCache(client(), cache, "northside", [
      "listCourts",
    ]);

    expect(await wrapped.listCourts()).toEqual(["A-T1"]);
  });

  it("calls unlisted methods straight through every time", async () => {
    const { cache } = setup();
    const raw = client();
    const wrapped = withReferenceCache(raw, cache, "northside", ["listCourts"]);

    await wrapped.getAvailability("2026-12-17");
    await wrapped.getAvailability("2026-12-17");

    expect(raw.getAvailability).toHaveBeenCalledTimes(2);
  });

  it("keeps two clubs' data apart in one cache", async () => {
    const { cache } = setup();
    const north = withReferenceCache(
      { listCourts: async () => ["A-T1"] },
      cache,
      "northside",
      ["listCourts"],
    );
    const river = withReferenceCache(
      { listCourts: async () => ["1"] },
      cache,
      "riverside",
      ["listCourts"],
    );
    await north.listCourts();

    expect(await river.listCourts()).toEqual(["1"]);
  });

  it("shares cached data between clients made for the same club", async () => {
    const { cache } = setup();
    const first = client();
    const second = client();
    await withReferenceCache(first, cache, "northside", [
      "listCourts",
    ]).listCourts();

    await withReferenceCache(second, cache, "northside", [
      "listCourts",
    ]).listCourts();

    expect(second.listCourts).not.toHaveBeenCalled();
  });

  it("leaves the original client unchanged", async () => {
    const { cache } = setup();
    const raw = client();
    const original = raw.listCourts;

    withReferenceCache(raw, cache, "northside", ["listCourts"]);

    expect(raw.listCourts).toBe(original);
  });
});
