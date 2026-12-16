import { tv } from "tailwind-variants";

export type BookingStatus = "booked" | "pending" | "cancelled";

const badgeStyles = tv({
  slots: {
    root: "inline-flex items-center gap-1.5 rounded-full px-3 py-0.5 text-xs font-bold tracking-wide uppercase",
    dot: "size-2 rounded-full",
  },
  variants: {
    status: {
      booked: { root: "bg-ball text-ink", dot: "bg-ink" },
      // Waiting on the club to confirm: pulses gently, even with reduced motion.
      pending: {
        root: "bg-line text-ink",
        dot: "animate-calm-pulse bg-court",
      },
      cancelled: {
        root: "border border-line/60 text-line/80 line-through",
        dot: "hidden",
      },
    },
  },
});

const LABEL: Record<BookingStatus, string> = {
  booked: "Booked",
  pending: "Pending",
  cancelled: "Cancelled",
};

export function Badge({ status }: { status: BookingStatus }) {
  const styles = badgeStyles({ status });
  return (
    <span className={styles.root()}>
      <span aria-hidden="true" className={styles.dot()} />
      {LABEL[status]}
    </span>
  );
}
