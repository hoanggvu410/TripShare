import type { Metadata } from "next";

import { ExpenseDashboard } from "@/modules/expenses/ui/expense-dashboard";
import { expenseMessages, localizeExpenseNames } from "@/modules/expenses/ui/messages";
import { GlobalNavbar } from "@/shared/layout/global-navbar";
import { PageContainer } from "@/shared/layout/page-container";
import { TripHeader } from "@/modules/trips/ui/trip-header";
import {
  TripWorkspaceTabs,
  TripWorkspaceTopBar,
} from "@/app/[lang]/trips/[tripId]/_components/workspace/trip-workspace-shell";
import { loadTripWorkspaceCounts } from "@/app/[lang]/trips/[tripId]/_components/workspace/workspace-counts";
import { Card } from "@/shared/ui/card";
import { formatDateRange } from "@/shared/i18n/format";
import { toLocale } from "@/shared/i18n/locales";
import { currencyPrecision } from "@/modules/expenses/domain/money";
import { requireCurrentUser } from "@/modules/identity/session";
import {
  getExpenseDisplayNames,
  getSettlement,
  getTripBudget,
  listExpenses,
} from "@/modules/expenses/server";
import { listTripMembers, getTripForUser } from "@/modules/trips/server";

type ExpensesPageParams = { params: Promise<{ lang: string; tripId: string }> };

/** Tạo tiêu đề tab Chi phí. */
export async function generateMetadata({ params }: ExpensesPageParams): Promise<Metadata> {
  const { lang } = await params;
  return { title: expenseMessages[toLocale(lang)].page.metaTitle };
}

/** Trang tab Chi phí của chuyến đi. */
export default async function TripExpensesPage({ params }: ExpensesPageParams) {
  const [{ lang, tripId }, user] = await Promise.all([params, requireCurrentUser()]);
  const locale = toLocale(lang);
  const t = expenseMessages[locale].page;
  const [trip, members] = await Promise.all([
    getTripForUser(user.id, tripId),
    listTripMembers(user.id, tripId),
  ]);
  const routeBase: `/trips/${string}` = `/trips/${tripId}`;
  let supported = true;
  try {
    currencyPrecision(trip.currency);
  } catch {
    supported = false;
  }
  const [expenses, settlement, budget] = supported
    ? await Promise.all([
        listExpenses(user.id, tripId),
        getSettlement(user.id, tripId),
        getTripBudget(user.id, tripId),
      ])
    : [null, null, null];
  const referencedIds =
    expenses && settlement
      ? [
          ...new Set([
            ...expenses.flatMap((expense) => [
              expense.paidBy,
              expense.createdBy,
              ...expense.splits.map((split) => split.userId),
            ]),
            ...settlement.balances.map((balance) => balance.userId),
            // Payment parties and markers can be former members; name them too.
            ...settlement.payments.flatMap((payment) => [
              payment.fromUserId,
              payment.toUserId,
              payment.createdBy,
            ]),
          ]),
        ]
      : [];
  const [serverNames, counts] = await Promise.all([
    getExpenseDisplayNames(user.id, tripId, referencedIds),
    loadTripWorkspaceCounts(
      user.id,
      { id: tripId, currency: trip.currency },
      { expenses, members },
    ),
  ]);
  const names = localizeExpenseNames(
    locale,
    serverNames,
    members.map((member) => ({ userId: member.userId, label: member.nickname ?? member.name })),
  );

  return (
    <>
      {/* Thanh điều hướng trên cùng */}
      <GlobalNavbar
        activeHref={routeBase}
        newTripHref="/trips/new"
        profileHref="/profile"
        user={{ id: user.id, name: user.name ?? t.traveler, avatarUrl: user.image ?? undefined }}
      />
      <PageContainer as="main" className="pb-16">
        <TripWorkspaceTopBar tripId={tripId} trip={trip} className="pt-5" />
        <TripHeader
          className="pt-2"
          showBackLink={false}
          title={trip.name}
          destination={trip.destination}
          dateRange={formatDateRange(locale, trip.startDate, trip.endDate)}
          members={members.map((member) => ({
            name: member.nickname ?? member.name ?? t.member,
            seed: member.userId,
            src: member.image ?? undefined,
          }))}
        />
        {/* Thanh tab của chuyến đi */}
        <TripWorkspaceTabs tripId={tripId} counts={counts} active="expenses" />
        {expenses && settlement ? (
          <ExpenseDashboard
            tripId={tripId}
            currentUserId={user.id}
            isOwner={trip.currentUserRole === "OWNER"}
            currency={trip.currency}
            tripName={trip.name}
            members={members.map((member) => ({
              userId: member.userId,
              name: member.nickname ?? member.name ?? t.member,
            }))}
            names={names}
            initialExpenses={expenses}
            initialSettlement={settlement}
            initialBudget={budget ?? { amount: null }}
            startDate={trip.startDate}
            endDate={trip.endDate}
          />
        ) : (
          <Card className="mt-7" role="status">
            <h2 className="font-display text-xl font-bold">{t.unsupportedTitle(trip.currency)}</h2>
            <p className="mt-2 text-sm text-muted-foreground">{t.unsupportedBody}</p>
          </Card>
        )}
      </PageContainer>
    </>
  );
}
