"use client";

import { usePathname, useSearchParams } from "next/navigation";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button.client";

import { signOutAction } from "./sign-in-actions";

/**
 * Signs this device out and comes back to the current page (the action
 * only accepts our own pages). Must sit inside a Suspense boundary: it
 * reads the URL's query.
 */
export function SignOutButton({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  return (
    <form action={signOutAction}>
      <input
        type="hidden"
        name="returnTo"
        value={search ? `${pathname}?${search}` : pathname}
      />
      <Button type="submit" variant="ghost">
        {children}
      </Button>
    </form>
  );
}
