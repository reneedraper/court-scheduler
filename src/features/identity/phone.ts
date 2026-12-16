// Pure phone helpers. US numbers only: both clubs are in Colorado, and
// Northside only accepts 10-digit US numbers.

/** A phone number in E.164 form, e.g. "+13035550142". */
export type E164 = `+1${string}`;

/**
 * Normalizes a US phone number in any common format to E.164.
 * Riverside stores numbers "as entered at the front desk", e.g.
 * "720-555-0161", "(303) 555-0142", "303.555.0163", "+1 303 555 0163".
 * Returns null when it isn't a valid 10-digit US number.
 */
export function toE164(raw: string): E164 | null {
  let digits = raw.replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("1")) digits = digits.slice(1);
  if (digits.length !== 10) return null;
  // North American area codes and exchanges never start with 0 or 1.
  if (digits[0] === "0" || digits[0] === "1") return null;
  if (digits[3] === "0" || digits[3] === "1") return null;
  return `+1${digits}`;
}

/**
 * Formats a phone field as the person types: "3035" → "(303) 5",
 * "3035550142" → "(303) 555-0142". A leading "1" or "+1" is treated as
 * the country code, so pasting "+1 303 555 0142" works too. Any leading
 * 0s and 1s are dropped, since no US area code starts with them; that
 * also keeps the result stable when formatted again. Extra digits past
 * ten are dropped.
 *
 * Punctuation is only added once a digit follows it, so backspacing
 * never gets stuck on a ")" or "-".
 */
export function formatPhoneAsTyped(input: string): string {
  const digits = input
    .replace(/\D/g, "")
    .replace(/^[01]+/, "")
    .slice(0, 10);

  if (digits.length === 0) return "";
  if (digits.length <= 3) return `(${digits}`;
  if (digits.length <= 6) return `(${digits.slice(0, 3)}) ${digits.slice(3)}`;
  return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
}

/** The 10 national digits, e.g. "3035550142", for APIs that want them. */
export function toNationalDigits(phone: E164): string {
  return phone.slice(2);
}
