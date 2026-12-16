import type { Metadata, Viewport } from "next";
import { Big_Shoulders, Figtree } from "next/font/google";

import { VercelInsights } from "./_components/vercel-insights.client";
import "./globals.css";

const bigShoulders = Big_Shoulders({
  variable: "--font-big-shoulders",
  subsets: ["latin"],
  axes: ["opsz"],
  // next/font has no metrics for Big Shoulders, so pick condensed fallbacks by hand.
  adjustFontFallback: false,
  fallback: ["Impact", "Arial Narrow", "sans-serif"],
});

const figtree = Figtree({
  variable: "--font-figtree",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Deuce: book a court",
  description: "Book a tennis or pickleball court at Northside or Riverside.",
};

export const viewport: Viewport = {
  themeColor: "#3b7548",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${bigShoulders.variable} ${figtree.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        {children}
        <VercelInsights />
      </body>
    </html>
  );
}
