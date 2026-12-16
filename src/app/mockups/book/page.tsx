import Link from "next/link";
import { AppShell, CourtPanel, ScreenTitle } from "@/components/ui/app-shell";
import { buttonStyles } from "@/components/ui/button-styles";
import { PhoneField } from "@/components/ui/phone-field.client";
import { TextField } from "@/components/ui/text-field.client";
import { MockupNav } from "../_components/mockup-nav";
import { CHOSEN } from "../_data";

export const metadata = { title: "Your details · Deuce mockup" };

export default function BookMockup() {
  return (
    <AppShell>
      <ScreenTitle>Who&rsquo;s playing?</ScreenTitle>
      <p className="font-semibold">
        Tennis · {CHOSEN.dateLabel} · {CHOSEN.timeLabel}
      </p>
      <CourtPanel>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="First name"
            name="firstName"
            autoComplete="given-name"
            isRequired
          />
          <TextField
            label="Last name"
            name="lastName"
            autoComplete="family-name"
            isRequired
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <PhoneField
            label="Mobile phone"
            name="phone"
            autoComplete="tel"
            isRequired
            placeholder="(555) 555-0142…"
            description="We text a code to check it’s you. US numbers only."
          />
          <TextField
            label="Member number (optional)"
            name="memberId"
            autoComplete="off"
            spellCheck="false"
            description="From Northside or Riverside, if you have one."
          />
        </div>
      </CourtPanel>
      <Link
        href="/mockups/code"
        className={buttonStyles({
          size: "lg",
          fullWidth: true,
          className: "lg:w-auto lg:self-end",
        })}
      >
        Text me a code
      </Link>
      <MockupNav />
    </AppShell>
  );
}
