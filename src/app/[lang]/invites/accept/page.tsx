import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { GlobalNavbar } from "@/shared/layout/global-navbar";
import { PageContainer } from "@/shared/layout/page-container";
import { InviteAccept } from "@/modules/trips/ui/members/invite-accept";
import { buttonVariants } from "@/shared/ui/button";
import { cn } from "@/shared/utils";
import { resolveCurrentUser } from "@/modules/identity/session";
import { invitePageMessages } from "@/app/[lang]/invites/accept/messages";
import { identityMessages } from "@/modules/identity/ui/messages";
import { toLocale } from "@/shared/i18n/locales";

type LangParams = { params: Promise<{ lang: string }> };

/** Tạo tiêu đề trang nhận lời mời theo ngôn ngữ. */
export async function generateMetadata({ params }: LangParams): Promise<Metadata> {
  const { lang } = await params;
  // Not in robots.txt: a chat app must still read this page to preview a pasted invite link.
  return { title: invitePageMessages[toLocale(lang)].metaTitle, robots: { index: false } };
}

/** Trang nhận lời mời vào chuyến đi từ link có token. */
export default async function AcceptInvitePage({
  params: routeParams,
  searchParams,
}: LangParams & {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const locale = toLocale((await routeParams).lang);
  const t = invitePageMessages[locale];
  const params = await searchParams;
  const token = Array.isArray(params.token) ? params.token[0] : params.token;
  const returnTo = token ? `/invites/accept?token=${encodeURIComponent(token)}` : "/invites/accept";
  const user = await resolveCurrentUser();
  if (!user) redirect(`/login?callbackUrl=${encodeURIComponent(returnTo)}`);
  return (
    <>
      {/* Thanh điều hướng trên cùng */}
      <GlobalNavbar
        activeHref="/trips"
        profileHref="/profile"
        user={{
          id: user.id,
          name: user.name ?? identityMessages[locale].traveler,
          avatarUrl: user.image ?? undefined,
        }}
      />
      <PageContainer as="main" className="py-10 sm:py-16">
        <div className="mx-auto w-full max-w-[51rem]">
          {token ? (
            <InviteAccept token={token} email={user.email} />
          ) : (
            <div>
              <h1 className="font-display text-[2.75rem] font-extrabold leading-[0.95] tracking-[-0.04em] sm:text-[3.5rem]">
                {t.incompleteTitle}
              </h1>
              <p className="mt-3 text-lg text-secondary-foreground">{t.incompleteBody}</p>
              {/* Link quay lại Chuyến đi */}
              <Link
                className={cn(buttonVariants({ variant: "secondary", size: "lg" }), "mt-7")}
                href="/trips"
              >
                {t.backToTrips}
              </Link>
            </div>
          )}
        </div>
      </PageContainer>
    </>
  );
}
