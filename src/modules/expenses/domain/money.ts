import { Prisma } from "@/generated/prisma/client";
import { AppError } from "@/shared/http/errors";

const PRECISION = { VND: 0, JPY: 0, USD: 2, EUR: 2 } as const;
const MAX_DECIMAL = new Prisma.Decimal("9999999999999999.9999");
const DECIMAL_INPUT = /^(?:0|[1-9]\d*)(?:\.\d+)?$/;

/** Lấy số chữ số thập phân của loại tiền. */
export function currencyPrecision(currency: string): number {
  const precision = PRECISION[currency as keyof typeof PRECISION];
  if (precision === undefined) {
    throw new AppError({
      code: "UNSUPPORTED_EXPENSE_CURRENCY",
      message: "Expenses are not supported for this Trip currency.",
      status: 422,
    });
  }
  return precision;
}

/** Đổi chuỗi số tiền thành đơn vị nhỏ nhất (số nguyên). */
export function decimalToMinorUnits(
  value: string,
  currency: string,
  { allowZero = false }: { allowZero?: boolean } = {},
): bigint {
  const precision = currencyPrecision(currency);
  if (!DECIMAL_INPUT.test(value)) {
    throw new AppError({ code: "INVALID_AMOUNT", message: "Use a decimal amount.", status: 422 });
  }
  const decimal = new Prisma.Decimal(value);
  const scaled = decimal.mul(new Prisma.Decimal(10).pow(precision));
  if (decimal.greaterThan(MAX_DECIMAL) || (!allowZero && decimal.isZero()) || !scaled.isInteger()) {
    throw new AppError({
      code: "INVALID_AMOUNT",
      message: "Amount is out of range or has unsupported currency precision.",
      status: 422,
    });
  }
  return BigInt(scaled.toFixed(0));
}

/** Đổi đơn vị nhỏ nhất thành chuỗi số thập phân. */
export function minorUnitsToDecimalString(value: bigint, currency: string): string {
  const precision = currencyPrecision(currency);
  const negative = value < 0n;
  const digits = (negative ? -value : value).toString().padStart(precision + 1, "0");
  const result =
    precision === 0 ? digits : `${digits.slice(0, -precision)}.${digits.slice(-precision)}`;
  return negative ? `-${result}` : result;
}

/** Đổi đơn vị nhỏ nhất thành kiểu Decimal. */
export function minorUnitsToDecimal(value: bigint, currency: string): Prisma.Decimal {
  return new Prisma.Decimal(minorUnitsToDecimalString(value, currency));
}
