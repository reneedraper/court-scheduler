"use client";

import dynamic from "next/dynamic";

// Analytics and Speed Insights never block a visitor, so keep them out of the
// first bundle and load them after hydration. `ssr: false` only works in a
// Client Component, which is why this lives here and not in the root layout.
const Analytics = dynamic(
  () => import("@vercel/analytics/next").then((m) => m.Analytics),
  { ssr: false },
);
const SpeedInsights = dynamic(
  () => import("@vercel/speed-insights/next").then((m) => m.SpeedInsights),
  { ssr: false },
);

export function VercelInsights() {
  return (
    <>
      <Analytics />
      <SpeedInsights />
    </>
  );
}
