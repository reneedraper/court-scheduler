import { AppShell } from "@/components/ui/app-shell";
import { MockupNav } from "../_components/mockup-nav";
import { MockupSiteNav } from "../_components/mockup-site-nav";
import { PendingDemo } from "../_components/outcome-demos.client";

export const metadata = { title: "Still confirming · Deuce mockup" };

export default function StillConfirmingMockup() {
  return (
    <AppShell headerAction={<MockupSiteNav signedIn />}>
      <PendingDemo clubName="Northside" />
      <MockupNav />
    </AppShell>
  );
}
