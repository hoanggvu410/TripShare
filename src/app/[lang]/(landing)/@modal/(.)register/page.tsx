import { AuthRouteModal } from "@/app/[lang]/(landing)/_components/auth-route-modal";
import { getAuthEnvironment } from "@/shared/env/server";

// /register reached by a client-side navigation from the landing page: the same form, in the popup.
// Plan 36 G2: static; the popup reads the query string in the browser.
/** Hộp thoại đăng ký khi bấm từ landing page (route bị chặn lại). */
export default function RegisterModal() {
  const environment = getAuthEnvironment();
  return (
    <AuthRouteModal
      mode="register"
      googleEnabled={Boolean(environment.AUTH_GOOGLE_ID && environment.AUTH_GOOGLE_SECRET)}
    />
  );
}
