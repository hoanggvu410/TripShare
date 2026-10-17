import "server-only";

import { Prisma, UserStatus } from "@/generated/prisma/client";
import type { ExpenseDto } from "@/modules/expenses/domain/dto";
import {
  currencyPrecision,
  decimalToMinorUnits,
  minorUnitsToDecimal,
  minorUnitsToDecimalString,
} from "@/modules/expenses/domain/money";
import { normalizeSplits, type SplitInput } from "@/modules/expenses/domain/splits";
import type { CreateExpenseInput, UpdateExpenseInput } from "@/modules/expenses/domain/validation";
import { prisma } from "@/shared/db";
import { AppError } from "@/shared/http/errors";

const expenseInclude = { splits: true } satisfies Prisma.ExpenseInclude;
type ExpenseWithSplits = Prisma.ExpenseGetPayload<{ include: typeof expenseInclude }>;

function toDto(expense: ExpenseWithSplits, currency: string): ExpenseDto {
  return {
    id: expense.id,
    tripId: expense.tripId,
    paidBy: expense.paidBy,
    createdBy: expense.createdBy,
    amount: minorUnitsToDecimalString(
      decimalToMinorUnits(expense.amount.toString(), currency),
      currency,
    ),
    description: expense.description,
    category: expense.category,
    splitType: expense.splitType,
    expenseDate: expense.expenseDate.toISOString(),
    createdAt: expense.createdAt.toISOString(),
    splits: expense.splits
      .map((split) => ({
        userId: split.userId,
        amount: minorUnitsToDecimalString(
          decimalToMinorUnits(split.amount.toString(), currency, { allowZero: true }),
          currency,
        ),
        percentage: split.percentage,
      }))
      .sort((a, b) => a.userId.localeCompare(b.userId)),
  };
}

async function lockTrip(transaction: Prisma.TransactionClient, tripId: string) {
  const rows = await transaction.$queryRaw<Array<{ currency: string }>>`
    SELECT "currency" FROM "Trip" WHERE "id" = ${tripId} FOR UPDATE
  `;
  const trip = rows[0];
  if (!trip)
    throw new AppError({ code: "TRIP_NOT_FOUND", message: "Trip was not found.", status: 404 });
  return trip.currency;
}

async function lockActiveActor(transaction: Prisma.TransactionClient, actorId: string) {
  const users = await transaction.$queryRaw<Array<{ status: UserStatus }>>`
    SELECT "status" FROM "User" WHERE "id" = ${actorId} FOR SHARE
  `;
  if (!users.length)
    throw new AppError({
      code: "AUTH_REQUIRED",
      message: "Authentication is required.",
      status: 401,
    });
  if (users[0].status !== UserStatus.ACTIVE) {
    throw new AppError({
      code: "ACCOUNT_DISABLED",
      message: "This account is not active.",
      status: 403,
    });
  }
}

async function requireMember(
  transaction: Prisma.TransactionClient,
  actorId: string,
  tripId: string,
) {
  const rows = await transaction.$queryRaw<Array<{ userId: string }>>`
    SELECT "userId" FROM "TripMember"
    WHERE "tripId" = ${tripId} AND "userId" = ${actorId} FOR SHARE
  `;
  if (!rows.length)
    throw new AppError({
      code: "FORBIDDEN",
      message: "You do not have access to this trip.",
      status: 403,
    });
}

async function requireCurrentParticipants(
  transaction: Prisma.TransactionClient,
  tripId: string,
  userIds: string[],
) {
  const ids = [...new Set(userIds)].sort();
  const rows = await transaction.$queryRaw<Array<{ userId: string }>>`
    SELECT "userId" FROM "TripMember"
    WHERE "tripId" = ${tripId} AND "userId" IN (${Prisma.join(ids)})
    ORDER BY "userId" FOR SHARE
  `;
  if (rows.length !== ids.length) {
    throw new AppError({
      code: "INVALID_SPLIT",
      message: "Payer and participants must be current Trip members.",
      status: 422,
    });
  }
}

function splitRows(
  amount: string,
  currency: string,
  splitType: CreateExpenseInput["splitType"],
  splits: SplitInput[],
) {
  const total = decimalToMinorUnits(amount, currency);
  const normalized = normalizeSplits(splitType, total, currency, splits);
  if (normalized.reduce((sum, split) => sum + split.amountMinor, 0n) !== total) {
    throw new AppError({
      code: "INVALID_SPLIT",
      message: "Split total does not match Expense amount.",
      status: 422,
    });
  }
  return {
    amount: minorUnitsToDecimal(total, currency),
    normalized,
    data: normalized.map((split) => ({
      userId: split.userId,
      amount: minorUnitsToDecimal(split.amountMinor, currency),
      percentage: split.percentage,
    })),
  };
}

async function findExpense(
  transaction: Prisma.TransactionClient,
  tripId: string,
  expenseId: string,
) {
  const expense = await transaction.expense.findFirst({
    where: { id: expenseId, tripId },
    include: expenseInclude,
  });
  if (!expense)
    throw new AppError({
      code: "EXPENSE_NOT_FOUND",
      message: "Expense was not found.",
      status: 404,
    });
  return expense;
}

export async function listExpenses(userId: string, tripId: string): Promise<ExpenseDto[]> {
  return prisma.$transaction(async (transaction) => {
    await lockActiveActor(transaction, userId);
    const currency = await lockTrip(transaction, tripId);
    await requireMember(transaction, userId, tripId);
    currencyPrecision(currency);
    const expenses = await transaction.expense.findMany({
      where: { tripId },
      include: expenseInclude,
      orderBy: [{ expenseDate: "desc" }, { createdAt: "desc" }, { id: "desc" }],
    });
    return expenses.map((expense) => toDto(expense, currency));
  });
}

export async function getExpense(
  userId: string,
  tripId: string,
  expenseId: string,
): Promise<ExpenseDto> {
  return prisma.$transaction(async (transaction) => {
    await lockActiveActor(transaction, userId);
    const currency = await lockTrip(transaction, tripId);
    await requireMember(transaction, userId, tripId);
    currencyPrecision(currency);
    return toDto(await findExpense(transaction, tripId, expenseId), currency);
  });
}

export async function createExpense(
  userId: string,
  tripId: string,
  input: CreateExpenseInput,
): Promise<ExpenseDto> {
  return prisma.$transaction(async (transaction) => {
    await lockActiveActor(transaction, userId);
    const currency = await lockTrip(transaction, tripId);
    await requireMember(transaction, userId, tripId);
    currencyPrecision(currency);
    const split = splitRows(input.amount, currency, input.splitType, input.splits);
    await requireCurrentParticipants(transaction, tripId, [
      input.paidBy,
      ...split.normalized.map((item) => item.userId),
    ]);
    const expense = await transaction.expense.create({
      data: {
        tripId,
        paidBy: input.paidBy,
        createdBy: userId,
        amount: split.amount,
        description: input.description,
        category: input.category ?? null,
        splitType: input.splitType,
        expenseDate: new Date(input.expenseDate),
        splits: { create: split.data },
      },
      include: expenseInclude,
    });
    return toDto(expense, currency);
  });
}

export async function updateExpense(
  userId: string,
  tripId: string,
  expenseId: string,
  input: UpdateExpenseInput,
): Promise<ExpenseDto> {
  return prisma.$transaction(async (transaction) => {
    await lockActiveActor(transaction, userId);
    const currency = await lockTrip(transaction, tripId);
    await requireMember(transaction, userId, tripId);
    currencyPrecision(currency);
    const current = await findExpense(transaction, tripId, expenseId);
    if (current.createdBy !== userId)
      throw new AppError({
        code: "NOT_RESOURCE_OWNER",
        message: "Only the Expense creator may change it.",
        status: 403,
      });
    const replacement = input.splits !== undefined;
    const amount = input.amount ?? current.amount.toString();
    const splitType = input.splitType ?? current.splitType;
    const split =
      replacement && input.splits ? splitRows(amount, currency, splitType, input.splits) : null;
    await requireCurrentParticipants(transaction, tripId, [
      input.paidBy ?? current.paidBy,
      ...(split
        ? split.normalized.map((item) => item.userId)
        : current.splits.map((item) => item.userId)),
    ]);
    const updated = await transaction.expense.update({
      where: { id: current.id },
      data: {
        ...(input.paidBy !== undefined ? { paidBy: input.paidBy } : {}),
        ...(input.amount !== undefined ? { amount: split?.amount } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.category !== undefined ? { category: input.category } : {}),
        ...(input.splitType !== undefined ? { splitType: input.splitType } : {}),
        ...(input.expenseDate !== undefined ? { expenseDate: new Date(input.expenseDate) } : {}),
        ...(split ? { splits: { deleteMany: {}, create: split.data } } : {}),
      },
      include: expenseInclude,
    });
    return toDto(updated, currency);
  });
}

export async function deleteExpense(
  userId: string,
  tripId: string,
  expenseId: string,
): Promise<void> {
  await prisma.$transaction(async (transaction) => {
    await lockActiveActor(transaction, userId);
    await lockTrip(transaction, tripId);
    await requireMember(transaction, userId, tripId);
    const current = await findExpense(transaction, tripId, expenseId);
    if (current.createdBy !== userId)
      throw new AppError({
        code: "NOT_RESOURCE_OWNER",
        message: "Only the Expense creator may delete it.",
        status: 403,
      });
    await transaction.expense.delete({ where: { id: current.id } });
  });
}

export async function getExpenseDisplayNames(
  userId: string,
  tripId: string,
  referencedIds: string[],
) {
  await getExpenseAccess(userId, tripId);
  const [members, users] = await Promise.all([
    prisma.tripMember.findMany({
      where: { tripId },
      select: { userId: true, nickname: true, user: { select: { name: true } } },
    }),
    prisma.user.findMany({
      where: { id: { in: referencedIds } },
      select: { id: true, name: true },
    }),
  ]);
  const names = Object.fromEntries(users.map((user) => [user.id, user.name ?? "Former member"]));
  for (const member of members)
    names[member.userId] = member.nickname ?? member.user.name ?? "Traveler";
  return names;
}

async function getExpenseAccess(userId: string, tripId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { status: true } });
  if (!user || user.status !== UserStatus.ACTIVE)
    throw new AppError({
      code: "AUTH_REQUIRED",
      message: "Authentication is required.",
      status: 401,
    });
  const membership = await prisma.tripMember.findUnique({
    where: { tripId_userId: { tripId, userId } },
    select: { userId: true },
  });
  if (!membership)
    throw new AppError({
      code: "FORBIDDEN",
      message: "You do not have access to this trip.",
      status: 403,
    });
}
