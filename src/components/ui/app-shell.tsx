import type { ReactNode } from "react";
import { NetDivider } from "./net";
import { Wordmark } from "./wordmark";

const WIDTH = {
  /** One phone-width column, every screen size. */
  narrow: "max-w-md",
  /** A wider single column on big screens. */
  wide: "max-w-md md:max-w-4xl",
  /** Room for side-by-side panes on big screens. */
  full: "max-w-md md:max-w-6xl",
} as const;

type AppShellProps = {
  children: ReactNode;
  width?: keyof typeof WIDTH;
  /** Optional right side of the header, e.g. a My bookings link. */
  headerAction?: ReactNode;
};

/**
 * Mobile-first centered column on the green surround. Booking screens use
 * the default "wide" column: the phone layout with more room on desktop.
 */
export function AppShell({
  children,
  headerAction,
  width = "wide",
}: AppShellProps) {
  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="sr-only rounded-court bg-ball px-4 py-2 font-semibold text-ink focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50"
      >
        Skip to content
      </a>
      <header
        className={`mx-auto flex w-full flex-col gap-3 px-4 pt-4 md:px-8 ${WIDTH[width]}`}
      >
        <div className="flex items-center justify-between">
          <Wordmark />
          {headerAction}
        </div>
        {/* The net from the home page's court, as the header's border. */}
        <NetDivider />
      </header>
      <main
        id="main"
        className={`mx-auto flex w-full flex-1 flex-col gap-4 px-4 py-5 md:gap-6 md:px-8 md:py-6 ${WIDTH[width]}`}
      >
        {children}
      </main>
    </div>
  );
}

/** The blue court panel with white lines that holds a screen's content. */
export function CourtPanel({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`flex flex-col gap-6 rounded-court border-2 border-line bg-court p-5 ${className}`}
    >
      {children}
    </section>
  );
}

export const screenTitleStyles =
  "font-display text-4xl leading-none font-black text-balance uppercase md:text-5xl";

export function ScreenTitle({ children }: { children: ReactNode }) {
  return <h1 className={screenTitleStyles}>{children}</h1>;
}
