"use client";

import { ConfirmDialog } from "@/components/ui/confirm-dialog.client";

/** Mockup only: pretends to cancel at the club after a short wait. */
export function CancelBookingDemo({ summary }: { summary: string }) {
  return (
    <ConfirmDialog
      triggerLabel="Cancel booking"
      title="Cancel this booking?"
      confirmLabel="Cancel booking"
      onConfirm={() => new Promise((resolve) => setTimeout(resolve, 1200))}
    >
      <p>{summary}. We&rsquo;ll mark it cancelled once the club confirms.</p>
    </ConfirmDialog>
  );
}
