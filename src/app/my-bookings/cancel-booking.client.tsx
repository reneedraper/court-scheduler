"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Banner } from "@/components/ui/banner";
import { ConfirmDialog } from "@/components/ui/confirm-dialog.client";
import { cancelBookingAction } from "@/features/booking/my-bookings-actions";

/**
 * Cancel, behind a confirm. The booking is marked cancelled only once the
 * club confirms; then the page reloads, saying so in a status banner (the
 * card moves, so it must be announced). Otherwise it says why it's still
 * booked.
 */
export function CancelBooking({
  bookingId,
  summary,
}: {
  bookingId: string;
  summary: string;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  return (
    <>
      <ConfirmDialog
        triggerLabel="Cancel booking"
        title="Cancel this booking?"
        confirmLabel="Cancel booking"
        onConfirm={async () => {
          const result = await cancelBookingAction(bookingId);
          if (result.ok) {
            router.replace("/my-bookings?cancelled=1", { scroll: false });
          } else {
            setError(result.error);
          }
        }}
      >
        <p>{summary}. We&rsquo;ll mark it cancelled once the club confirms.</p>
      </ConfirmDialog>
      {error ? (
        <Banner tone="out" title="Still booked" className="w-full">
          {error}
        </Banner>
      ) : null}
    </>
  );
}
