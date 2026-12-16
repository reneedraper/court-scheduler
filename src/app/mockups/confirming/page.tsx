import { AppShell } from "@/components/ui/app-shell";
import { MockupNav } from "../_components/mockup-nav";
import { MockupSiteNav } from "../_components/mockup-site-nav";
import { ConfirmingDemo } from "../_components/outcome-demos.client";

export const metadata = { title: "Confirming · Deuce mockup" };

export default function ConfirmingMockup() {
  return (
    <AppShell headerAction={<MockupSiteNav signedIn />}>
      <ConfirmingDemo clubName="Northside" sport="tennis" />
      <MockupNav />
    </AppShell>
  );
}
