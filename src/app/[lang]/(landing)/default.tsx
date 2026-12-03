import { LandingPage } from "@/app/[lang]/(landing)/_components/landing-page";
import { toLocale } from "@/shared/i18n/locales";

// The (landing) layout's page when Next cannot match its children: /login or /register opened by a
// client-side navigation from another page (Explore, verify email, reset password) is intercepted
// into the popup, and the landing page shows behind it instead of an empty background.
/** Nội dung mặc định của layout landing khi vào thẳng /login, /register. */
export default async function LandingDefault({ params }: { params: Promise<{ lang: string }> }) {
  return <LandingPage locale={toLocale((await params).lang)} />;
}
