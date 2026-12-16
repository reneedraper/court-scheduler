import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { Clock, serveFakeClub, type RunningFakeClub } from "./core.ts";
import { createFakeNorthside } from "./northside.ts";

const KEY = "test-key";
const clock = new Clock();
let server: RunningFakeClub;

beforeAll(async () => {
  server = await serveFakeClub(
    createFakeNorthside({ apiKey: KEY, clock }),
    clock,
    0,
  );
});
afterAll(() => server.close());
beforeEach(() => control("reset"));

async function control(name: string, body?: unknown): Promise<number> {
  const response = await fetch(`${server.url}/__fake/${name}`, {
    method: "POST",
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return response.status;
}

function getCourts(signal?: AbortSignal): Promise<Response> {
  return fetch(`${server.url}/courts`, {
    headers: { Authorization: `Bearer ${KEY}` },
    signal,
  });
}

describe("fake club faults", () => {
  it("answers the next requests with 503 when told to fail them", async () => {
    await control("faults", { failNext: 2 });

    const statuses = [];
    for (let i = 0; i < 3; i++) statuses.push((await getCourts()).status);

    expect(statuses).toEqual([503, 503, 200]);
  });

  it("never answers a request it was told to hang", async () => {
    await control("faults", { hangNext: 1 });

    const outcome = await getCourts(AbortSignal.timeout(200)).then(
      () => "answered",
      (error: unknown) =>
        error instanceof DOMException ? error.name : "other",
    );

    expect(outcome).toBe("TimeoutError");
  });

  it("delays answers by the requested time", async () => {
    await control("faults", { delayMs: 150 });

    const started = performance.now();
    await getCourts();

    expect(performance.now() - started).toBeGreaterThanOrEqual(140);
  });

  it("clears faults on reset", async () => {
    await control("faults", { failNext: 5 });
    await control("reset");

    expect((await getCourts()).status).toBe(200);
  });
});

describe("fake club clock", () => {
  it("rejects a clock value that isn't an ISO instant", async () => {
    expect(await control("clock", { now: "tomorrow" })).toBe(400);
  });

  it("pins now to the given instant", async () => {
    await control("clock", { now: "2026-12-16T12:00:00Z" });

    expect(clock.now().toString()).toBe("2026-12-16T12:00:00Z");
  });
});
