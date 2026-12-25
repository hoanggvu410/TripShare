import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PUBLIC_COMMENT_PAGE_SIZE } from "@/modules/community/domain/engagement";
import { detailMessages } from "@/modules/community/ui/detail/messages";
import { PublicPlanDetail } from "@/modules/community/ui/detail/public-plan-detail";
import { StaticPageNavbar } from "@/shared/layout/global-navbar";
import { PageContainer } from "@/shared/layout/page-container";
import { AppError } from "@/shared/http/errors";
import {
  getPublicPlan,
  listMorePlansByAuthor,
  listPublicPlanComments,
} from "@/modules/community/server";
import { coverImagePath, isCoverKey } from "@/shared/covers/catalog";
import { toLocale } from "@/shared/i18n/locales";

// Typed by hand: CI runs `tsc` before `next build` generates PageProps. `lang` comes from the
// `[lang]` segment (plan 39 J-D3): one static page per locale, no cookie or header read here.
type PublicPlanParams = { params: Promise<{ lang?: string; publicPlanId: string }> };

/** Đọc plan một lần cho cả tiêu đề lẫn nội dung trang; null nếu không còn công khai. */
const loadPlan = cache(async (publicPlanId: string) => {
  try {
    return await getPublicPlan(publicPlanId, null);
  } catch (error) {
    if (error instanceof AppError && error.code === "PUBLIC_PLAN_NOT_FOUND") return null;
    throw error;
  }
});

/** Tạo tiêu đề và ảnh xem trước (khi dán link) cho trang plan công khai. */
export async function generateMetadata({ params }: PublicPlanParams): Promise<Metadata> {
  const { lang, publicPlanId } = await params;
  const t = detailMessages[toLocale(lang)];
  const plan = await loadPlan(publicPlanId);
  if (!plan) return { title: t.metaTitle, description: t.metaDescription };
  const title = `${plan.title} · TripShare`;
  const description =
    plan.description?.trim() || t.previewDescription(plan.destination, plan.durationDays);
  const image =
    plan.coverPhoto?.url ??
    (isCoverKey(plan.coverKey) ? coverImagePath(plan.coverKey, 1600) : "/landing/dalat.jpg");
  return {
    title,
    description,
    alternates: { canonical: `/plans/${publicPlanId}` },
    openGraph: {
      type: "article",
      siteName: "TripShare",
      title: plan.title,
      description,
      url: `/plans/${publicPlanId}`,
      images: [image],
    },
  };
}

// Plan 36 G2, G-D6: a static page per public plan, rendered on its first visit and kept on the
// CDN. It is refreshed at most an hour later, and at once when the plan is published again,
// unpublished or its photos change (revalidatePublicPlanPage). The HTML is what a signed-out
// visitor sees: no session is read here, and the browser loads the viewer's own state.
// No loading.tsx here (plan 40 K1.2): a missing or unpublished plan then answers HTTP 404, not a
// streamed 200 (soft 404). Only the first, uncached visit waits without a skeleton.
export const revalidate = 3600;

/** Không dựng sẵn plan nào lúc build, dựng khi có người truy cập. */
export function generateStaticParams(): Array<{ publicPlanId: string }> {
  return [];
}

/** Trang chi tiết một plan công khai. */
export default async function PublicPlanPage({ params }: PublicPlanParams) {
  const { lang, publicPlanId } = await params;
  const locale = toLocale(lang);
  let loaded;
  try {
    loaded = await Promise.all([
      loadPlan(publicPlanId),
      listPublicPlanComments(publicPlanId, { limit: PUBLIC_COMMENT_PAGE_SIZE }, null),
      listMorePlansByAuthor(publicPlanId),
    ]);
  } catch (error) {
    if (error instanceof AppError && error.code === "PUBLIC_PLAN_NOT_FOUND") notFound();
    throw error;
  }
  const [plan, comments, moreByAuthor] = loaded;
  if (!plan) notFound();

  return (
    <>
      {/* Thanh điều hướng trên cùng */}
      <StaticPageNavbar activeHref="/discover" profileHref="/profile" />
      <PageContainer as="main" className="pt-5 sm:pt-8">
        <PublicPlanDetail
          plan={plan}
          isAuthenticated={false}
          comments={comments}
          viewer={null}
          resolveViewerInBrowser
          locale={locale}
          moreByAuthor={moreByAuthor}
        />
      </PageContainer>
    </>
  );
}
