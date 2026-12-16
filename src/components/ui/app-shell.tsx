import type { ReactNode } from "react";
import { Wordmark } from "./wordmark";

type AppShellProps = {
  children: ReactNode;
  /** Optional right side of the header, e.g. a My bookings link. */
  headerAction?: ReactNode;
};

/** Mobile-first centered column on the green surround. */
export function AppShell({ children, headerAction }: AppShellProps) {
  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="sr-only rounded-court bg-ball px-4 py-2 font-semibold text-ink focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50"
      >
        Skip to content
      </a>
      <header className="mx-auto flex w-full max-w-md items-center justify-between px-4 pt-4">
        <Wordmark />
        {headerAction}
      </header>
      <main
        id="main"
        className="mx-auto flex w-full max-w-md flex-1 flex-col gap-6 px-4 py-6"
      >
        {children}
      </main>
    </div>
  );
}

/** The blue court panel with white lines that holds a screen's content. */
export function CourtPanel({ children }: { children: ReactNode }) {
  return (
    <section className="flex flex-col gap-6 rounded-court border-2 border-line bg-court p-5">
      {children}
    </section>
  );
}

export function ScreenTitle({ children }: { children: ReactNode }) {
  return (
    <h1 className="font-display text-5xl leading-none font-black text-balance uppercase">
      {children}
    </h1>
  );
}
