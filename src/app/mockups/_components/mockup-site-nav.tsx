import { Button } from "@/components/ui/button.client";
import { HeaderLink } from "@/components/ui/header-link";

/**
 * The app's header nav (`SiteNav`) with a fake person and no session:
 * My bookings (Book a court on My bookings), then "Pat L. · Sign out"
 * or a Sign in link. Links stay inside /mockups.
 */
export function MockupSiteNav({
  signedIn = false,
  page,
}: {
  signedIn?: boolean;
  page?: "my-bookings" | "sign-in";
}) {
  return (
    <nav aria-label="Site" className="flex items-center gap-x-2 sm:gap-x-4">
      {page === "my-bookings" ? (
        <HeaderLink href="/mockups/times">Book a court</HeaderLink>
      ) : (
        <HeaderLink href="/mockups/my-bookings">My bookings</HeaderLink>
      )}
      {page === "sign-in" ? null : signedIn ? (
        <div className="flex items-center gap-x-1">
          {/* No room on phones; screen readers still hear who's signed in. */}
          <span className="sr-only text-sm sm:not-sr-only" translate="no">
            Pat L.
          </span>
          <Button variant="ghost">Sign out</Button>
        </div>
      ) : (
        <HeaderLink href="/mockups/sign-in">Sign in</HeaderLink>
      )}
    </nav>
  );
}
