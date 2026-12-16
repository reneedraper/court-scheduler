/** Pages sign-out may return to, with their query. */
const SIGN_OUT_PAGES = new Set(["/", "/times", "/book", "/my-bookings"]);

const BASE = "http://deuce.invalid";

/**
 * Where sign-out goes: `returnTo` when it's a same-site path to one of
 * our pages (keeping its query), else /sign-in. Anything else, such as
 * "//evil.example" or "https://evil.example/times", could send people to
 * another site.
 */
export function signedOutPage(returnTo: string): string {
  if (!returnTo.startsWith("/") || returnTo.startsWith("//")) {
    return "/sign-in";
  }
  let url: URL;
  try {
    url = new URL(returnTo, BASE);
  } catch {
    return "/sign-in";
  }
  return url.origin === BASE && SIGN_OUT_PAGES.has(url.pathname)
    ? `${url.pathname}${url.search}`
    : "/sign-in";
}
