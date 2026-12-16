import { describe, expect, it } from "vitest";

import type { ClubMember } from "@/clubs/adapter";
import type { E164 } from "@/features/identity/phone";

import {
  matchByPhone,
  nameKey,
  pickDuplicate,
  sameName,
  trustMemberId,
} from "./member-match";

const DANA_PHONE: E164 = "+13035550142";
const OTHER_PHONE: E164 = "+17205550199";

function member(overrides: Partial<ClubMember> = {}): ClubMember {
  return {
    externalId: "20002",
    firstName: "Dana",
    lastName: "Whitfield",
    phoneRaw: "(303) 555-0142",
    phoneE164: DANA_PHONE,
    email: null,
    birthDate: null,
    ...overrides,
  };
}

const DANA = { firstName: "Dana", lastName: "Whitfield" };

describe("nameKey", () => {
  it("drops case, spaces and apostrophes so O'Brien matches OBrien", () => {
    expect(nameKey({ firstName: " KEVIN ", lastName: "O’Brien" })).toBe(
      nameKey({ firstName: "kevin", lastName: "OBrien" }),
    );
  });

  it("drops accents so José matches Jose", () => {
    expect(nameKey({ firstName: "José", lastName: "Núñez" })).toBe(
      "jose|nunez",
    );
  });

  it("keeps first and last name apart so the split can't be moved", () => {
    expect(
      sameName(
        { firstName: "Mary Ann", lastName: "Lee" },
        { firstName: "Mary", lastName: "Ann Lee" },
      ),
    ).toBe(false);
  });

  it("drops hyphens inside a name", () => {
    expect(
      sameName(
        { firstName: "Ana", lastName: "Smith-Jones" },
        { firstName: "ana", lastName: "smith jones" },
      ),
    ).toBe(true);
  });
});

describe("matchByPhone", () => {
  it("matches the member with the same phone and name", () => {
    const dana = member();

    expect(matchByPhone(DANA, DANA_PHONE, [dana])).toEqual({
      kind: "match",
      members: [dana],
    });
  });

  it("picks Dana, not Eli, on a phone the family shares", () => {
    const dana = member();
    const eli = member({ externalId: "20003", firstName: "Eli" });

    expect(matchByPhone(DANA, DANA_PHONE, [eli, dana])).toEqual({
      kind: "match",
      members: [dana],
    });
  });

  it("returns every duplicate record for the same person", () => {
    const kevin = member({
      externalId: "20007",
      firstName: "Kevin",
      lastName: "O'Brien",
    });
    const kevinAgain = member({
      externalId: "20008",
      firstName: "Kevin",
      lastName: "OBrien",
    });

    expect(
      matchByPhone({ firstName: "Kevin", lastName: "O'Brien" }, DANA_PHONE, [
        kevin,
        kevinAgain,
      ]),
    ).toEqual({ kind: "match", members: [kevin, kevinAgain] });
  });

  it("says none when nobody has the phone", () => {
    expect(matchByPhone(DANA, DANA_PHONE, [])).toEqual({ kind: "none" });
  });

  it("ignores members whose phone is different from the verified one", () => {
    expect(
      matchByPhone(DANA, DANA_PHONE, [member({ phoneE164: OTHER_PHONE })]),
    ).toEqual({ kind: "none" });
  });

  it("ignores members whose phone couldn't be read", () => {
    expect(
      matchByPhone(DANA, DANA_PHONE, [member({ phoneE164: null })]),
    ).toEqual({ kind: "none" });
  });

  it("reports a name mismatch for a misspelled name on a known phone", () => {
    expect(
      matchByPhone({ firstName: "Dana", lastName: "Whitfeld" }, DANA_PHONE, [
        member(),
      ]),
    ).toEqual({ kind: "name_mismatch" });
  });

  it("reports a name mismatch for a nickname rather than guessing", () => {
    expect(
      matchByPhone({ firstName: "Bob", lastName: "Stone" }, DANA_PHONE, [
        member({ firstName: "Robert", lastName: "Stone" }),
      ]),
    ).toEqual({ kind: "name_mismatch" });
  });
});

describe("trustMemberId", () => {
  it("trusts a record with the verified phone under another first name", () => {
    expect(
      trustMemberId(
        { firstName: "Bob", lastName: "Stone" },
        DANA_PHONE,
        member({ firstName: "Robert", lastName: "Stone" }),
      ),
    ).toBe(true);
  });

  it("trusts a record with the same name and an old phone", () => {
    expect(
      trustMemberId(DANA, OTHER_PHONE, member({ phoneE164: DANA_PHONE })),
    ).toBe(true);
  });

  it("refuses a record with neither the phone nor the name", () => {
    expect(
      trustMemberId(
        { firstName: "Pat", lastName: "Lee" },
        OTHER_PHONE,
        member(),
      ),
    ).toBe(false);
  });
});

describe("pickDuplicate", () => {
  const kevin = member({
    externalId: "20007",
    firstName: "Kevin",
    lastName: "O'Brien",
    birthDate: "1995-08-17",
  });
  const kevinAgain = member({
    externalId: "20008",
    firstName: "Kevin",
    lastName: "OBrien",
    email: "kevin@example.com",
  });

  it("prefers the record whose birth date another club knows", () => {
    expect(
      pickDuplicate([kevinAgain, kevin], new Set(["1995-08-17"])).externalId,
    ).toBe("20007");
  });

  it("prefers the most complete record when no birth date is known", () => {
    const sparse = member({ externalId: "20001", phoneE164: null });

    expect(pickDuplicate([sparse, kevinAgain], new Set()).externalId).toBe(
      "20008",
    );
  });

  it("prefers the oldest record when they are equally complete", () => {
    expect(
      pickDuplicate(
        [member({ externalId: "20008" }), member({ externalId: "20007" })],
        new Set(),
      ).externalId,
    ).toBe("20007");
  });

  it("orders numeric ids by value, not as text", () => {
    expect(
      pickDuplicate(
        [member({ externalId: "1000" }), member({ externalId: "999" })],
        new Set(),
      ).externalId,
    ).toBe("999");
  });

  it("orders text ids alphabetically", () => {
    expect(
      pickDuplicate(
        [member({ externalId: "mb_b" }), member({ externalId: "mb_a" })],
        new Set(),
      ).externalId,
    ).toBe("mb_a");
  });

  it("returns the only record", () => {
    expect(pickDuplicate([kevin], new Set()).externalId).toBe("20007");
  });

  it("throws on an empty list", () => {
    expect(() => pickDuplicate([], new Set())).toThrow("no members");
  });
});
