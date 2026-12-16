// A small stateful stand-in for a club API, for development, Playwright,
// the concurrency test and load tests. Never imports from src/: a fake
// that shared code with our adapters could share their bugs too.
//
// Runs under plain Node (type stripping), so imports keep their .ts
// extension and nothing here may use TypeScript-only runtime syntax
// (enums, namespaces, parameter properties).
import {
  createServer,
  type IncomingHttpHeaders,
  type ServerResponse,
} from "node:http";
import type { AddressInfo } from "node:net";

import { Temporal } from "temporal-polyfill";

export interface FakeRequest {
  method: string;
  /** Path without the query string, e.g. "/bookings/bk_1". */
  path: string;
  query: URLSearchParams;
  headers: IncomingHttpHeaders;
  /** Parsed JSON, undefined for no body. */
  body: unknown;
  /** True when a body was sent but isn't JSON. */
  bodyInvalid: boolean;
}

export interface FakeResponse {
  status: number;
  /** Serialized as JSON; leave out for an empty body. */
  body?: unknown;
}

/** A club the server can host. Each vendor's fake implements this. */
export interface FakeClub {
  handle(request: FakeRequest): FakeResponse;
  /** Back to the seed state. */
  reset(): void;
  /**
   * Records a booking made at the club's front desk (another key), so a
   * test can make a court taken. Takes the body of the club's own create
   * booking request.
   */
  addFrontDeskBooking(body: unknown): FakeResponse;
}

/** "Now" for the fake. Tests pin it so open times are predictable. */
export class Clock {
  #pinned: Temporal.Instant | null = null;

  now(): Temporal.Instant {
    return this.#pinned ?? Temporal.Now.instant();
  }

  pin(instant: Temporal.Instant | null): void {
    this.#pinned = instant;
  }
}

interface Faults {
  /** Added before every API response. */
  delayMs: number;
  /** The next N API requests get a 503. */
  failNext: number;
  /** The next N API requests never get a response. */
  hangNext: number;
}

const NO_FAULTS: Faults = { delayMs: 0, failNext: 0, hangNext: 0 };

export interface RunningFakeClub {
  /** Base URL, e.g. http://127.0.0.1:4101 */
  url: string;
  /** "GET /v1/schedule" for each API request since the last reset (no query strings or control calls). */
  requests(): readonly string[];
  close(): Promise<void>;
}

/**
 * Serves a fake club on 127.0.0.1. Port 0 picks a free port.
 *
 * Test-only control endpoints (no key needed, never on a real club):
 * - POST /__fake/reset              seed state, real clock, no faults,
 *                                   empty request log
 * - POST /__fake/clock  {now}       pin "now" (ISO instant), or null
 * - POST /__fake/faults {delayMs, failNext, hangNext}
 * - POST /__fake/front-desk {…}     a booking someone else made
 */
export async function serveFakeClub(
  club: FakeClub,
  clock: Clock,
  port: number,
): Promise<RunningFakeClub> {
  let faults: Faults = { ...NO_FAULTS };
  let requestLog: string[] = [];

  function control(path: string, body: unknown): FakeResponse {
    const input = (body ?? {}) as Record<string, unknown>;
    switch (path) {
      case "/__fake/reset":
        club.reset();
        clock.pin(null);
        faults = { ...NO_FAULTS };
        requestLog = [];
        return { status: 204 };
      case "/__fake/clock": {
        if (input.now === null) {
          clock.pin(null);
          return { status: 204 };
        }
        try {
          clock.pin(Temporal.Instant.from(String(input.now)));
          return { status: 204 };
        } catch {
          return { status: 400, body: { error: "now must be an ISO instant" } };
        }
      }
      case "/__fake/faults":
        faults = {
          delayMs: nonNegative(input.delayMs),
          failNext: nonNegative(input.failNext),
          hangNext: nonNegative(input.hangNext),
        };
        return { status: 204 };
      case "/__fake/front-desk":
        return club.addFrontDeskBooking(input);
      default:
        return { status: 404, body: { error: "unknown control endpoint" } };
    }
  }

  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://fake");
    const text = await readBody(req);
    let body: unknown;
    let bodyInvalid = false;
    if (text !== "") {
      try {
        body = JSON.parse(text);
      } catch {
        bodyInvalid = true;
      }
    }

    if (url.pathname.startsWith("/__fake/")) {
      if (req.method !== "POST") return send(res, { status: 405 });
      return send(res, control(url.pathname, body));
    }

    requestLog.push(`${req.method ?? "GET"} ${url.pathname}`);
    if (faults.hangNext > 0) {
      faults.hangNext--;
      return; // Never answer; the client's timeout has to fire.
    }
    if (faults.delayMs > 0) await sleep(faults.delayMs);
    if (faults.failNext > 0) {
      faults.failNext--;
      return send(res, { status: 503, body: { error: "injected failure" } });
    }

    send(
      res,
      club.handle({
        method: req.method ?? "GET",
        path: url.pathname,
        query: url.searchParams,
        headers: req.headers,
        body,
        bodyInvalid,
      }),
    );
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
  const { port: actualPort } = server.address() as AddressInfo;

  return {
    url: `http://127.0.0.1:${actualPort}`,
    requests: () => [...requestLog],
    close: () =>
      new Promise<void>((resolve, reject) => {
        // Hung requests would otherwise keep the server open forever.
        server.closeAllConnections();
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  };
}

function send(res: ServerResponse, response: FakeResponse): void {
  if (response.body === undefined) {
    res.writeHead(response.status).end();
    return;
  }
  res
    .writeHead(response.status, { "Content-Type": "application/json" })
    .end(JSON.stringify(response.body));
}

async function readBody(req: AsyncIterable<Buffer>): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function nonNegative(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.floor(value)
    : 0;
}

// Helpers shared by the vendor fakes.

/** Both clubs accept dates from 7 days back to 90 days ahead. */
export function dateInRange(
  date: Temporal.PlainDate,
  today: Temporal.PlainDate,
): boolean {
  return (
    Temporal.PlainDate.compare(date, today.subtract({ days: 7 })) >= 0 &&
    Temporal.PlainDate.compare(date, today.add({ days: 90 })) <= 0
  );
}

export function parseDate(value: string | null): Temporal.PlainDate | null {
  if (value === null || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  try {
    return Temporal.PlainDate.from(value, { overflow: "reject" });
  } catch {
    return null;
  }
}

/** An ISO date-time that names its offset (Z or ±hh:mm). */
export function parseInstantWithOffset(
  value: unknown,
): Temporal.Instant | null {
  if (typeof value !== "string" || !/(Z|[+-]\d{2}:\d{2})$/i.test(value)) {
    return null;
  }
  try {
    return Temporal.Instant.from(value);
  } catch {
    return null;
  }
}

/** Half-open ranges: back-to-back bookings don't overlap. */
export function overlaps(
  a: { start: Temporal.Instant; end: Temporal.Instant },
  b: { start: Temporal.Instant; end: Temporal.Instant },
): boolean {
  return (
    Temporal.Instant.compare(a.start, b.end) < 0 &&
    Temporal.Instant.compare(b.start, a.end) < 0
  );
}

/** The 10 national digits of a US number, or null. */
export function usDigits(phone: string): string | null {
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 10) return digits;
  if (digits.length === 11 && digits.startsWith("1")) return digits.slice(1);
  return null;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
