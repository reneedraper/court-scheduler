import { tv } from "tailwind-variants";

export const fieldStyles = tv({
  slots: {
    root: "flex flex-col gap-1.5",
    label: "font-display text-sm font-bold tracking-widest text-line uppercase",
    input: [
      "min-h-11 w-full rounded-court border-2 border-line bg-line px-3 py-2 text-base text-ink",
      "placeholder:text-ink/50",
      "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ball",
      "invalid:border-out",
      "disabled:opacity-50",
    ],
    description: "text-sm text-line/80",
    error: "rounded-court bg-out px-2 py-1 text-sm font-semibold text-line",
  },
});
