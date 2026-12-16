import "server-only";

import type { z } from "zod";

import { ClubError } from "./errors";

/** Browsing must not wait on a slow club (the aggregator pattern). */
export const READ_TIMEOUT_MS = 3_000;
/** A booking is worth waiting a little longer for. */
export const WRITE_TIMEOUT_MS = 8_000;

export interface ClubHttpConfig {
  clubId: string;
  baseUrl: string;
  /** Auth headers for this club, e.g. { Authorization: "Bearer …" }. */
  headers: Record<string, string>;
}

export interface ClubResponse {
  status: number;
  /** Parsed JSON, or null for an empty body. */
  body: unknown;
}

/**
 * Calls a club API. Returns every 2xx and 4xx response for the adapter to
 * interpret, except 401. Throws ClubError for 401, 5xx, timeouts, network
 * failures and unreadable bodies. On a write (anything but GET) those
 * become "unknown_outcome", because the club may have acted on it.
 */
export async function clubFetch(
  config: ClubHttpConfig,
  method: "GET" | "POST" | "DELETE",
  path: string,
  body?: unknown,
): Promise<ClubResponse> {
  const isWrite = method !== "GET";
  const failure = isWrite ? "unknown_outcome" : "unavailable";
  // Errors end up in logs, and query strings can hold personal data (a
  // member search by phone), so messages name the path only.
  const request = `${method} ${path.split("?")[0]}`;

  let response: Response;
  try {
    response = await fetch(new URL(path, config.baseUrl), {
      method,
      headers: {
        ...config.headers,
        Accept: "application/json",
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(isWrite ? WRITE_TIMEOUT_MS : READ_TIMEOUT_MS),
      cache: "no-store",
      // A redirect is never followed: fetch would resend the API key
      // header (X-Api-Key survives a cross-origin hop) and the body,
      // members' details included, to wherever it points.
      redirect: "error",
    });
  } catch (cause) {
    const timedOut =
      cause instanceof DOMException && cause.name === "TimeoutError";
    throw new ClubError(
      config.clubId,
      failure,
      `${request} ${timedOut ? "timed out" : "failed"}`,
      { cause },
    );
  }

  if (response.status === 401) {
    throw new ClubError(config.clubId, "auth", "the club refused our API key");
  }
  if (response.status >= 500) {
    throw new ClubError(
      config.clubId,
      failure,
      `${request} returned ${response.status}`,
    );
  }

  const text = await response.text().catch((cause: unknown) => {
    throw new ClubError(config.clubId, failure, "reading the body failed", {
      cause,
    });
  });
  if (text === "") return { status: response.status, body: null };
  try {
    return { status: response.status, body: JSON.parse(text) as unknown };
  } catch (cause) {
    throw new ClubError(
      config.clubId,
      "bad_response",
      `${request} returned invalid JSON`,
      { cause },
    );
  }
}

/**
 * For a status the club's docs don't list. A 4xx on a read means we sent
 * something wrong, not that the club is down.
 */
export function unexpectedStatus(
  clubId: string,
  status: number,
  what: string,
): ClubError {
  return new ClubError(
    clubId,
    "bad_response",
    `${what} returned unexpected status ${status}`,
  );
}

/**
 * Checks a response body against a schema that lists only the fields we
 * use. Extra fields are ignored (tolerant reader), never rejected.
 */
export function parseBody<T extends z.ZodType>(
  clubId: string,
  schema: T,
  body: unknown,
  what: string,
): z.infer<T> {
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new ClubError(clubId, "bad_response", `unexpected ${what}`, {
      cause: result.error,
    });
  }
  return result.data;
}
