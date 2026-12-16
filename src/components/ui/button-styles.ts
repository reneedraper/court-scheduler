import { tv, type VariantProps } from "tailwind-variants";

/**
 * Shared so links that look like buttons (next/link) match the Button
 * component. The React Aria Tailwind plugin makes hover:, focus-visible: and
 * disabled: match both React Aria data attributes and plain elements;
 * pressed: and pending: only apply to the React Aria Button.
 */
export const buttonStyles = tv({
  base: [
    "inline-flex min-h-11 cursor-default items-center justify-center gap-2 px-6 py-2",
    "font-display text-lg font-bold tracking-wide uppercase",
    "transition-colors duration-150 select-none",
    "disabled:cursor-not-allowed disabled:opacity-50",
    "pending:cursor-wait",
  ],
  variants: {
    variant: {
      // Primary action: a tennis ball, so it is a pill.
      ball: "rounded-full bg-ball text-ink hover:bg-ball-hover pressed:bg-ball-hover",
      // Secondary action: an outlined court line.
      line: "rounded-court border-2 border-line text-line hover:bg-line/10 pressed:bg-line/20",
      // Destructive action: the ball landed out.
      out: "rounded-court bg-out text-line hover:bg-out-hover pressed:bg-out-hover",
      // Low emphasis, inline next to text.
      ghost:
        "min-h-11 rounded-court px-3 text-line underline-offset-4 hover:underline pressed:underline",
    },
    size: {
      md: "",
      lg: "min-h-13 px-8 text-xl",
    },
    fullWidth: {
      true: "w-full",
    },
  },
  defaultVariants: {
    variant: "ball",
    size: "md",
  },
});

export type ButtonStyleProps = VariantProps<typeof buttonStyles>;
