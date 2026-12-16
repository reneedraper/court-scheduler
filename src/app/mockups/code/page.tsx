import { AppShell, ScreenTitle } from "@/components/ui/app-shell";
import { CodeDemo } from "../_components/code-demo";
import { MockupNav } from "../_components/mockup-nav";
import { MockupSiteNav } from "../_components/mockup-site-nav";
import { CHOSEN } from "../_data";

export const metadata = { title: "Enter code · Deuce mockup" };

export default function CodeMockup() {
  return (
    <AppShell headerAction={<MockupSiteNav />}>
      <ScreenTitle>Check your texts</ScreenTitle>
      <p className="font-semibold">
        Tennis · {CHOSEN.dateLabel} · {CHOSEN.timeLabel}
      </p>
      <CodeDemo
        next="/mockups/confirming"
        back="/mockups/book"
        here="/mockups/code"
        submitLabel="Verify and book"
      />
      <MockupNav />
    </AppShell>
  );
}
