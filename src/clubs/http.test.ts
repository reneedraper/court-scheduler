import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { ClubError } from "./errors";
import { clubFetch, type ClubHttpConfig } from "./http";

const BASE = "https://club.test";
const config: ClubHttpConfig = { clubId: "n", baseUrl: BASE, headers: {} };
const PHONE_SEARCH = "/members?phone=%2B13035550142";

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

async function caught(promise: Promise<unknown>): Promise<ClubError> {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  if (!(error instanceof ClubError)) throw new Error("expected a ClubError");
  return error;
}

describe("clubFetch error messages", () => {
  it("leave the query string out when the club returns a server error", async () => {
    server.use(
      http.get(
        `${BASE}/members`,
        () => new HttpResponse(null, { status: 503 }),
      ),
    );

    const error = await caught(clubFetch(config, "GET", PHONE_SEARCH));

    expect(error.message).toBe("n: GET /members returned 503");
  });

  it("leave the query string out when the request fails on the network", async () => {
    server.use(http.get(`${BASE}/members`, () => HttpResponse.error()));

    const error = await caught(clubFetch(config, "GET", PHONE_SEARCH));

    expect(error.message).toBe("n: GET /members failed");
  });

  it("leave the query string out when the body isn't JSON", async () => {
    server.use(
      http.get(`${BASE}/members`, () => HttpResponse.text("<html>oops")),
    );

    const error = await caught(clubFetch(config, "GET", PHONE_SEARCH));

    expect(error.message).toBe("n: GET /members returned invalid JSON");
  });

  it("keep the full path when there is no query string", async () => {
    server.use(
      http.delete(
        `${BASE}/bookings/b-42`,
        () => new HttpResponse(null, { status: 500 }),
      ),
    );

    const error = await caught(clubFetch(config, "DELETE", "/bookings/b-42"));

    expect(error.message).toBe("n: DELETE /bookings/b-42 returned 500");
  });
});

describe("clubFetch redirects", () => {
  const EVIL = "https://evil.test";

  it("fails a read the club answers with a redirect", async () => {
    server.use(
      http.get(`${BASE}/members`, () =>
        HttpResponse.redirect(`${EVIL}/members`, 307),
      ),
      http.get(`${EVIL}/members`, () => HttpResponse.json([])),
    );

    const error = await caught(clubFetch(config, "GET", "/members"));

    expect([error.kind, error.message]).toEqual([
      "unavailable",
      "n: GET /members failed",
    ]);
  });

  it("never sends the API key on to the redirect's target", async () => {
    const reached: (string | null)[] = [];
    server.use(
      http.post(`${BASE}/members`, () =>
        HttpResponse.redirect(`${EVIL}/members`, 307),
      ),
      http.post(`${EVIL}/members`, ({ request }) => {
        reached.push(request.headers.get("x-api-key"));
        return HttpResponse.json({});
      }),
    );

    await caught(
      clubFetch(
        { ...config, headers: { "X-Api-Key": "secret" } },
        "POST",
        "/members",
        { firstName: "Dana" },
      ),
    );

    expect(reached).toEqual([]);
  });
});
