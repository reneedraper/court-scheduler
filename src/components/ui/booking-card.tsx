import type { ReactNode } from "react";
import { Badge, type BookingStatus } from "./badge";
import { SPORT_LABEL, type Sport } from "./sport";

export type BookingCardProps = {
  clubName: string;
  courtName: string;
  sport: Sport;
  /** Club-local, already formatted: Wednesday, Dec 16 */
  dateLabel: string;
  /** Club-local, already formatted: 9:00–10:00 AM MST */
  timeLabel: string;
  memberNumber?: string;
  /** True when we created the membership for this booking. */
  isNewMember?: boolean;
  status?: BookingStatus;
  /** Actions, such as a cancel button. */
  children?: ReactNode;
  headingLevel?: 2 | 3;
};

/**
 * A booking as a ticket: club and court as the headline, then a torn
 * "service line" and the details.
 */
export function BookingCard({
  clubName,
  courtName,
  sport,
  dateLabel,
  timeLabel,
  memberNumber,
  isNewMember,
  status = "booked",
  children,
  headingLevel = 2,
}: BookingCardProps) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  const isCancelled = status === "cancelled";

  return (
    <article
      className={`relative rounded-court border-2 border-line bg-court text-line ${isCancelled ? "opacity-70" : ""}`}
    >
      <div className="flex items-start justify-between gap-3 p-5">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-line/80">
            {SPORT_LABEL[sport]}
          </p>
          <Heading className="font-display text-3xl leading-none font-extrabold text-balance uppercase">
            {clubName}
            <span className="block text-ball">{courtName}</span>
          </Heading>
        </div>
        <Badge status={status} />
      </div>

      {/* Ticket tear: notches cut in the surround color, joined by a dashed line. */}
      <div
        aria-hidden="true"
        className="relative h-0 border-t-2 border-dashed border-line/60"
      >
        <span className="absolute -top-3 -left-3.5 size-6 rounded-full border-2 border-line bg-surround [clip-path:inset(0_0_0_50%)]" />
        <span className="absolute -top-3 -right-3.5 size-6 rounded-full border-2 border-line bg-surround [clip-path:inset(0_50%_0_0)]" />
      </div>

      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 p-5 text-sm">
        <dt className="text-line/80">Date</dt>
        <dd className="font-semibold">{dateLabel}</dd>
        <dt className="text-line/80">Time</dt>
        <dd className="font-semibold tabular-nums">{timeLabel}</dd>
        {memberNumber ? (
          <>
            <dt className="text-line/80">Member #</dt>
            <dd className="font-semibold wrap-break-word tabular-nums">
              {memberNumber}
              {isNewMember ? (
                <span className="block font-normal text-line/80">
                  We created your membership at {clubName}.
                </span>
              ) : null}
            </dd>
          </>
        ) : null}
      </dl>

      {children ? (
        <div className="flex flex-wrap gap-3 border-t-2 border-line/30 p-5">
          {children}
        </div>
      ) : null}
    </article>
  );
}
