import { LandingPage } from "@/app/[lang]/(landing)/_components/landing-page";

// The (landing) layout's page when Next cannot match its children: /login or /register opened by a
// client-side navigation from another page (Explore, verify email, reset password) is intercepted
// into the popup, and the landing page shows behind it instead of an empty background.
export default function LandingDefault() {
  return <LandingPage />;
}
