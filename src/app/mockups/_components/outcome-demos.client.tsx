"use client";

import {
  ConfirmingScreen,
  PendingScreen,
} from "../../book/book-outcomes.client";
import type { Sport } from "@/components/ui/sport";
import { MOCKUP_PATHS } from "../_data";

/** Mockup only: checking again does nothing, so the screen stays put. */
function noCheck() {}

/** The real "Confirming with <club>…" screen; its checks go nowhere. */
export function ConfirmingDemo({
  clubName,
  sport,
}: {
  clubName: string;
  sport: Sport;
}) {
  return (
    <ConfirmingScreen
      state={{ step: "confirming", bookingId: "demo", clubName, checks: 0 }}
      sport={sport}
      formAction={noCheck}
    />
  );
}

/** The real "Still confirming" screen, with a Check again that does nothing. */
export function PendingDemo({ clubName }: { clubName: string }) {
  return (
    <PendingScreen
      state={{ step: "pending", bookingId: "demo", clubName }}
      formAction={noCheck}
      isPending={false}
      timesHref={MOCKUP_PATHS.times}
    />
  );
}
