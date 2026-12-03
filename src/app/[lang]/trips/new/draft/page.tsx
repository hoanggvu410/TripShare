import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { GlobalNavbar } from "@/shared/layout/global-navbar";
import { PageContainer } from "@/shared/layout/page-container";
import { isPlanDraftEnabled } from "@/shared/env/server";
import { PlanDraftWorkspace } from "@/modules/community/ui/draft/plan-draft-workspace";
import { requireCurrentUser } from "@/modules/identity/session";
import { tripPagesMessages } from "@/app/[lang]/trips/messages";
import { toLocale } from "@/shared/i18n/locales";

type PlanDraftPageProps = { params: Promise<{ lang: string }> };

/** Tạo tiêu đề trang lập kế hoạch bằng AI. */
export async function generateMetadata({ params }: PlanDraftPageProps): Promise<Metadata> {
  return { title: tripPagesMessages[toLocale((await params).lang)].meta.planDraft };
}

/** AI-01: draft a trip with AI (plan 29 §6.4). Without an AI key the route does not exist. */
/** Trang lập kế hoạch bằng AI, ẩn nếu không có khóa AI. */
export default async function PlanDraftPage({ params }: PlanDraftPageProps) {
  // The session read comes first: it makes the route dynamic, so the flag is read per request
  // and never frozen into a build-time prerender.
  const user = await requireCurrentUser();
  if (!isPlanDraftEnabled()) notFound();
  const t = tripPagesMessages[toLocale((await params).lang)];

  return (
    <>
      {/* Thanh điều hướng trên cùng */}
      <GlobalNavbar
        activeHref="/trips"
        profileHref="/profile"
        user={{
          id: user.id,
          name: user.name ?? t.fallbackName.traveler,
          avatarUrl: user.image ?? undefined,
        }}
      />
      <PageContainer as="main" className="pb-24 pt-6 sm:pt-8">
        <PlanDraftWorkspace />
      </PageContainer>
    </>
  );
}
