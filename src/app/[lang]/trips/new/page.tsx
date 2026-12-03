import type { Metadata } from "next";

import { GlobalNavbar } from "@/shared/layout/global-navbar";
import { PageContainer } from "@/shared/layout/page-container";
import { isPlanDraftEnabled } from "@/shared/env/server";
import { DestinationCombobox } from "@/modules/planning/ui/destination-combobox";
import { CreateTripForm } from "@/modules/trips/ui/management/trip-form";
import { requireCurrentUser } from "@/modules/identity/session";
import { tripPagesMessages } from "@/app/[lang]/trips/messages";
import { toLocale } from "@/shared/i18n/locales";

type NewTripPageProps = { params: Promise<{ lang: string }> };

/** Tạo tiêu đề trang tạo chuyến đi mới. */
export async function generateMetadata({ params }: NewTripPageProps): Promise<Metadata> {
  return { title: tripPagesMessages[toLocale((await params).lang)].meta.newTrip };
}

/** Trang tạo chuyến đi mới. */
export default async function NewTripPage({ params }: NewTripPageProps) {
  const t = tripPagesMessages[toLocale((await params).lang)];
  const user = await requireCurrentUser();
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
        {/* Wave A: destination suggestions; the form sets the input's id, name and value. */}
        {/* Form tạo chuyến đi mới */}
        <CreateTripForm
          planDraftEnabled={isPlanDraftEnabled()}
          destinationInput={<DestinationCombobox />}
        />
      </PageContainer>
    </>
  );
}
