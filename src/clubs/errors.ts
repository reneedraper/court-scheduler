/**
 * - unavailable: timeout, network failure or server error on a read. Safe
 *   to retry, or skip the club and label its times unavailable.
 * - unknown_outcome: the same on a write. The club may have done it; check
 *   before saying either way.
 * - auth: the club refused our API key. A configuration problem.
 * - bad_response: the club answered with something we can't read.
 */
export type ClubErrorKind =
  "unavailable" | "unknown_outcome" | "auth" | "bad_response";

export class ClubError extends Error {
  override readonly name = "ClubError";

  constructor(
    readonly clubId: string,
    readonly kind: ClubErrorKind,
    message: string,
    options?: { cause?: unknown },
  ) {
    super(`${clubId}: ${message}`, options);
  }
}
