import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { formatPhoneAsTyped, toE164, toNationalDigits } from "./phone";

describe("toE164", () => {
  // Every format seen in Riverside's real member data.
  it.each([
    ["720-555-0161", "+17205550161"],
    ["(303) 555-0142", "+13035550142"],
    ["7205550199", "+17205550199"],
    ["303.555.0163", "+13035550163"],
    ["+1 303 555 0163", "+13035550163"],
  ])("normalizes Riverside's front-desk format %s to %s", (raw, expected) => {
    expect(toE164(raw)).toBe(expected);
  });

  it("accepts a leading 1 without a plus sign", () => {
    expect(toE164("1 (303) 555-0142")).toBe("+13035550142");
  });

  it.each([
    ["", "empty"],
    ["   ", "whitespace only"],
    ["call me", "letters only"],
    ["303-555-014", "nine digits"],
    ["303-555-01422", "eleven digits not starting with 1"],
    ["+44 20 7946 0958", "a UK number"],
    ["(103) 555-0142", "an area code starting with 1"],
    ["(003) 555-0142", "an area code starting with 0"],
    ["(303) 155-0142", "an exchange starting with 1"],
    ["(303) 055-0142", "an exchange starting with 0"],
  ])("returns null for %j (%s)", (raw) => {
    expect(toE164(raw)).toBeNull();
  });
});

describe("toNationalDigits", () => {
  it("drops the +1 country code", () => {
    expect(toNationalDigits("+13035550142")).toBe("3035550142");
  });
});

describe("formatPhoneAsTyped", () => {
  it.each([
    ["", ""],
    ["3", "(3"],
    ["303", "(303"],
    ["3035", "(303) 5"],
    ["303555", "(303) 555"],
    ["3035550", "(303) 555-0"],
    ["3035550142", "(303) 555-0142"],
  ])("formats %j as %j while typing", (typed, expected) => {
    expect(formatPhoneAsTyped(typed)).toBe(expected);
  });

  it("leaves no dangling punctuation when backspacing from '(303) 5'", () => {
    // Deleting the 5 leaves "(303) ", which must collapse to "(303".
    expect(formatPhoneAsTyped("(303) ")).toBe("(303");
  });

  it("treats a pasted +1 as the country code", () => {
    expect(formatPhoneAsTyped("+1 303 555 0142")).toBe("(303) 555-0142");
  });

  it("treats a typed leading 1 as the country code", () => {
    expect(formatPhoneAsTyped("13035550142")).toBe("(303) 555-0142");
  });

  it("shows nothing when only a 1 is typed, since it is the country code", () => {
    expect(formatPhoneAsTyped("1")).toBe("");
  });

  it("drops repeated leading 1s, since no area code starts with 1", () => {
    expect(formatPhoneAsTyped("11")).toBe("");
  });

  it("drops a leading 0, since no area code starts with 0", () => {
    expect(formatPhoneAsTyped("0303")).toBe("(303");
  });

  it("keeps 0s and 1s after the area code starts", () => {
    expect(formatPhoneAsTyped("3011011010")).toBe("(301) 101-1010");
  });

  it("drops digits past ten", () => {
    expect(formatPhoneAsTyped("30355501429999")).toBe("(303) 555-0142");
  });

  it("ignores letters and symbols", () => {
    expect(formatPhoneAsTyped("303abc555!!0142")).toBe("(303) 555-0142");
  });

  it("gives the same result when run on its own output", () => {
    fc.assert(
      fc.property(fc.string(), (input) => {
        const once = formatPhoneAsTyped(input);
        expect(formatPhoneAsTyped(once)).toBe(once);
      }),
    );
  });

  it("produces a number toE164 accepts whenever ten valid digits are typed", () => {
    const validTen = fc
      .tuple(
        fc.integer({ min: 2, max: 9 }),
        fc.stringMatching(/^\d{2}$/),
        fc.integer({ min: 2, max: 9 }),
        fc.stringMatching(/^\d{6}$/),
      )
      .map(([a, b, c, d]) => `${a}${b}${c}${d}`);
    fc.assert(
      fc.property(validTen, (digits) => {
        expect(toE164(formatPhoneAsTyped(digits))).toBe(`+1${digits}`);
      }),
    );
  });
});
