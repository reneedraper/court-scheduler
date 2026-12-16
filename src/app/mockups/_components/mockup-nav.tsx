import Link from "next/link";

const SCREENS = [
  ["times", "Times"],
  ["sign-in", "Sign in"],
  ["book", "Book form"],
  ["code", "Code"],
  ["confirm", "Confirm (signed in)"],
  ["confirming", "Confirming"],
  ["still-confirming", "Still confirming"],
  ["booked", "Booked"],
  ["taken", "Taken"],
  ["blocked", "Can’t book"],
  ["my-bookings", "My bookings"],
] as const;

export { SCREENS };

/** Small strip under each mockup to hop between screens. */
export function MockupNav() {
  return (
    <nav
      aria-label="Mockup screens"
      className="mt-auto border-t-2 border-line/30 pt-4"
    >
      <ul role="list" className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        <li>
          <Link href="/mockups" className="underline underline-offset-4">
            All mockups
          </Link>
        </li>
        {SCREENS.map(([slug, label]) => (
          <li key={slug}>
            <Link
              href={`/mockups/${slug}`}
              className="text-line/80 underline-offset-4 hover:underline"
            >
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
