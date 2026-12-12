import { describe, expect, it } from "vitest";

import {
  bankAccountSchema,
  findVietQrBank,
  toAccountHolderName,
  VIETQR_BANKS,
} from "@/modules/identity/domain/bank-account";

describe("VIETQR_BANKS", () => {
  it("has unique 6-digit BINs", () => {
    const bins = VIETQR_BANKS.map((bank) => bank.bin);
    expect(new Set(bins).size).toBe(bins.length);
    expect(bins.every((bin) => /^\d{6}$/.test(bin))).toBe(true);
    expect(findVietQrBank("970436")?.shortName).toBe("Vietcombank");
  });
});

describe("bankAccountSchema", () => {
  it("normalizes the account number and the holder name", () => {
    expect(
      bankAccountSchema.parse({
        bankBin: "970436",
        accountNumber: "0011 0012 34567",
        accountName: "  Vũ Việt   Hoàng ",
      }),
    ).toEqual({ bankBin: "970436", accountNumber: "0011001234567", accountName: "VU VIET HOANG" });
    expect(toAccountHolderName("Đặng Thị Ánh")).toBe("DANG THI ANH");
  });

  it("rejects an unknown bank, a short number and extra keys", () => {
    const valid = { bankBin: "970436", accountNumber: "123456", accountName: "MAI" };
    expect(bankAccountSchema.safeParse({ ...valid, bankBin: "123456" }).success).toBe(false);
    expect(bankAccountSchema.safeParse({ ...valid, accountNumber: "12" }).success).toBe(false);
    expect(bankAccountSchema.safeParse({ ...valid, accountName: "Mai 2" }).success).toBe(false);
    expect(bankAccountSchema.safeParse({ ...valid, userId: "x" }).success).toBe(false);
  });
});
