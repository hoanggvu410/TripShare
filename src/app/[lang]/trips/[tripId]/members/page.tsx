import type { Metadata } from "next";

import { GlobalNavbar } from "@/shared/layout/global-navbar";
import { PageContainer } from "@/shared/layout/page-container";
import {
  InviteLinkButton,
  LeaveTripButton,
  RemoveMemberButton,
  type MemberBalanceView,
} from "@/modules/trips/ui/members/member-actions";
import { TripHeader } from "@/modules/trips/ui/trip-header";
import {
  TripWorkspaceTabs,
  TripWorkspaceTopBar,
} from "@/app/[lang]/trips/[tripId]/_components/workspace/trip-workspace-shell";
import { loadTripWorkspaceCounts } from "@/app/[lang]/trips/[tripId]/_components/workspace/workspace-counts";
import { Avatar } from "@/shared/ui/avatar";
import { formatCalendarRange } from "@/shared/format/date";
import { LocalTime } from "@/shared/format/local-time";
import { currencyPrecision } from "@/modules/expenses/domain/money";
import { getSettlement } from "@/modules/expenses/server";
import { requireCurrentUser } from "@/modules/identity/session";
import { listTripMembers, getTripForUser } from "@/modules/trips/server";
import { tripPagesMessages } from "@/app/[lang]/trips/messages";
import { toLocale } from "@/shared/i18n/locales";

type TripMembersPageProps = { params: Promise<{ lang: string; tripId: string }> };

/** Tạo tiêu đề tab Thành viên. */
export async function generateMetadata({ params }: TripMembersPageProps): Promise<Metadata> {
  return { title: tripPagesMessages[toLocale((await params).lang)].meta.members };
}

/** Plan 37 H-D1: signed settlement balance (> 0 is owed, < 0 owes) to the dialog view; zero is none. */
/** Đổi số dư thành dạng được nhận lại hoặc còn nợ. */
function toBalanceView(
  balance: string | undefined,
  currency: string,
): MemberBalanceView | undefined {
  if (balance === undefined || Number(balance) === 0) return undefined;
  return balance.startsWith("-")
    ? { amount: balance.slice(1), currency, direction: "owes" }
    : { amount: balance, currency, direction: "owed" };
}

/** Trang tab Thành viên của chuyến đi. */
export default async function TripMembersPage({ params }: TripMembersPageProps) {
  const [{ lang, tripId }, user] = await Promise.all([params, requireCurrentUser()]);
  const locale = toLocale(lang);
  const t = tripPagesMessages[locale];
  const m = t.members;
  const [trip, members] = await Promise.all([
    getTripForUser(user.id, tripId),
    listTripMembers(user.id, tripId),
  ]);
  let supported = true;
  try {
    currencyPrecision(trip.currency);
  } catch {
    supported = false;
  }
  const [counts, settlement] = await Promise.all([
    loadTripWorkspaceCounts(user.id, { id: tripId, currency: trip.currency }, { members }),
    supported ? getSettlement(user.id, tripId) : null,
  ]);
  /** Lấy số dư của một thành viên. */
  const balanceOf = (userId: string) =>
    toBalanceView(
      settlement?.balances.find((entry) => entry.userId === userId)?.balance,
      trip.currency,
    );
  return (
    <>
      {/* Thanh điều hướng trên cùng */}
      <GlobalNavbar
        activeHref="/trips"
        newTripHref="/trips/new"
        profileHref="/profile"
        user={{
          id: user.id,
          name: user.name ?? t.fallbackName.traveler,
          avatarUrl: user.image ?? undefined,
        }}
      />
      <PageContainer as="main" className="pb-16">
        <TripWorkspaceTopBar tripId={tripId} trip={trip} className="pt-5" />
        <TripHeader
          className="pt-2"
          showBackLink={false}
          title={trip.name}
          destination={trip.destination}
          dateRange={formatCalendarRange(trip.startDate, trip.endDate, locale)}
          members={members.map((member) => ({
            name: member.nickname ?? member.name ?? t.fallbackName.traveler,
            seed: member.userId,
            src: member.image ?? undefined,
          }))}
        />
        {/* Thanh tab của chuyến đi */}
        <TripWorkspaceTabs tripId={tripId} counts={counts} active="members" />
        {/* Khối danh sách thành viên */}
        <section
          className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]"
          aria-labelledby="members-heading"
        >
          <div className="rounded-card-lg bg-surface px-5 pb-2 pt-5 shadow-[inset_0_0_0_1px_var(--border)] sm:px-6 sm:pt-6">
            <h2
              id="members-heading"
              className="font-display text-[1.625rem] font-extrabold tracking-[-0.02em]"
            >
              {m.peopleOnTrip(members.length)}
            </h2>
            <ul className="mt-2">
              {members.map((member) => {
                const name = member.nickname ?? member.name ?? t.fallbackName.traveler;
                const owner = member.role === "OWNER";
                return (
                  <li
                    key={member.userId}
                    className="flex min-w-0 items-center gap-4 py-4 shadow-[0_1px_0_var(--border)] last:shadow-none"
                  >
                    <Avatar
                      name={name}
                      seed={member.userId}
                      src={member.image ?? undefined}
                      size="lg"
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="wrap-break-word text-[1.0625rem] font-bold">{name}</h3>
                        {member.userId === user.id ? (
                          <span className="text-[0.8125rem] text-muted-foreground">{m.you}</span>
                        ) : null}
                      </div>
                      <p className="mt-1 flex flex-wrap items-center gap-2 text-[0.8125rem] text-muted-foreground">
                        <span
                          className={
                            owner
                              ? "rounded-full bg-foreground px-2.5 py-0.5 text-xs font-bold text-background"
                              : "rounded-full bg-surface-muted px-2.5 py-0.5 text-xs font-bold text-secondary-foreground"
                          }
                        >
                          {owner ? m.owner : m.member}
                        </span>
                        <span>
                          {m.joined} <LocalTime value={member.joinedAt} />
                        </span>
                      </p>
                    </div>
                    {trip.currentUserRole === "OWNER" && !owner ? (
                      /* Nút Xóa thành viên */
                      <RemoveMemberButton
                        tripId={tripId}
                        userId={member.userId}
                        name={name}
                        balance={balanceOf(member.userId)}
                      />
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </div>
          {/* Cột mời thành viên và quyền hạn */}
          <aside className="grid content-start gap-6" aria-label={m.aside}>
            {trip.currentUserRole === "OWNER" ? (
              <div className="relative mb-3 rounded-t-card-lg bg-surface px-6 pb-8 pt-6 shadow-card">
                <h2 className="font-display text-[1.75rem] font-extrabold tracking-[-0.02em]">
                  {m.inviteHeading}
                </h2>
                <p className="mb-5 mt-1.5 text-secondary-foreground">{m.inviteBody}</p>
                {/* Nút tạo link mời */}
                <InviteLinkButton tripId={tripId} />
                <svg
                  aria-hidden="true"
                  className="absolute inset-x-0 -bottom-3 h-3 w-full fill-surface"
                  viewBox="0 0 240 12"
                  preserveAspectRatio="none"
                >
                  <path d="M0 0H240L234 12 228 0 222 12 216 0 210 12 204 0 198 12 192 0 186 12 180 0 174 12 168 0 162 12 156 0 150 12 144 0 138 12 132 0 126 12 120 0 114 12 108 0 102 12 96 0 90 12 84 0 78 12 72 0 66 12 60 0 54 12 48 0 42 12 36 0 30 12 24 0 18 12 12 0 6 12 0 0Z" />
                </svg>
              </div>
            ) : null}
            {/* Khối ai được làm gì */}
            <section
              className="rounded-card-lg bg-surface p-6 shadow-[inset_0_0_0_1px_var(--border)]"
              aria-labelledby="permissions-heading"
            >
              <h2
                id="permissions-heading"
                className="font-display text-2xl font-extrabold tracking-[-0.02em]"
              >
                {m.whoCanDo}
              </h2>
              <dl className="mt-2">
                <div className="py-3.5 shadow-[0_1px_0_var(--border)]">
                  <dt className="font-bold">{m.ownerTerm}</dt>
                  <dd className="text-sm text-muted-foreground">{m.ownerDetail}</dd>
                </div>
                <div className="pt-3.5">
                  <dt className="font-bold">{m.membersTerm}</dt>
                  <dd className="text-sm text-muted-foreground">
                    {m.membersDetail}{" "}
                    {trip.planMode === "EDIT" ? m.everyoneEditsNow : m.ownerEditsNow}
                  </dd>
                </div>
              </dl>
            </section>
            {trip.currentUserRole === "OWNER" ? null : (
              /* Khối rời chuyến đi */
              <section
                className="rounded-card-lg bg-surface p-6 shadow-[inset_0_0_0_1px_var(--border)]"
                aria-labelledby="membership-heading"
              >
                <h2
                  id="membership-heading"
                  className="font-display text-2xl font-extrabold tracking-[-0.02em]"
                >
                  {m.membershipHeading}
                </h2>
                <p className="mb-4 mt-1.5 text-secondary-foreground">{m.leaveHint}</p>
                {/* Nút Rời chuyến đi */}
                <LeaveTripButton tripId={tripId} balance={balanceOf(user.id)} />
              </section>
            )}
          </aside>
        </section>
      </PageContainer>
    </>
  );
}
