import type { Metadata } from "next";
import { Be_Vietnam_Pro, Lora } from "next/font/google";
import "leaflet/dist/leaflet.css";

import { AuthToastBridge } from "@/components/auth/auth-toast-bridge";
import { Toaster } from "@/components/ui/sonner";

import "./globals.css";

const beVietnamPro = Be_Vietnam_Pro({
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-be-vietnam-pro",
  display: "swap",
});
const lora = Lora({
  subsets: ["latin", "vietnamese"],
  weight: ["500", "600"],
  variable: "--font-lora",
  display: "swap",
});

export const metadata: Metadata = {
  title: "TripShare",
  description: "Plan trips and share expenses together.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      className={`${beVietnamPro.variable} ${lora.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html:
              'try{const t=localStorage.getItem("tripshare-theme");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch{}',
          }}
        />
      </head>
      <body>
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-control focus:border focus:border-border focus:bg-surface focus:px-4 focus:py-3 focus:text-sm focus:font-semibold focus:text-foreground focus:shadow-elevated focus:outline-none focus:ring-2 focus:ring-ring"
        >
          Skip to main content
        </a>
        {children}
        <AuthToastBridge />
        <Toaster />
      </body>
    </html>
  );
}
