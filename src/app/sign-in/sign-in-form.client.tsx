"use client";

import { useActionState } from "react";

import { CourtPanel } from "@/components/ui/app-shell";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button.client";
import { CodeField } from "@/components/ui/code-field.client";
import { PhoneField } from "@/components/ui/phone-field.client";
import { TextField } from "@/components/ui/text-field.client";
import {
  signInAction,
  type SignInState,
} from "@/features/identity/sign-in-actions";

const START: SignInState = { step: "details" };

export function SignInForm() {
  const [state, formAction, pending] = useActionState(signInAction, START);

  if (state.step === "details") {
    return (
      <form action={formAction} className="flex flex-col gap-6">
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
    <form action={formAction} className="flex flex-col gap-6">
      <input type="hidden" name="firstName" value={state.values.firstName} />
      <input type="hidden" name="lastName" value={state.values.lastName} />
      <input type="hidden" name="phone" value={state.values.phone} />
      <p className="text-pretty">
        We sent a 6-digit code to the number ending in{" "}
        <span className="font-semibold tabular-nums">
          {state.phone.slice(-4)}
        </span>
        .
      </p>
      {state.devCode ? (
        <Banner title="Demo mode: no texts">
          Your code is{" "}
          <span className="font-display text-lg font-extrabold tracking-widest tabular-nums">
            {state.devCode}
          </span>
          . Only this browser sees it.
        </Banner>
      ) : null}
      <CourtPanel className="md:max-w-md">
        <CodeField
          // The step's only input: the button that moved us here is gone.
          autoFocus
          description="It expires in 5 minutes."
          isInvalid={state.error ? true : undefined}
          errorMessage={state.error}
        />
      </CourtPanel>
      <Button
        type="submit"
        name="intent"
        value="verify"
        size="lg"
        fullWidth
        isPending={pending}
        className="md:w-auto md:self-end"
      >
        {pending ? "Checking…" : "Sign in"}
      </Button>
      <div className="flex justify-between gap-4 md:justify-start">
        <Button
          type="submit"
          name="intent"
          value="change"
          variant="ghost"
          formNoValidate
          isDisabled={pending}
        >
          Change number
        </Button>
        <Button
          type="submit"
          name="intent"
          value="resend"
          variant="ghost"
          formNoValidate
          isDisabled={pending}
        >
          Send a new code
        </Button>
      </div>
    </form>
  );
}
