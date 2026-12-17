import { describe, expect, it } from "vitest";

import { checkMemberId } from "./member-id";

describe("checkMemberId", () => {
  it("accepts a Northside member number", () => {
    expect(checkMemberId("mb_7d1w5k")).toEqual({
      ok: true,
      memberId: "mb_7d1w5k",
    });
  });

  it("accepts a Riverside member number", () => {
    expect(checkMemberId("20002")).toEqual({ ok: true, memberId: "20002" });
  });

  it("returns an empty member number when left blank", () => {
    expect(checkMemberId("")).toEqual({ ok: true, memberId: "" });
  });

  it("returns an empty member number when only spaces are typed", () => {
    expect(checkMemberId("   ")).toEqual({ ok: true, memberId: "" });
  });

  it("trims spaces around the number", () => {
    expect(checkMemberId("  20002 ")).toEqual({ ok: true, memberId: "20002" });
  });

  it("refuses a number with a space inside", () => {
    expect(checkMemberId("mb 7d1w5k").ok).toBe(false);
  });

  it("refuses a number with punctuation a club never uses", () => {
    expect(checkMemberId("20002'; drop table people;--").ok).toBe(false);
  });

  it("refuses a number longer than 40 characters", () => {
    expect(checkMemberId("1".repeat(41)).ok).toBe(false);
  });

  it("accepts a number exactly 40 characters long", () => {
    expect(checkMemberId("1".repeat(40))).toEqual({
      ok: true,
      memberId: "1".repeat(40),
    });
  });

  it("tells the person how to fix a bad number", () => {
    expect(checkMemberId("mb 7d1w5k")).toEqual({
      ok: false,
      error:
        "Check your member number: it has only letters, numbers, dashes and underscores. Or leave it blank.",
    });
  });
});
