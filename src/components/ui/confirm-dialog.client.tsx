"use client";

import {
  useLayoutEffect,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import {
  Dialog,
  DialogTrigger,
  Heading,
  Modal,
  ModalOverlay,
} from "react-aria-components";
import { Button } from "./button.client";
import type { ButtonStyleProps } from "./button-styles";

type ConfirmDialogProps = {
  triggerLabel: string;
  triggerVariant?: ButtonStyleProps["variant"];
  title: string;
  children: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  /**
   * Runs when the person confirms. The dialog stays open while it is
   * pending. Report failures in the result rather than throwing: a throw
   * goes to the nearest error boundary.
   */
  onConfirm: () => Promise<void> | void;
};

/**
 * A destructive confirm, for example cancelling a booking. Built on React
 * Aria's Modal, which traps focus, closes on Escape and restores focus to
 * the trigger.
 */
export function ConfirmDialog({
  triggerLabel,
  triggerVariant = "line",
  title,
  children,
  confirmLabel,
  cancelLabel = "Keep it",
  onConfirm,
}: ConfirmDialogProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  // Cache Components keeps hidden routes mounted (Activity). Close the
  // dialog when the route is hidden so it isn't open when the person returns.
  useLayoutEffect(() => () => setIsOpen(false), []);

  function confirm() {
    startTransition(async () => {
      await onConfirm();
      startTransition(() => setIsOpen(false));
    });
  }

  return (
    <DialogTrigger isOpen={isOpen} onOpenChange={setIsOpen}>
      <Button variant={triggerVariant}>{triggerLabel}</Button>
      <ModalOverlay
        isDismissable={!isPending}
        className="fixed inset-0 z-50 flex items-end justify-center overscroll-contain bg-ink/70 p-4 transition-opacity duration-200 motion-reduce:transition-none sm:items-center entering:opacity-0 exiting:opacity-0"
      >
        <Modal className="w-full max-w-sm transition-[opacity,scale] duration-200 motion-reduce:transition-none entering:scale-95 entering:opacity-0 exiting:scale-95 exiting:opacity-0">
          <Dialog
            role="alertdialog"
            className="flex flex-col gap-4 rounded-court border-2 border-line bg-court p-6 text-line outline-hidden"
          >
            <Heading
              slot="title"
              className="font-display text-3xl font-extrabold text-balance uppercase"
            >
              {title}
            </Heading>
            <div className="text-pretty">{children}</div>
            <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <Button variant="line" slot="close" isDisabled={isPending}>
                {cancelLabel}
              </Button>
              <Button variant="out" isPending={isPending} onPress={confirm}>
                {isPending ? "Cancelling…" : confirmLabel}
              </Button>
            </div>
          </Dialog>
        </Modal>
      </ModalOverlay>
    </DialogTrigger>
  );
}
