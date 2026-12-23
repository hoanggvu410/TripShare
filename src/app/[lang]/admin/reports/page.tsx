import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { listReportQueue } from "@/modules/community/server";
import { moderationMessages } from "@/modules/community/ui/moderation/messages";
import { ReportQueue } from "@/modules/community/ui/moderation/report-queue";
import { isAdmin } from "@/modules/identity/server";
import { requireCurrentUser } from "@/modules/identity/session";
import { toLocale } from "@/shared/i18n/locales";
import { GlobalNavbar } from "@/shared/layout/global-navbar";
import { PageContainer } from "@/shared/layout/page-container";

type LangParams = { params: Promise<{ lang: string }> };

/** Tiêu đề trang báo cáo cho quản trị viên; không cho máy tìm kiếm lập chỉ mục. */
export async function generateMetadata({ params }: LangParams): Promise<Metadata> {
  const { lang } = await params;
  return { title: moderationMessages[toLocale(lang)].metaTitle, robots: { index: false } };
}

/** Plan 41 L14b: trang quản trị xem và xử lý báo cáo; người không phải quản trị viên nhận 404. */
export default async function AdminReportsPage({ params }: LangParams) {
  const locale = toLocale((await params).lang);
  const t = moderationMessages[locale];
  const user = await requireCurrentUser();
  if (!(await isAdmin(user.id))) notFound();
  const queue = await listReportQueue(user.id, "open");

  return (
    <>
      {/* Thanh điều hướng trên cùng */}
      <GlobalNavbar
        profileHref="/profile"
        user={{ id: user.id, name: user.name ?? user.email, avatarUrl: user.image ?? undefined }}
      />
      <PageContainer as="main" className="pb-24 pt-6 sm:pt-8">
        <div className="mx-auto grid max-w-[47.5rem] gap-5">
          <div className="grid gap-2">
            <h1 className="font-display text-[2.625rem] font-extrabold leading-none tracking-[-0.035em] sm:text-[3.25rem]">
              {t.title}
            </h1>
            <p className="text-muted-foreground">{t.intro}</p>
          </div>
          <ReportQueue initial={queue} />
        </div>
      </PageContainer>
    </>
  );
}
