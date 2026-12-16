"use client";

import { CourtPanel } from "@/components/ui/app-shell";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button.client";
import { CodeField } from "@/components/ui/code-field.client";

type CodeStepProps = {
  /** The last four digits of the number the code went to. */
  last4: string;
  /** The dev panel's code, when codes aren't texted. */
  devCode: string | null;
  error?: string;
  pending: boolean;
  /** The verify button: "Sign in", "Verify and book". */
  submitLabel: string;
  /** While it checks: "Checking…". */
  pendingLabel: string;
};

/**
 * The "enter the code" step shared by sign-in and booking. Goes inside the
 * caller's <form>, next to the hidden inputs that carry the earlier step.
 * The form sets the width (max-w-md, like the details step), so the
 * banner, the code and the buttons all line up.
 * Its buttons submit `intent`: "verify", "change" or "resend".
 */
export function CodeStep({
  last4,
  devCode,
  error,
  pending,
  submitLabel,
  pendingLabel,
}: CodeStepProps) {
  return (
    <>
      <p className="text-pretty">
        We sent a 6-digit code to the number ending in{" "}
        <span className="font-semibold tabular-nums">{last4}</span>.
      </p>
      {devCode ? (
        <Banner title="Demo mode: no texts">
          Your code is{" "}
          <span className="font-display text-lg font-extrabold tracking-widest tabular-nums">
            {devCode}
          </span>
          . Only this browser sees it.
        </Banner>
      ) : null}
      <CourtPanel>
        <CodeField
          // The step's only input: the button that moved us here is gone.
          autoFocus
          description="It expires in 5 minutes."
          isInvalid={error ? true : undefined}
          errorMessage={error}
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
        {pending ? pendingLabel : submitLabel}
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
    </>
  );
}
