import { Bricolage_Grotesque, Plus_Jakarta_Sans } from "next/font/google";

// Shared by the root layout (src/app/[lang]/layout.tsx) and global-not-found.tsx, which renders
// its own document outside that layout.
const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin", "vietnamese"],
  variable: "--font-plus-jakarta-sans",
  display: "swap",
});
const bricolageGrotesque = Bricolage_Grotesque({
  subsets: ["latin", "vietnamese"],
  variable: "--font-bricolage-grotesque",
  display: "swap",
  // The width axis gives the condensed ticket face (font-condensed in globals.css).
  axes: ["wdth"],
});

export const fontVariables = `${plusJakartaSans.variable} ${bricolageGrotesque.variable}`;

/** Applies the saved dark theme before paint (same key as the theme toggle). */
export const THEME_SCRIPT =
  'try{if(localStorage.getItem("tripshare-theme")==="dark")document.documentElement.dataset.theme="dark"}catch{}';
