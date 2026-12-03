// The landing page and its sign-in popup. The @modal slot intercepts soft navigation to /login
// and /register from this page only; elsewhere (and on reload) those stay full pages (UI-02 §4.8).
/** Layout landing page kèm khe hiển thị hộp thoại đăng nhập. */
export default function LandingLayout({
  children,
  modal,
}: Readonly<{ children: React.ReactNode; modal: React.ReactNode }>) {
  return (
    <>
      {children}
      {modal}
    </>
  );
}
