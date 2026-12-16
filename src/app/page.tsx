import Link from "next/link";
import { AppShell, ScreenTitle } from "@/components/ui/app-shell";
import { buttonStyles } from "@/components/ui/button-styles";

export default function Home() {
  return (
    <AppShell>
      <ScreenTitle>Book a court at Northside or Riverside</ScreenTitle>
      <p className="text-pretty text-line/80">
        The booking flow isn&rsquo;t wired up yet. For now, look around the
        design.
      </p>
      <div className="flex flex-col gap-3">
        <Link
          href="/mockups"
          className={buttonStyles({ size: "lg", fullWidth: true })}
        >
          See the mockups
        </Link>
        <Link
          href="/design"
          className={buttonStyles({ variant: "line", fullWidth: true })}
        >
          Design system
        </Link>
      </div>
    </AppShell>
  );
}
