/** Crossed white lines at 35%: a tennis net's mesh. */
export const NET_MESH =
  "bg-[repeating-linear-gradient(45deg,--alpha(var(--color-line)/35%)_0_1px,transparent_1px_6px),repeating-linear-gradient(-45deg,--alpha(var(--color-line)/35%)_0_1px,transparent_1px_6px)]";

/**
 * A net running across, with tape top and bottom and a post at each end:
 * the court layout's net as a divider, e.g. under the header. Decorative.
 */
export function NetDivider({ className = "" }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`relative h-5 border-y-2 border-line ${NET_MESH} ${className}`}
    >
      <span className="absolute -top-1.5 -left-1 size-3 rounded-full bg-line" />
      <span className="absolute -top-1.5 -right-1 size-3 rounded-full bg-line" />
    </div>
  );
}
