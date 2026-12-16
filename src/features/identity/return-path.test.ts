import { describe, expect, it } from "vitest";

import { signedOutPage } from "./return-path";

describe("signedOutPage", () => {
  it("returns to the time list with its query", () => {
    expect(signedOutPage("/times?date=2026-12-17&sport=pickleball")).toBe(
      "/times?date=2026-12-17&sport=pickleball",
    );
  });

  it("returns to My bookings", () => {
    expect(signedOutPage("/my-bookings")).toBe("/my-bookings");
  });

  it("returns to the home page", () => {
    expect(signedOutPage("/")).toBe("/");
  });

  it("goes to sign-in when returnTo is empty", () => {
    expect(signedOutPage("")).toBe("/sign-in");
  });

  it("goes to sign-in for a page not on the list", () => {
    expect(signedOutPage("/design")).toBe("/sign-in");
  });

  it("goes to sign-in for another site's full URL", () => {
    expect(signedOutPage("https://evil.example/times")).toBe("/sign-in");
  });

  it("goes to sign-in for a protocol-relative URL", () => {
    expect(signedOutPage("//evil.example/times")).toBe("/sign-in");
  });

  it("goes to sign-in for a backslash URL browsers read as another site", () => {
    expect(signedOutPage("/\\evil.example/times")).toBe("/sign-in");
  });

  it("goes to sign-in for a javascript: URL", () => {
    expect(signedOutPage("javascript:alert(1)")).toBe("/sign-in");
  });

  it("goes to sign-in for a path that only starts like a listed page", () => {
    expect(signedOutPage("/times-up")).toBe("/sign-in");
  });

  it("drops a fragment", () => {
    expect(signedOutPage("/my-bookings#upcoming")).toBe("/my-bookings");
  });
});
