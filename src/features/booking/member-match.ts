// Pure: decides which club member record (if any) a person books under.
// The phone has been verified with a code before any of this runs, so it
// is the strong signal; names only confirm it. No I/O.
import type { ClubMember } from "@/clubs/adapter";
import type { E164 } from "@/features/identity/phone";

export interface PersonName {
  firstName: string;
  lastName: string;
}

/**
 * A name reduced to what matters for matching: "Kevin O'Brien",
 * "kevin obrien" and " KEVIN  O’BRIEN " all become "kevin|obrien".
 * Accents are dropped (José → jose); anything but letters and digits goes.
 */
export function nameKey(name: PersonName): string {
  return `${simplify(name.firstName)}|${simplify(name.lastName)}`;
}

export function sameName(a: PersonName, b: PersonName): boolean {
  return nameKey(a) === nameKey(b);
}

export type PhoneMatch =
  /** Members on this phone with this name (usually one; front-desk duplicates make more). */
  | { kind: "match"; members: ClubMember[] }
  /** Nobody on this phone: safe to create a member. */
  | { kind: "none" }
  /**
   * The phone has members, but none with this name: a typo ("Dana
   * Whitfeld"), a nickname (Bob for Robert) or a family member. We don't
   * guess and we don't create a near-duplicate.
   */
  | { kind: "name_mismatch" };

/** Matches a person to the members a club has on their verified phone. */
export function matchByPhone(
  person: PersonName,
  phone: E164,
  members: readonly ClubMember[],
): PhoneMatch {
  const onPhone = members.filter((m) => m.phoneE164 === phone);
  if (onPhone.length === 0) return { kind: "none" };
  const named = onPhone.filter((m) => sameName(m, person));
  return named.length > 0
    ? { kind: "match", members: named }
    : { kind: "name_mismatch" };
}

/**
 * A member number typed on the form is trusted only when the record has
 * the verified phone. The name alone isn't proof: anyone can type a
 * member's name and number (security review, 2026-12-16). Someone whose
 * club still has an old phone books under a new record instead.
 */
export function trustMemberId(phone: E164, member: ClubMember): boolean {
  return member.phoneE164 === phone;
}

/**
 * One record when a club has the same person more than once (Riverside's
 * Kevin O'Brien #20007 and Kevin OBrien #20008): the one whose birth date
 * we already know from another club, then the most complete, then the
 * oldest (lowest number; text ids in order). Throws on an empty list.
 */
export function pickDuplicate(
  members: readonly ClubMember[],
  knownBirthDates: ReadonlySet<string>,
): ClubMember {
  if (members.length === 0) throw new Error("pickDuplicate: no members");
  return [...members].sort(
    (a, b) =>
      knownBirth(b, knownBirthDates) - knownBirth(a, knownBirthDates) ||
      completeness(b) - completeness(a) ||
      compareIds(a.externalId, b.externalId),
  )[0]!;
}

function knownBirth(member: ClubMember, known: ReadonlySet<string>): number {
  return member.birthDate !== null && known.has(member.birthDate) ? 1 : 0;
}

function completeness(member: ClubMember): number {
  return [member.phoneE164, member.email, member.birthDate].filter(
    (value) => value !== null && value !== "",
  ).length;
}

/** Numeric ids by value (20007 before 20008, 999 before 1000), else as text. */
function compareIds(a: string, b: string): number {
  const numeric = /^\d+$/;
  if (numeric.test(a) && numeric.test(b)) {
    return a.length - b.length || (a < b ? -1 : a > b ? 1 : 0);
  }
  return a < b ? -1 : a > b ? 1 : 0;
}

function simplify(part: string): string {
  return part
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");
}
