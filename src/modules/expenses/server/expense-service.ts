import "server-only";

import { Prisma, TripRole, UserStatus } from "@/generated/prisma/client";
import type { ExpenseDto } from "@/modules/expenses/domain/dto";
import {
  convertForeignAmount,
  foreignAmountFits,
  foreignCurrencyDigits,
  rateFits,
  type ForeignAmount,
} from "@/modules/expenses/domain/foreign-amount";
import {
  currencyPrecision,
  decimalToMinorUnits,
  minorUnitsToDecimal,
  minorUnitsToDecimalString,
} from "@/modules/expenses/domain/money";
import { normalizeSplits, type SplitInput } from "@/modules/expenses/domain/splits";
import type { CreateExpenseInput, UpdateExpenseInput } from "@/modules/expenses/domain/validation";
import { lockActiveActor, lockTrip } from "@/modules/expenses/server/expense-locks";
import { notificationSnippet } from "@/modules/identity/domain/notification";
import { notify } from "@/modules/identity/server";
import { activitySnippet } from "@/modules/trips/domain/activity";
import { recordTripActivity } from "@/modules/trips/server";
import { prisma } from "@/shared/db";
import { AppError } from "@/shared/http/errors";

const expenseInclude = { splits: true } satisfies Prisma.ExpenseInclude;
type ExpenseWithSplits = Prisma.ExpenseGetPayload<{ include: typeof expenseInclude }>;

/** Đổi dòng khoản chi thành dữ liệu trả về. */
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
    original: originalDto(expense),
  };
}

/** Đổi số tiền gốc (ngoại tệ) đã lưu thành dữ liệu trả về; null khi khoản chi dùng tiền chuyến. */
function originalDto(expense: ExpenseWithSplits): ExpenseDto["original"] {
  if (!expense.originalAmount || !expense.originalCurrency || !expense.exchangeRate) return null;
  const digits = Math.min(foreignCurrencyDigits(expense.originalCurrency) ?? 2, 4);
  return {
    amount: expense.originalAmount.toFixed(digits),
    currency: expense.originalCurrency,
    rate: expense.exchangeRate.toString(),
  };
}

/**
 * Plan 41 L17: kiểm tra số tiền gốc và tỷ giá, và số tiền theo tiền chuyến phải đúng bằng
 * số tiền gốc × tỷ giá (làm tròn theo tiền chuyến). Trả dữ liệu để lưu vào khoản chi.
 */
function originalColumns(original: ForeignAmount, amount: string, currency: string) {
  if (original.currency === currency) {
    throw new AppError({
      code: "INVALID_ORIGINAL_CURRENCY",
      message: "The original currency must differ from the Trip currency.",
      status: 422,
    });
  }
  if (!foreignAmountFits(original.amount, original.currency) || !rateFits(original.rate)) {
    throw new AppError({
      code: "INVALID_AMOUNT",
      message: "Original amount or exchange rate is out of range.",
      status: 422,
    });
  }
  const converted = convertForeignAmount(
    original.amount,
    original.rate,
    currencyPrecision(currency),
  );
  if (
    converted === null ||
    decimalToMinorUnits(converted, currency) !== decimalToMinorUnits(amount, currency)
  ) {
    throw new AppError({
      code: "CONVERSION_MISMATCH",
      message: "Amount must equal the original amount times the exchange rate.",
      status: 422,
    });
  }
  return {
    originalAmount: new Prisma.Decimal(original.amount),
    originalCurrency: original.currency,
    exchangeRate: new Prisma.Decimal(original.rate),
  };
}

const NO_ORIGINAL = { originalAmount: null, originalCurrency: null, exchangeRate: null };

/** Kiểm tra người dùng là thành viên và lấy vai trò. */
async function requireMember(
  transaction: Prisma.TransactionClient,
  actorId: string,
  tripId: string,
): Promise<TripRole> {
  const rows = await transaction.$queryRaw<Array<{ userId: string; role: TripRole }>>`
    SELECT "userId", "role" FROM "TripMember"
    WHERE "tripId" = ${tripId} AND "userId" = ${actorId} FOR SHARE
  `;
  if (!rows.length)
    throw new AppError({
      code: "FORBIDDEN",
      message: "You do not have access to this trip.",
      status: 403,
    });
  return rows[0].role;
}

/**
 * Wave H (plan 37 H-D4): the creator may change or delete an Expense; the trip OWNER may do so
 * only when the creator is no longer a current member. Runs after the actor's TripMember lock, so
 * the creator's row is locked FOR SHARE in the same lock class.
 */
/** Chỉ cho người tạo hoặc chủ chuyến đi sửa khoản chi. */
async function requireExpenseEditor(
  transaction: Prisma.TransactionClient,
  tripId: string,
  actorId: string,
  actorRole: TripRole,
  createdBy: string,
  message: string,
) {
  if (createdBy === actorId) return;
  if (actorRole === TripRole.OWNER) {
    const creator = await transaction.$queryRaw<Array<{ userId: string }>>`
      SELECT "userId" FROM "TripMember"
      WHERE "tripId" = ${tripId} AND "userId" = ${createdBy} FOR SHARE
    `;
    if (!creator.length) return;
  }
  throw new AppError({ code: "NOT_RESOURCE_OWNER", message, status: 403 });
}

/** Kiểm tra người được chia tiền đang là thành viên. */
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

/** Tạo các dòng chia tiền để lưu. */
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

/** Tìm một khoản chi trong chuyến đi. */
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

/** Lấy danh sách khoản chi. */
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

/** Lấy một khoản chi. */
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

/** Tạo khoản chi mới. */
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
    const original = input.original
      ? originalColumns(input.original, input.amount, currency)
      : NO_ORIGINAL;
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
        ...original,
        splits: { create: split.data },
      },
      include: expenseInclude,
    });
    // Plan 40 K3: everyone with a share, except the person who added it.
    await notify(
      transaction,
      split.normalized
        .filter((item) => item.amountMinor > 0n)
        .map((item) => ({
          userId: item.userId,
          type: "EXPENSE_SPLIT_ADDED" as const,
          tripId,
          actorId: userId,
          data: {
            expenseId: expense.id,
            description: notificationSnippet(input.description),
            amount: minorUnitsToDecimalString(item.amountMinor, currency),
            currency,
          },
        })),
    );
    const dto = toDto(expense, currency);
    await recordTripActivity(transaction, {
      tripId,
      actorId: userId,
      type: "EXPENSE_ADDED",
      data: {
        expenseId: expense.id,
        description: activitySnippet(input.description),
        amount: dto.amount,
        currency,
      },
    });
    return dto;
  });
}

/** Sửa khoản chi. */
export async function updateExpense(
  userId: string,
  tripId: string,
  expenseId: string,
  input: UpdateExpenseInput,
): Promise<ExpenseDto> {
  return prisma.$transaction(async (transaction) => {
    await lockActiveActor(transaction, userId);
    const currency = await lockTrip(transaction, tripId);
    const role = await requireMember(transaction, userId, tripId);
    currencyPrecision(currency);
    const current = await findExpense(transaction, tripId, expenseId);
    await requireExpenseEditor(
      transaction,
      tripId,
      userId,
      role,
      current.createdBy,
      "Only the Expense creator may change it.",
    );
    const replacement = input.splits !== undefined;
    const amount = input.amount ?? current.amount.toString();
    const splitType = input.splitType ?? current.splitType;
    const split =
      replacement && input.splits ? splitRows(amount, currency, splitType, input.splits) : null;
    // Plan 41 L17: a new amount typed without an original currency drops the old one.
    const original = input.original
      ? originalColumns(input.original, amount, currency)
      : input.original === null || input.amount !== undefined
        ? NO_ORIGINAL
        : {};
    // Wave H (plan 37 H-D5): only people added by this edit must be current members, so an
    // Expense that still names a former member stays editable.
    const before = new Set([current.paidBy, ...current.splits.map((item) => item.userId)]);
    const added = [
      input.paidBy ?? current.paidBy,
      ...(split
        ? split.normalized.map((item) => item.userId)
        : current.splits.map((item) => item.userId)),
    ].filter((id) => !before.has(id));
    if (added.length) await requireCurrentParticipants(transaction, tripId, added);
    const updated = await transaction.expense.update({
      where: { id: current.id },
      data: {
        ...(input.paidBy !== undefined ? { paidBy: input.paidBy } : {}),
        ...(input.amount !== undefined ? { amount: split?.amount } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.category !== undefined ? { category: input.category } : {}),
        ...(input.splitType !== undefined ? { splitType: input.splitType } : {}),
        ...(input.expenseDate !== undefined ? { expenseDate: new Date(input.expenseDate) } : {}),
        ...original,
        ...(split ? { splits: { deleteMany: {}, create: split.data } } : {}),
      },
      include: expenseInclude,
    });
    return toDto(updated, currency);
  });
}

/** Xóa khoản chi. */
export async function deleteExpense(
  userId: string,
  tripId: string,
  expenseId: string,
): Promise<void> {
  await prisma.$transaction(async (transaction) => {
    await lockActiveActor(transaction, userId);
    const currency = await lockTrip(transaction, tripId);
    const role = await requireMember(transaction, userId, tripId);
    const current = await findExpense(transaction, tripId, expenseId);
    await requireExpenseEditor(
      transaction,
      tripId,
      userId,
      role,
      current.createdBy,
      "Only the Expense creator may delete it.",
    );
    await transaction.expense.delete({ where: { id: current.id } });
    await recordTripActivity(transaction, {
      tripId,
      actorId: userId,
      type: "EXPENSE_DELETED",
      data: {
        description: activitySnippet(current.description),
        amount: toDto(current, currency).amount,
        currency,
      },
    });
  });
}

/** Lấy tên hiển thị của những người liên quan đến chi phí. */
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
  // Wave H (plan 37 H-D3): a referenced non-member is labelled "(left)"; no name stays "Former member".
  const names = Object.fromEntries(
    users.map((user) => [user.id, user.name ? `${user.name} (left)` : "Former member"]),
  );
  for (const member of members)
    names[member.userId] = member.nickname ?? member.user.name ?? "Traveler";
  return names;
}

/** Kiểm tra quyền xem chi phí của chuyến đi. */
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
