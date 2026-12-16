import { redirect } from "next/navigation";

import { CodeStep } from "@/features/identity/code-step.client";

/**
 * The real code step with a fake code in the demo banner. Its buttons
 * just move between mockups: verify goes to `next`, Change number back to
 * `back`, and Send a new code stays here.
 */
export function CodeDemo({
  next,
  back,
  here,
  submitLabel,
}: {
  next: string;
  back: string;
  here: string;
  submitLabel: string;
}) {
  async function move(form: FormData) {
    "use server";
    const intent = form.get("intent");
    redirect(intent === "change" ? back : intent === "resend" ? here : next);
  }

  return (
    <form
      action={move}
      className="flex w-full max-w-md flex-col gap-4 md:gap-6"
    >
      <CodeStep
        last4="0142"
        devCode="482915"
        pending={false}
        submitLabel={submitLabel}
        pendingLabel="Checking…"
      />
    </form>
  );
}
