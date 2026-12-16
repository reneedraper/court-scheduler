import { redirect } from "next/navigation";
import { Suspense } from "react";

import { AppShell, CourtPanel, ScreenTitle } from "@/components/ui/app-shell";
import { buttonStyles } from "@/components/ui/button-styles";
import { PhoneField } from "@/components/ui/phone-field.client";
import { TextField } from "@/components/ui/text-field.client";
import { CodeDemo } from "../_components/code-demo";
import { MockupNav } from "../_components/mockup-nav";
import { MockupSiteNav } from "../_components/mockup-site-nav";

export const metadata = { title: "Sign in · Deuce mockup" };

/** Nothing to save: sending a code just shows the code step. */
async function sendCode() {
  "use server";
  redirect("/mockups/sign-in?step=code");
}

/** The sign-in page: name and phone, then the code (`?step=code`). */
export default function SignInMockup({
  searchParams,
}: PageProps<"/mockups/sign-in">) {
  return (
    <AppShell headerAction={<MockupSiteNav page="sign-in" />}>
      <ScreenTitle>Sign in</ScreenTitle>
      <Suspense>
        <SignInStep searchParams={searchParams} />
      </Suspense>
      <MockupNav />
    </AppShell>
  );
}

async function SignInStep({
  searchParams,
}: Pick<PageProps<"/mockups/sign-in">, "searchParams">) {
  const { step } = await searchParams;
  return step === "code" ? (
    <CodeDemo
      next="/mockups/times"
      back="/mockups/sign-in"
      here="/mockups/sign-in?step=code"
      submitLabel="Sign in"
    />
  ) : (
    <>
      <p className="text-pretty">
        Signing in is optional: you can also book with just a code. Sessions end
        after an hour.
      </p>
      <form action={sendCode} className="flex w-full max-w-md flex-col gap-6">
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
          <PhoneField
            label="Mobile phone"
            name="phone"
            autoComplete="tel"
            isRequired
            placeholder="(555) 555-0142…"
            description="We text a code to check it’s you. US numbers only."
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
    </>
  );
}
