import type { Metadata } from "next";
import Link from "next/link";

import { SignOutButton, ThemeControl } from "@/modules/identity/ui/account-controls";
import { BankAccountForm } from "@/modules/identity/ui/bank-account-form";
import { DeleteAccount } from "@/modules/identity/ui/delete-account";
import {
  getAccountDeletionPreview,
  getOwnBankAccount,
  getPushConfig,
  isAdmin,
} from "@/modules/identity/server";
import { PushToggle } from "@/modules/identity/ui/push-toggle";
import { GlobalNavbar } from "@/shared/layout/global-navbar";
import { LocaleSelect } from "@/shared/layout/locale-select";
import { PageContainer } from "@/shared/layout/page-container";
import { Avatar } from "@/shared/ui/avatar";
import { requireCurrentUser } from "@/modules/identity/session";
import { listTripsForUser } from "@/modules/trips/server";
import { listSavedPublicPlans } from "@/modules/community/server";
import { moderationMessages } from "@/modules/community/ui/moderation/messages";
import { SavedPlans } from "@/app/[lang]/profile/_components/saved-plans";
import { identityMessages } from "@/modules/identity/ui/messages";
import { toLocale } from "@/shared/i18n/locales";

type LangParams = { params: Promise<{ lang: string }> };

/** Tạo tiêu đề trang Hồ sơ theo ngôn ngữ. */
export async function generateMetadata({ params }: LangParams): Promise<Metadata> {
  const { lang } = await params;
  return { title: identityMessages[toLocale(lang)].pages.profile.metaTitle };
}

const panel = "mt-5 rounded-card-lg bg-surface p-6 shadow-[inset_0_0_0_1px_var(--border)]";
const panelHeading = "font-display text-2xl font-extrabold tracking-[-0.02em]";

/** Trang Hồ sơ và cài đặt (giao diện, ngôn ngữ, tài khoản). */
export default async function ProfilePage({ params }: LangParams) {
  const locale = toLocale((await params).lang);
  const messages = identityMessages[locale];
  const t = messages.pages.profile;
  const user = await requireCurrentUser();
  const displayName = user.name ?? messages.traveler;
  const [trips, bankAccount, deletionPreview, savedPlans, admin] = await Promise.all([
    listTripsForUser(user.id),
    getOwnBankAccount(user.id),
    getAccountDeletionPreview(user.id),
    listSavedPublicPlans(user.id),
    isAdmin(user.id),
  ]);
  const moderation = moderationMessages[locale];

  return (
    <>
      {/* Thanh điều hướng trên cùng */}
      <GlobalNavbar
        activeHref="/profile"
        profileHref="/profile"
        user={{ id: user.id, name: displayName, avatarUrl: user.image ?? undefined }}
      />
      <PageContainer as="main" className="pb-24 pt-6 sm:pt-8">
        <div className="mx-auto max-w-[47.5rem]">
          <h1 className="font-display text-[2.625rem] font-extrabold leading-none tracking-[-0.035em] sm:text-[4rem]">
            {t.title}
          </h1>

          {/* The passenger card: who you are on the main part, your trips on the stub. */}
          {/* Khối thông tin cá nhân */}
          <section
            aria-label={t.personalDetails}
            className="mt-7 grid rounded-card-lg bg-surface shadow-[inset_0_0_0_1px_var(--border)] sm:grid-cols-[minmax(0,1fr)_13.75rem]"
          >
            <div className="flex min-w-0 items-center gap-5 p-5 sm:p-7">
              <Avatar
                name={displayName}
                seed={user.id}
                src={user.image ?? undefined}
                size="lg"
                className="size-[5.25rem] text-xl"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="text-[0.8125rem] font-semibold text-muted-foreground">
                  {t.passenger}
                </p>
                <p className="mt-0.5 truncate font-display text-[2rem] font-extrabold leading-tight tracking-[-0.02em]">
                  {displayName}
                </p>
                <p className="mt-1 truncate text-secondary-foreground">{user.email}</p>
              </div>
            </div>
            <div className="ticket-stub relative flex flex-col justify-center gap-1 rounded-b-card-lg px-6 py-5 pr-12 sm:rounded-bl-none sm:rounded-r-card-lg sm:pl-7">
              <span
                aria-hidden="true"
                className="absolute -left-[13px] -top-3.5 size-[26px] rounded-full bg-background sm:-left-3.5 sm:-top-[13px]"
              />
              <span
                aria-hidden="true"
                className="absolute -right-[13px] -top-3.5 size-[26px] rounded-full bg-background sm:-bottom-[13px] sm:-left-3.5 sm:right-auto sm:top-auto"
              />
              <span className="font-condensed text-5xl font-extrabold leading-none">
                {trips.length}
              </span>
              <span className="font-bold">{t.tripsPlanned(trips.length)}</span>
              {/* Link mở Chuyến đi của tôi */}
              <Link
                href="/trips"
                className="mt-1.5 text-sm font-bold text-primary hover:underline hover:underline-offset-4"
              >
                {t.openMyTrips}
              </Link>
            </div>
          </section>

          {/* Các plan công khai đã lưu */}
          <SavedPlans plans={savedPlans} locale={locale} className={panel} />

          {/* Khối cài đặt giao diện sáng tối */}
          <section className={panel} aria-labelledby="appearance-heading">
            <h2 id="appearance-heading" className={panelHeading}>
              {t.appearance}
            </h2>
            <p className="mb-3.5 mt-1 text-sm text-muted-foreground">{t.appearanceNote}</p>
            <ThemeControl />
          </section>

          {/* Khối cài đặt ngôn ngữ */}
          <section className={panel} aria-labelledby="language-heading">
            <h2 id="language-heading" className={panelHeading}>
              {t.language}
            </h2>
            <p className="mb-3.5 mt-1 text-sm text-muted-foreground">{t.languageNote}</p>
            {/* Ô chọn ngôn ngữ */}
            <LocaleSelect />
          </section>

          {/* Khối bật thông báo đẩy trên thiết bị này */}
          <section className={panel} aria-labelledby="push-heading">
            <h2 id="push-heading" className={panelHeading}>
              {t.push}
            </h2>
            <p className="mb-3.5 mt-1 text-sm text-muted-foreground">{t.pushNote}</p>
            <PushToggle publicKey={getPushConfig().publicKey} />
          </section>

          {/* Khối tài khoản nhận tiền VietQR */}
          <section className={panel} aria-labelledby="payee-heading">
            <h2 id="payee-heading" className={panelHeading}>
              {t.payee}
            </h2>
            <p className="mb-3.5 mt-1 text-sm text-muted-foreground">{t.payeeNote}</p>
            <BankAccountForm initial={bankAccount} />
          </section>

          {/* Khối quản trị: chỉ quản trị viên (ADMIN_EMAILS) thấy */}
          {admin ? (
            <section className={panel} aria-labelledby="admin-heading">
              <h2 id="admin-heading" className={panelHeading}>
                {moderation.profileHeading}
              </h2>
              <p className="mb-3.5 mt-1 text-sm text-muted-foreground">{moderation.profileHint}</p>
              {/* Liên kết tới trang báo cáo */}
              <Link
                href="/admin/reports"
                className="inline-flex min-h-11 items-center rounded-full bg-foreground px-5 text-[0.9375rem] font-bold text-background hover:opacity-90"
              >
                {moderation.profileLink}
              </Link>
            </section>
          ) : null}

          {/* Khối tài khoản */}
          <section className={panel} aria-labelledby="account-heading">
            <h2 id="account-heading" className={panelHeading}>
              {t.account}
            </h2>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-4 pt-2">
              <div>
                <p className="font-bold">{t.signOutHere}</p>
                <p className="text-sm text-muted-foreground">{t.tripsStaySaved}</p>
              </div>
              {/* Nút Đăng xuất */}
              <SignOutButton />
            </div>
          </section>

          {/* Khối xóa tài khoản */}
          <section className={panel} aria-labelledby="delete-account-heading">
            <h2 id="delete-account-heading" className={panelHeading}>
              {t.deleteHeading}
            </h2>
            <p className="mb-3.5 mt-1 text-sm text-muted-foreground">{t.deleteNote}</p>
            <DeleteAccount email={user.email} preview={deletionPreview} />
          </section>
        </div>
      </PageContainer>
    </>
  );
}
