import { DrizzleQueryError } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { ClubError } from "@/clubs/errors";

import { describeError } from "./describe-error";

/** What postgres.js throws: a name, a code, and a message that may quote a value. */
function postgresError(
  message: string,
  fields: { code: string; constraint_name?: string },
): Error {
  return Object.assign(new Error(message), {
    name: "PostgresError",
    ...fields,
  });
}

describe("describeError", () => {
  it("leaves out a failed query's values", () => {
    const error = new DrizzleQueryError(
      'insert into "club_members" values ($1, $2)',
      ["+13035550142", "Dana"],
      postgresError("connection terminated", { code: "57P01" }),
    );

    expect(describeError(error)).toBe(
      "DrizzleQueryError (PostgresError 57P01)",
    );
  });

  it("leaves out a Postgres message that quotes a value", () => {
    const error = postgresError(
      'invalid input syntax for type date: "1979-13-45"',
      { code: "22007" },
    );

    expect(describeError(error)).toBe("PostgresError 22007");
  });

  it("names the constraint a Postgres error broke", () => {
    const error = postgresError("conflicting key value", {
      code: "23P01",
      constraint_name: "bookings_no_court_overlap",
    });

    expect(describeError(error)).toBe(
      "PostgresError 23P01 bookings_no_court_overlap",
    );
  });

  it("gives a club error's kind and message", () => {
    const error = new ClubError("northside", "unavailable", "GET /v1/members");

    expect(describeError(error)).toBe(
      "unavailable: northside: GET /v1/members",
    );
  });

  it("gives any other error's name and message", () => {
    expect(describeError(new TypeError("bad thing"))).toBe(
      "TypeError: bad thing",
    );
  });

  it("says unknown for something thrown that isn't an Error", () => {
    expect(describeError("oops")).toBe("unknown");
  });
});
