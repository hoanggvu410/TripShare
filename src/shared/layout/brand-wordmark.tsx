import { cn } from "@/shared/utils";

// Glyph outlines of the TripShare wordmark (public/brand/tripshare-wordmark.svg), drawn inline so
// "Trip" and "Share" take their colors from theme tokens and follow light/dark.
const TRIP_GLYPHS = [
  {
    d: "M45 1226H497V0H805V1226H1256V1490H45Z",
    transform: "translate(0.0000 81) scale(0.037109 -0.037109)",
  },
  {
    d: "M104 0H399V572C399 731 488 815 609 815C659 815 714 811 736 810V1061C712 1062 683 1063 649 1063C510 1063 430 1003 391 876H388V1056H104Z",
    transform: "translate(48.2793 81) scale(0.037109 -0.037109)",
  },
  {
    d: "M104 0H399V1056H104ZM251 1189C348 1189 419 1256 419 1346C419 1436 348 1503 251 1503C154 1503 83 1436 83 1346C83 1256 154 1189 251 1189Z",
    transform: "translate(76.6309 81) scale(0.037109 -0.037109)",
  },
  {
    d: "M104 -418H399V158H402C463 39 570 -22 709 -22C985 -22 1166 198 1166 529C1166 853 981 1078 711 1078C574 1078 463 1023 398 913H395V1056H104ZM633 218C484 218 385 340 385 529C385 717 484 840 633 840C776 840 869 727 869 529C869 331 776 218 633 218Z",
    transform: "translate(95.2969 81) scale(0.037109 -0.037109)",
  },
];

const SHARE_GLYPHS = [
  {
    d: "M675 -24C1042 -24 1266 153 1266 440C1266 664 1125 795 807 862L664 893C481 933 407 984 407 1076C407 1185 514 1261 666 1261C826 1261 931 1174 942 1033H1230C1221 1333 1008 1514 665 1514C326 1514 99 1332 99 1061C99 848 242 711 537 647L694 613C883 572 961 516 961 420C961 304 848 229 677 229C486 229 371 325 367 489H70C70 165 293 -24 675 -24Z",
    transform: "translate(140.7188 81) scale(0.037109 -0.037109)",
  },
  {
    d: "M399 587C399 751 484 824 606 824C729 824 800 749 800 607V0H1094V661C1094 928 949 1078 724 1078C575 1078 470 1013 399 897V1490H104V0H399Z",
    transform: "translate(190.2969 81) scale(0.037109 -0.037109)",
  },
  {
    d: "M427 -18C589 -18 680 46 736 149H740V0H1028V716C1028 942 862 1078 573 1078C283 1078 111 940 98 722H375C382 803 454 859 564 859C672 859 737 805 737 727V720C737 652 669 643 476 624C256 604 64 536 64 298C64 87 216 -18 427 -18ZM509 187C410 187 346 231 346 306C346 390 426 429 527 444C622 459 705 473 739 492V386C739 272 651 187 509 187Z",
    transform: "translate(234.7910 81) scale(0.037109 -0.037109)",
  },
  {
    d: "M104 0H399V572C399 731 488 815 609 815C659 815 714 811 736 810V1061C712 1062 683 1063 649 1063C510 1063 430 1003 391 876H388V1056H104Z",
    transform: "translate(276.7988 81) scale(0.037109 -0.037109)",
  },
  {
    d: "M586 -24C842 -24 1046 122 1085 332H816C789 250 710 197 595 197C440 197 350 298 345 454H1096V533C1096 855 887 1080 576 1080C273 1080 58 849 58 527C58 206 266 -24 586 -24ZM347 642C363 774 450 856 582 856C715 856 803 774 818 642Z",
    transform: "translate(305.1504 81) scale(0.037109 -0.037109)",
  },
];

/** Decorative wordmark; the surrounding link carries the accessible name. */
/** Chữ logo TripShare. */
export function BrandWordmark({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 355.8 105"
      width={122}
      height={36}
      aria-hidden="true"
      focusable="false"
      data-testid="brand-wordmark"
      className={cn("shrink-0", className)}
    >
      <g className="fill-foreground">
        {TRIP_GLYPHS.map((glyph) => (
          <path key={glyph.transform} d={glyph.d} transform={glyph.transform} />
        ))}
      </g>
      <g className="fill-stamp">
        {SHARE_GLYPHS.map((glyph) => (
          <path key={glyph.transform} d={glyph.d} transform={glyph.transform} />
        ))}
      </g>
    </svg>
  );
}
