import { redirect } from "next/navigation";
import { AppShell, CourtPanel, ScreenTitle } from "@/components/ui/app-shell";
import { buttonStyles } from "@/components/ui/button-styles";
import { PhoneField } from "@/components/ui/phone-field.client";
import { TextField } from "@/components/ui/text-field.client";
import { MockupNav } from "../_components/mockup-nav";
import { MockupSiteNav } from "../_components/mockup-site-nav";
import { CHOSEN } from "../_data";

export const metadata = { title: "Your details · Deuce mockup" };

/**
 * The mockup has nothing to save, so submitting just moves on. A real
 * <form> matters anyway: browsers only offer autofill for fields inside one.
 */
async function continueToCode() {
  "use server";
  redirect("/mockups/code");
}

export default function BookMockup() {
  return (
    <AppShell headerAction={<MockupSiteNav />}>
      <ScreenTitle>Who&rsquo;s playing?</ScreenTitle>
      <p className="font-semibold">
        Tennis · {CHOSEN.dateLabel} · {CHOSEN.timeLabel}
      </p>
      <form
        action={continueToCode}
        autoComplete="on"
        className="flex w-full max-w-md flex-col gap-4 md:gap-6"
      >
        <CourtPanel>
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
        </CourtPanel>
        <button
          type="submit"
          className={buttonStyles({
            size: "lg",
            fullWidth: true,
            className: "md:w-auto md:self-end",
          })}
        >
          Text me a code
        </button>
      </form>
      <MockupNav />
    </AppShell>
  );
}
