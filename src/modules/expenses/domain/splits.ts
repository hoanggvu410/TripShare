import { Prisma } from "@/generated/prisma/client";
import { decimalToMinorUnits, minorUnitsToDecimalString } from "@/modules/expenses/domain/money";
import { AppError } from "@/shared/http/errors";

export type SplitType = "EQUAL" | "PERCENTAGE" | "CUSTOM";
export type SplitInput =
  { userId: string } | { userId: string; percentage: number } | { userId: string; amount: string };

export interface NormalizedSplit {
  userId: string;
  amountMinor: bigint;
  percentage: number | null;
}

/** Báo lỗi cách chia tiền không hợp lệ. */
function invalidSplit(message: string): never {
  throw new AppError({ code: "INVALID_SPLIT", message, status: 422 });
}

/** So sánh hai id người dùng để sắp xếp ổn định. */
function compareUserIds(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

/** Chia khoản chi cho từng người theo kiểu chia. */
export function normalizeSplits(
  type: SplitType,
  amountMinor: bigint,
  currency: string,
  splits: SplitInput[],
): NormalizedSplit[] {
  if (!splits.length) invalidSplit("Choose at least one participant.");
  const ids = splits.map((split) => split.userId);
  if (ids.some((id) => !id) || new Set(ids).size !== ids.length) {
    invalidSplit("Split participants must be distinct users.");
  }
  if (
    splits.some((split) =>
      type === "EQUAL"
        ? "percentage" in split || "amount" in split
        : type === "PERCENTAGE"
          ? !("percentage" in split) || "amount" in split
          : !("amount" in split) || "percentage" in split,
    )
  ) {
    invalidSplit("Split fields do not match the selected type.");
  }
  let normalized: NormalizedSplit[];
  if (type === "EQUAL") {
    const count = BigInt(splits.length);
    const base = amountMinor / count;
    const remainder = amountMinor % count;
    normalized = splits.map((split, index) => ({
      userId: split.userId,
      amountMinor: base + (BigInt(index) < remainder ? 1n : 0n),
      percentage: null,
    }));
  } else if (type === "PERCENTAGE") {
    const percentages = splits.map((split) => {
      if (!("percentage" in split) || !Number.isFinite(split.percentage)) {
        return invalidSplit("Every percentage split needs a finite percentage.");
      }
      const decimal = new Prisma.Decimal(split.percentage.toString());
      if (decimal.lessThan(0) || decimal.greaterThan(100)) {
        return invalidSplit("Percentages must be between 0 and 100.");
      }
      const scale = decimal.decimalPlaces();
      return {
        decimal,
        scale,
        digits: BigInt(decimal.toFixed(scale).replace(".", "")),
      };
    });
    const commonScale = Math.max(...percentages.map((percentage) => percentage.scale));
    const totalPercentage = percentages.reduce(
      (sum, percentage) => sum + percentage.digits * 10n ** BigInt(commonScale - percentage.scale),
      0n,
    );
    if (totalPercentage !== 100n * 10n ** BigInt(commonScale)) {
      invalidSplit("Percentages must total exactly 100.");
    }
    const shares = splits.map((split, index) => {
      const { decimal, digits, scale } = percentages[index];
      const denominator = 100n * 10n ** BigInt(scale);
      const numerator = amountMinor * digits;
      return {
        userId: split.userId,
        amountMinor: numerator / denominator,
        fractionNumerator: numerator % denominator,
        fractionDenominator: denominator,
        percentage: Number(decimal.toString()),
      };
    });
    let remaining = amountMinor - shares.reduce((sum, share) => sum + share.amountMinor, 0n);
    for (const share of [...shares].sort((a, b) => {
      const difference =
        b.fractionNumerator * a.fractionDenominator - a.fractionNumerator * b.fractionDenominator;
      return (difference > 0n ? 1 : difference < 0n ? -1 : 0) || compareUserIds(a.userId, b.userId);
    })) {
      if (remaining === 0n) break;
      share.amountMinor += 1n;
      remaining -= 1n;
    }
    normalized = shares.map(({ userId, amountMinor: value, percentage }) => ({
      userId,
      amountMinor: value,
      percentage,
    }));
  } else {
    normalized = splits.map((split) => {
      if (!("amount" in split)) invalidSplit("Every custom split needs an amount.");
      return {
        userId: split.userId,
        amountMinor: decimalToMinorUnits(split.amount, currency, { allowZero: true }),
        percentage: null,
      };
    });
  }
  if (normalized.reduce((sum, split) => sum + split.amountMinor, 0n) !== amountMinor) {
    invalidSplit("Split amounts must equal the Expense amount.");
  }
  return normalized;
}

/** Đổi số tiền chia thành chuỗi. */
export function splitAmountsAsStrings(splits: NormalizedSplit[], currency: string) {
  return splits.map((split) => ({
    userId: split.userId,
    amount: minorUnitsToDecimalString(split.amountMinor, currency),
    percentage: split.percentage,
  }));
}
