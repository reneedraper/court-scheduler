"use client";

import { useEffect, useRef, type ReactNode } from "react";

import { screenTitleStyles } from "./app-shell";

/**
 * A screen title that takes focus when it appears, for screens that
 * replace the one the person was on without a page load (booked, not
 * booked, confirming). Screen readers then read the new heading, and Tab
 * starts from it instead of from a button that is gone.
 */
export function ResultTitle({
  children,
  className = screenTitleStyles,
}: {
  children: ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return (
    // Focused by script only, so no focus ring: it isn't a control.
    <h1 ref={ref} tabIndex={-1} className={`${className} outline-none`}>
      {children}
    </h1>
  );
}
