import Link from "next/link";

export function MyBookingsLink() {
  return (
    <Link
      href="/mockups/my-bookings"
      className="min-h-11 content-center text-sm font-semibold underline-offset-4 hover:underline"
    >
      My bookings
    </Link>
  );
}
