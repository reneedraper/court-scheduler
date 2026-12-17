"use client";

import { useActionState } from "react";

import { CourtPanel } from "@/components/ui/app-shell";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button.client";
import { PhoneField } from "@/components/ui/phone-field.client";
import { TextField } from "@/components/ui/text-field.client";
import { CodeStep } from "@/features/identity/code-step.client";
import {
  signInAction,
  type SignInState,
} from "@/features/identity/sign-in-actions";

const START: SignInState = { step: "details" };

/**
 * `returnTo` is where a successful sign-in goes (only pages the action
 * allows); by default the sign-in page, which says who's signed in.
 */
export function SignInForm({ returnTo }: { returnTo?: string } = {}) {
  const [state, formAction, pending] = useActionState(signInAction, START);

  if (state.step === "details") {
    return (
      <form action={formAction} className="flex w-full max-w-md flex-col gap-6">
        {returnTo ? (
          <input type="hidden" name="returnTo" value={returnTo} />
        ) : null}
        {state.error ? <Banner tone="out" title={state.error} /> : null}
        <CourtPanel>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label="First name"
              name="firstName"
              autoComplete="given-name"
              defaultValue={state.values?.firstName}
              isRequired
            />
            <TextField
              label="Last name"
              name="lastName"
              autoComplete="family-name"
              defaultValue={state.values?.lastName}
              isRequired
            />
          </div>
          <PhoneField
            label="Mobile phone"
            name="phone"
            autoComplete="tel"
            defaultValue={state.values?.phone}
            isRequired
            placeholder="(555) 555-0142…"
            description="We text a code to check it’s you. US numbers only."
          />
          <TextField
            label="Member number (optional)"
            name="memberId"
            autoComplete="off"
            spellCheck="false"
            defaultValue={state.values?.memberId}
            description="From Northside or Riverside, if you have one."
          />
        </CourtPanel>
        <Button
          type="submit"
          name="intent"
          value="send"
          size="lg"
          fullWidth
          isPending={pending}
          className="md:w-auto md:self-end"
        >
          {pending ? "Sending…" : "Text me a code"}
        </Button>
      </form>
    );
  }

  return (
    <form action={formAction} className="flex w-full max-w-md flex-col gap-6">
      {returnTo ? (
        <input type="hidden" name="returnTo" value={returnTo} />
      ) : null}
      <input type="hidden" name="firstName" value={state.values.firstName} />
      <input type="hidden" name="lastName" value={state.values.lastName} />
      <input type="hidden" name="phone" value={state.values.phone} />
      <input type="hidden" name="memberId" value={state.values.memberId} />
      <CodeStep
        last4={state.phone.slice(-4)}
        devCode={state.devCode}
        error={state.error}
        pending={pending}
        submitLabel="Sign in"
        pendingLabel="Checking…"
      />
    </form>
  );
}
