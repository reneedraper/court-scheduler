import type { ReactNode } from "react";
import { tv, type VariantProps } from "tailwind-variants";

const bannerStyles = tv({
  base: "flex flex-col gap-1 rounded-court border-2 p-4 text-pretty",
  variants: {
    tone: {
      // Something went wrong or the time is gone: the ball landed out.
      out: "border-out bg-out text-line",
      // Neutral information, like a club that isn't responding.
      info: "border-line bg-court-deep text-line",
    },
  },
  defaultVariants: { tone: "info" },
});

type BannerProps = VariantProps<typeof bannerStyles> & {
  title: string;
  children?: ReactNode;
  className?: string;
};

export function Banner({ tone, title, children, className }: BannerProps) {
  return (
    <div
      role={tone === "out" ? "alert" : "status"}
      className={bannerStyles({ tone, className })}
    >
      <p className="font-display text-xl font-extrabold tracking-wide uppercase">
        {title}
      </p>
      {children ? <div className="text-sm">{children}</div> : null}
    </div>
  );
}
