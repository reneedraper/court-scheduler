import Link from "next/link";

/** Placeholder brand name until we pick a real one. */
export function Wordmark() {
  return (
    <Link
      href="/"
      translate="no"
      className="inline-flex min-h-11 items-center gap-2 rounded-court font-display text-3xl font-black tracking-wider text-line uppercase"
    >
      Deuce
      <span aria-hidden="true" className="size-3 rounded-full bg-ball" />
    </Link>
  );
}
