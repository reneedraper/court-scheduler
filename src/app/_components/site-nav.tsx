import { Suspense } from "react";

import { HeaderLink } from "@/components/ui/header-link";
import { getCurrentPerson } from "@/features/identity/current-person";
import { SignOutButton } from "@/features/identity/sign-out-button.client";

/**
 * The header's right side: My bookings (or Book a court on My bookings),
 * then who's signed in with Sign out, or a Sign in link. The account part
 * reads the session, so it streams in its own Suspense boundary and the
 * rest of the page doesn't wait for it.
 */
export function SiteNav({ page }: { page?: "my-bookings" | "sign-in" }) {
  return (
    <nav aria-label="Site" className="flex items-center gap-x-2 sm:gap-x-4">
      {page === "my-bookings" ? (
        <HeaderLink href="/times">Book a court</HeaderLink>
      ) : (
        <HeaderLink href="/my-bookings">My bookings</HeaderLink>
      )}
      {page === "sign-in" ? null : (
        // Holds a Sign in's width, so My bookings doesn't jump left when
        // the account part arrives (the nav is right-aligned).
        <Suspense
          fallback={
            <span
              aria-hidden="true"
              className="invisible text-sm font-semibold"
            >
              Sign in
            </span>
          }
        >
          <Account />
        </Suspense>
      )}
    </nav>
  );
}

async function Account() {
  const person = await getCurrentPerson();
  if (!person) return <HeaderLink href="/sign-in">Sign in</HeaderLink>;
  return (
    <div className="flex items-center gap-x-1">
      {/* No room on phones; screen readers still hear who's signed in. */}
      <span
        className="sr-only text-sm sm:not-sr-only sm:max-w-40 sm:truncate"
        translate="no"
      >
        {person.firstName} {person.lastName.charAt(0)}.
      </span>
      <SignOutButton>Sign out</SignOutButton>
    </div>
  );
}
