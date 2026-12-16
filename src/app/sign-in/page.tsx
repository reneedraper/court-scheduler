import type { Metadata } from "next";
import { Suspense } from "react";

import { SiteNav } from "@/app/_components/site-nav";
import { AppShell, CourtPanel, ScreenTitle } from "@/components/ui/app-shell";
import { Button } from "@/components/ui/button.client";
import { getCurrentPerson } from "@/features/identity/current-person";
import { signOutAction } from "@/features/identity/sign-in-actions";

import { SignInForm } from "./sign-in-form.client";

export const metadata: Metadata = { title: "Sign in · Deuce" };

export default function SignInPage() {
  return (
    <AppShell headerAction={<SiteNav page="sign-in" />}>
      <ScreenTitle>Sign in</ScreenTitle>
      <Suspense fallback={<p>Checking whether you’re signed in…</p>}>
        <SignInOrSignedIn />
      </Suspense>
    </AppShell>
  );
}

async function SignInOrSignedIn() {
  const person = await getCurrentPerson();
  if (!person) {
    return (
      <>
        <p className="text-pretty">
          Signing in is optional: you can also book with just a code. Sessions
          end after an hour.
        </p>
        <SignInForm />
      </>
    );
  }
  return (
    <CourtPanel>
      <p className="text-lg text-pretty">
        You’re signed in as{" "}
        <span className="font-semibold">
          {person.firstName} {person.lastName}
        </span>
        . This ends an hour after you signed in.
      </p>
      <form action={signOutAction}>
        <Button type="submit" variant="line">
          Sign out
        </Button>
      </form>
    </CourtPanel>
  );
}
