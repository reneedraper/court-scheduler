import Link from "next/link";
import { AppShell, ScreenTitle } from "@/components/ui/app-shell";
import { SCREENS } from "./_components/mockup-nav";

export const metadata = { title: "Mockups · Deuce" };

export default function MockupsIndex() {
  return (
    <AppShell>
      <ScreenTitle>Mockups</ScreenTitle>
      <p className="text-pretty text-line/80">
        Every screen of the booking flow, with fake data. Nothing here calls a
        club.
      </p>
      <ol className="flex flex-col gap-2">
        {SCREENS.map(([slug, label], index) => (
          <li key={slug}>
            <Link
              href={`/mockups/${slug}`}
              className="flex min-h-11 items-center gap-3 rounded-court border-2 border-line bg-court px-4 py-2 font-display text-xl font-bold uppercase hover:bg-court-hover"
            >
              <span className="text-ball tabular-nums">{index + 1}</span>
              {label}
            </Link>
          </li>
        ))}
      </ol>
      <Link href="/design" className="underline underline-offset-4">
        Design system
      </Link>
    </AppShell>
  );
}
