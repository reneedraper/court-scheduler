import Link from "next/link";
import { AppShell, CourtPanel, ScreenTitle } from "@/components/ui/app-shell";
import { buttonStyles } from "@/components/ui/button-styles";
import { CodeField } from "@/components/ui/code-field.client";
import { MockupNav } from "../_components/mockup-nav";

export const metadata = { title: "Enter code · Deuce mockup" };

export default function CodeMockup() {
  return (
    <AppShell>
      <ScreenTitle>Check your texts</ScreenTitle>
      {/* The same column as the details form, so everything lines up. */}
      <div className="flex w-full max-w-md flex-col gap-4 md:gap-6">
        <p className="text-pretty">
          We sent a 6-digit code to the number ending in{" "}
          <span className="font-semibold tabular-nums">0142</span>.
        </p>
        <CourtPanel>
          <CodeField description="It expires in 5 minutes." />
        </CourtPanel>
        <Link
          href="/mockups/confirming"
          className={buttonStyles({
            size: "lg",
            fullWidth: true,
            className: "md:w-auto md:self-end",
          })}
        >
          Verify and book
        </Link>
        <div className="flex justify-between gap-4 md:justify-start">
          <Link
            href="/mockups/book"
            className={buttonStyles({ variant: "ghost" })}
          >
            Change number
          </Link>
          <Link
            href="/mockups/code"
            className={buttonStyles({ variant: "ghost" })}
          >
            Send a new code
          </Link>
        </div>
      </div>
      <MockupNav />
    </AppShell>
  );
}
