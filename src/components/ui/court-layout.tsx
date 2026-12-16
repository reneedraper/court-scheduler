import type { ReactNode } from "react";

type CourtLayoutProps = {
  /** One side of the net. */
  left: ReactNode;
  /** The other side of the net. */
  right: ReactNode;
};

/**
 * A hard court seen from above, holding content on both sides of the net.
 * Wide screens: a landscape court with a vertical net, doubles alleys and
 * center marks. Phones: the court turns portrait and the net runs across.
 */
export function CourtLayout({ left, right }: CourtLayoutProps) {
  return (
    <div className="relative grid rounded-court border-4 border-line bg-court lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
      {/* Court markings, purely decorative. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 hidden lg:block"
      >
        <div className="absolute inset-x-0 top-6 border-t-2 border-line" />
        <div className="absolute inset-x-0 bottom-6 border-b-2 border-line" />
        <div className="absolute top-1/2 left-0 h-0.5 w-4 bg-line" />
        <div className="absolute top-1/2 right-0 h-0.5 w-4 bg-line" />
      </div>

      <div className="min-w-0 px-6 py-8 lg:px-12 lg:py-16">{left}</div>
      <Net />
      <div className="min-w-0 px-6 py-8 lg:px-12 lg:py-16">{right}</div>
    </div>
  );
}

const MESH =
  "bg-[repeating-linear-gradient(45deg,--alpha(var(--color-line)/35%)_0_1px,transparent_1px_6px),repeating-linear-gradient(-45deg,--alpha(var(--color-line)/35%)_0_1px,transparent_1px_6px)]";

/** Mesh with a white tape; the posts stick out past the court. */
function Net() {
  return (
    <div
      aria-hidden="true"
      className={`relative -mx-3 h-5 border-y-2 border-line lg:mx-0 lg:-my-3 lg:h-auto lg:w-5 lg:border-x-2 lg:border-y-0 ${MESH}`}
    >
      <span className="absolute -top-1.5 -left-1 size-3 rounded-full bg-line lg:-top-1 lg:-left-1.5" />
      <span className="absolute -top-1.5 -right-1 size-3 rounded-full bg-line lg:top-auto lg:-bottom-1 lg:-left-1.5" />
    </div>
  );
}
