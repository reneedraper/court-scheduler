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
      <p className="text-pretty">
        We sent a 6-digit code to the number ending in{" "}
        <span className="font-semibold tabular-nums">0142</span>.
      </p>
      <CourtPanel className="lg:max-w-md">
        <CodeField description="It expires in 10 minutes." />
      </CourtPanel>
      <Link
        href="/mockups/confirming"
        className={buttonStyles({
          size: "lg",
          fullWidth: true,
          className: "lg:w-auto lg:self-end",
        })}
      >
        Verify and book
      </Link>
      <div className="flex justify-between gap-4 lg:justify-start">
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
      <MockupNav />
    </AppShell>
  );
}
