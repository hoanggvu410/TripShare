import type { Metadata } from "next";

import { ExpenseDashboard } from "@/components/expenses/expense-dashboard";
import { GlobalNavbar } from "@/components/layout/global-navbar";
import { PageContainer } from "@/components/layout/page-container";
import { TripHeader } from "@/components/trips/trip-header";
import { createCoreTripNavigation } from "@/components/trips/trip-navigation";
import { TripTabs } from "@/components/trips/trip-tabs";
import { Card } from "@/components/ui/card";
import { currencyPrecision } from "@/domain/expense/money";
import { requireCurrentUser } from "@/lib/auth/current-user";
import { getExpenseDisplayNames, listExpenses } from "@/services/expense-service";
import { listTripMembers } from "@/services/member-service";
import { getSettlement } from "@/services/settlement-service";
import { getTripForUser } from "@/services/trip-service";

export const metadata: Metadata = { title: "Expenses · TripShare" };

export default async function TripExpensesPage({
  params,
}: {
  params: Promise<{ tripId: string }>;
}) {
  const [{ tripId }, user] = await Promise.all([params, requireCurrentUser()]);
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
  const [expenses, settlement] = supported
    ? await Promise.all([listExpenses(user.id, tripId), getSettlement(user.id, tripId)])
    : [null, null];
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
          ]),
        ]
      : [];
  const names = await getExpenseDisplayNames(user.id, tripId, referencedIds);

  return (
    <>
      <GlobalNavbar
        activeHref={routeBase}
        dashboardHref={routeBase}
        newTripHref="/trips/new"
        profileHref="/profile"
        user={{ name: user.name ?? "Traveler", avatarUrl: user.image ?? undefined }}
      />
      <PageContainer as="main" className="pb-16">
        <TripHeader
          title={trip.name}
          destination={trip.destination}
          dateRange={`${trip.startDate} – ${trip.endDate}`}
          status={trip.currentUserRole === "OWNER" ? "Owner" : "Member"}
          members={members.map((member) => ({
            name: member.nickname ?? member.name ?? "Traveler",
            src: member.image ?? undefined,
          }))}
        />
        <TripTabs
          items={createCoreTripNavigation({
            routeBase,
            expenseCount: expenses?.length,
            memberCount: members.length,
          })}
          activeValue="expenses"
        />
        {expenses && settlement ? (
          <ExpenseDashboard
            tripId={tripId}
            currentUserId={user.id}
            currency={trip.currency}
            members={members.map((member) => ({
              userId: member.userId,
              name: member.nickname ?? member.name ?? "Traveler",
            }))}
            names={names}
            initialExpenses={expenses}
            initialSettlement={settlement}
          />
        ) : (
          <Card className="mt-7" role="status">
            <h2 className="text-xl font-bold">Expenses unavailable for {trip.currency}</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              This Trip currency is not supported for shared expenses. The Trip owner can change it
              before any expenses are recorded.
            </p>
          </Card>
        )}
      </PageContainer>
    </>
  );
}
