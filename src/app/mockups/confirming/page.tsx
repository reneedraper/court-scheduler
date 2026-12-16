import { AppShell, CourtPanel } from "@/components/ui/app-shell";
import { RallyLoader } from "@/components/ui/rally-loader";
import { MockupNav } from "../_components/mockup-nav";

export const metadata = { title: "Confirming · Deuce mockup" };

export default function ConfirmingMockup() {
  return (
    <AppShell>
      <h1 className="sr-only">Confirming your booking</h1>
      <CourtPanel>
        <div className="py-10">
          <RallyLoader sport="tennis" label="Confirming with Northside…" />
        </div>
        <p className="text-center text-sm text-pretty text-line/80">
          The club is taking a moment. Don&rsquo;t book again: we&rsquo;ll tell
          you as soon as we know.
        </p>
      </CourtPanel>
      <MockupNav />
    </AppShell>
  );
}
