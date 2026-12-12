import "server-only";

import type { BankAccountDto, BankAccountInput } from "@/modules/identity/domain/bank-account";
import { prisma } from "@/shared/db";

/** Đổi ba cột ngân hàng của User thành dữ liệu trả về; thiếu một cột thì coi như chưa có. */
export function toBankAccountDto(row: {
  bankBin: string | null;
  bankAccountNumber: string | null;
  bankAccountName: string | null;
}): BankAccountDto | null {
  if (!row.bankBin || !row.bankAccountNumber || !row.bankAccountName) return null;
  return {
    bankBin: row.bankBin,
    accountNumber: row.bankAccountNumber,
    accountName: row.bankAccountName,
  };
}

/** Đọc tài khoản nhận tiền của chính người dùng. */
export async function getOwnBankAccount(userId: string): Promise<BankAccountDto | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { bankBin: true, bankAccountNumber: true, bankAccountName: true },
  });
  return user ? toBankAccountDto(user) : null;
}

/** Lưu (hoặc xóa khi `input` là null) tài khoản nhận tiền của chính người dùng. */
export async function saveOwnBankAccount(
  userId: string,
  input: BankAccountInput | null,
): Promise<BankAccountDto | null> {
  const user = await prisma.user.update({
    where: { id: userId },
    data: {
      bankBin: input?.bankBin ?? null,
      bankAccountNumber: input?.accountNumber ?? null,
      bankAccountName: input?.accountName ?? null,
    },
    select: { bankBin: true, bankAccountNumber: true, bankAccountName: true },
  });
  return toBankAccountDto(user);
}
