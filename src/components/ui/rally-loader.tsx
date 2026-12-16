import type { Sport } from "./sport";

type RallyLoaderProps = {
  sport?: Sport;
  /** What we are waiting for, read by screen readers and shown below. */
  label: string;
};

/**
 * A ball rallied between two racquets (tennis) or paddles (pickleball).
 * Each moving part is its own div, so browsers can animate it on the GPU
 * (CSS animations on SVG elements often can't be). The keyframes in
 * globals.css assume this 224 × 126 px stage.
 * With reduced motion the ball rests at the net and the whole scene pulses.
 */
export function RallyLoader({ sport = "tennis", label }: RallyLoaderProps) {
  return (
    <div role="status" className="flex flex-col items-center gap-4">
      <div
        aria-hidden="true"
        className="relative h-31.5 w-56 motion-reduce:animate-calm-pulse"
      >
        <svg viewBox="0 0 160 90" className="absolute inset-0 size-full">
          {/* The net and the baseline */}
          <line
            x1="80"
            y1="58"
            x2="80"
            y2="88"
            className="stroke-line"
            strokeWidth="2"
            strokeDasharray="3 3"
          />
          <line
            x1="10"
            y1="88"
            x2="150"
            y2="88"
            className="stroke-line"
            strokeWidth="2"
          />
        </svg>

        <div className="absolute top-9 left-4 h-16 w-9 origin-bottom animate-rally-left motion-reduce:animate-none">
          <Racquet sport={sport} />
        </div>
        <div className="absolute top-9 right-4 h-16 w-9 origin-bottom animate-rally-right motion-reduce:animate-none">
          <Racquet sport={sport} />
        </div>

        <div className="absolute top-13.5 left-1/2 size-4 -translate-x-1/2 animate-rally-ball motion-reduce:animate-none">
          <Ball sport={sport} />
        </div>
      </div>
      <p className="font-display text-2xl font-extrabold tracking-wide text-balance uppercase">
        {label}
      </p>
    </div>
  );
}

function Racquet({ sport }: { sport: Sport }) {
  return (
    <svg viewBox="0 0 26 46" className="size-full">
      {sport === "pickleball" ? (
        <>
          <rect
            x="2"
            y="2"
            width="22"
            height="26"
            rx="8"
            className="fill-court-deep stroke-line"
            strokeWidth="2.5"
          />
          <rect
            x="10"
            y="27"
            width="6"
            height="18"
            rx="2"
            className="fill-line"
          />
        </>
      ) : (
        <>
          <ellipse
            cx="13"
            cy="15"
            rx="11"
            ry="13"
            className="fill-none stroke-line"
            strokeWidth="2.5"
          />
          <path
            d="M7 22 L19 8 M5 15 L21 15 M13 2 L13 28"
            className="stroke-line/50"
            strokeWidth="1"
          />
          <rect
            x="10.5"
            y="27"
            width="5"
            height="18"
            rx="2"
            className="fill-line"
          />
        </>
      )}
    </svg>
  );
}

function Ball({ sport }: { sport: Sport }) {
  return (
    <svg viewBox="0 0 12 12" className="size-full">
      <circle cx="6" cy="6" r="6" className="fill-ball" />
      {sport === "pickleball" ? (
        <g className="fill-ink/60">
          <circle cx="4" cy="4" r="1" />
          <circle cx="8.5" cy="5" r="1" />
          <circle cx="5" cy="8.5" r="1" />
        </g>
      ) : (
        <path
          d="M1 3 Q6 6 1 9 M11 3 Q6 6 11 9"
          className="fill-none stroke-line"
          strokeWidth="1"
        />
      )}
    </svg>
  );
}
