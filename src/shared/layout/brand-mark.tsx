import { cn } from "@/shared/utils";

// The two-pin TripShare mark (public/brand/tripshare-logo.svg), drawn inline so the ink pin and
// ribbon take the text color and follow light/dark, while the second pin stays coral.
/** Decorative logo mark; the surrounding link carries the accessible name. */
/** Biểu tượng logo. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="14 22 156 138"
      width={39}
      height={35}
      aria-hidden="true"
      focusable="false"
      data-testid="brand-mark"
      className={cn("shrink-0", className)}
    >
      <g className="stroke-foreground" fill="none" strokeLinecap="round">
        <path
          d="M66 139 C76 147 88 142 97 129 C104 118 107 109 116 109.5 C125 110 130 117 138 115.5 C146 114 148 104 140 98"
          strokeWidth={13}
          strokeLinejoin="round"
        />
        <path d="M43 67 L47 77 M28 77 L36 83 M23 92 L32 94" strokeWidth={5.5} />
      </g>
      <path
        className="fill-foreground"
        fillRule="evenodd"
        d="M38 105 A22 22 0 0 1 82 105 C82 115 76 126 70 134 L66 143 L62 143 C50 133 38 120 38 105 Z M60 97 A9 9 0 1 0 60 115 A9 9 0 1 0 60 97 Z"
      />
      <path
        className="fill-crab"
        fillRule="evenodd"
        d="M108.5 66 A18.5 18.5 0 0 1 145.5 66 C145.5 76 143.5 86 140 95 L134 101 C122 90 108.5 80 108.5 66 Z M127 58.5 A7.5 7.5 0 1 0 127 73.5 A7.5 7.5 0 1 0 127 58.5 Z"
      />
      <path
        className="stroke-crab"
        d="M148 32 L143 41 M153 48 L162 42"
        fill="none"
        strokeWidth={5.5}
        strokeLinecap="round"
      />
    </svg>
  );
}
