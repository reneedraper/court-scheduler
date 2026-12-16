"use client";

import { useEffect } from "react";

import { AppShell, ScreenTitle } from "@/components/ui/app-shell";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button.client";

/**
 * A club that fails is already left out of the list, so this only shows
 * when the list itself can't load, e.g. the clubs table is unreachable.
 */
export default function TimesError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <AppShell>
      <ScreenTitle>Book a court</ScreenTitle>
      <Banner tone="out" title="Times aren’t loading">
        Something went wrong on our side, not yours.
      </Banner>
      <Button variant="line" onPress={retry} className="self-start">
        Try again
      </Button>
    </AppShell>
  );
}
