import Link from "next/link";
import type { ReactNode } from "react";

/** The link on the right of the header, e.g. My bookings. */
export function HeaderLink({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      className="min-h-11 content-center text-sm font-semibold underline-offset-4 hover:underline"
    >
      {children}
    </Link>
  );
}
