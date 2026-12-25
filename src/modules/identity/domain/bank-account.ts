import { z } from "zod";

/** A bank or wallet a VietQR transfer can be sent to: NAPAS BIN and the short name people know. */
export interface VietQrBank {
  bin: string;
  shortName: string;
  name: string;
}

/**
 * Banks with `transferSupported: 1` in https://api.vietqr.io/v2/banks (read 2026-12-26), most used
 * first. Static so the profile form and the QR never call a third party.
 */
export const VIETQR_BANKS: readonly VietQrBank[] = [
  { bin: "970436", shortName: "Vietcombank", name: "Ngân hàng TMCP Ngoại Thương Việt Nam" },
  { bin: "970415", shortName: "VietinBank", name: "Ngân hàng TMCP Công thương Việt Nam" },
  { bin: "970418", shortName: "BIDV", name: "Ngân hàng TMCP Đầu tư và Phát triển Việt Nam" },
  {
    bin: "970405",
    shortName: "Agribank",
    name: "Ngân hàng Nông nghiệp và Phát triển Nông thôn Việt Nam",
  },
  { bin: "970422", shortName: "MBBank", name: "Ngân hàng TMCP Quân đội" },
  { bin: "970407", shortName: "Techcombank", name: "Ngân hàng TMCP Kỹ thương Việt Nam" },
  { bin: "970416", shortName: "ACB", name: "Ngân hàng TMCP Á Châu" },
  { bin: "970432", shortName: "VPBank", name: "Ngân hàng TMCP Việt Nam Thịnh Vượng" },
  { bin: "970423", shortName: "TPBank", name: "Ngân hàng TMCP Tiên Phong" },
  { bin: "970403", shortName: "Sacombank", name: "Ngân hàng TMCP Sài Gòn Thương Tín" },
  {
    bin: "970437",
    shortName: "HDBank",
    name: "Ngân hàng TMCP Phát triển Thành phố Hồ Chí Minh",
  },
  { bin: "970441", shortName: "VIB", name: "Ngân hàng TMCP Quốc tế Việt Nam" },
  { bin: "970443", shortName: "SHB", name: "Ngân hàng TMCP Sài Gòn - Hà Nội" },
  { bin: "970448", shortName: "OCB", name: "Ngân hàng TMCP Phương Đông" },
  { bin: "970426", shortName: "MSB", name: "Ngân hàng TMCP Hàng Hải" },
  { bin: "970431", shortName: "Eximbank", name: "Ngân hàng TMCP Xuất Nhập khẩu Việt Nam" },
  { bin: "970440", shortName: "SeABank", name: "Ngân hàng TMCP Đông Nam Á" },
  { bin: "970449", shortName: "LPBank", name: "Ngân hàng TMCP Lộc Phát Việt Nam" },
  { bin: "970454", shortName: "VietCapitalBank", name: "Ngân hàng TMCP Bản Việt" },
  { bin: "970429", shortName: "SCB", name: "Ngân hàng TMCP Sài Gòn" },
  { bin: "546034", shortName: "CAKE", name: "Ngân hàng số CAKE by VPBank" },
  { bin: "546035", shortName: "Ubank", name: "Ngân hàng số Ubank by VPBank" },
  { bin: "963388", shortName: "Timo", name: "Ngân hàng số Timo by Ban Viet Bank" },
  { bin: "971025", shortName: "MoMo", name: "CTCP Dịch Vụ Di Động Trực Tuyến" },
  { bin: "971022", shortName: "BaoKim", name: "Công ty Cổ phần Thương mại Điện tử Bảo Kim" },
  { bin: "971032", shortName: "MVAS", name: "Trung tâm Dịch vụ số Mobifone" },
  { bin: "971101", shortName: "ZaloPay", name: "Ví điện tử ZaloPay" },
  { bin: "970400", shortName: "SaigonBank", name: "Ngân hàng TMCP Sài Gòn Công Thương" },
  { bin: "970409", shortName: "BacABank", name: "Ngân hàng TMCP Bắc Á" },
  { bin: "970412", shortName: "PVcomBank", name: "Ngân hàng TMCP Đại Chúng Việt Nam" },
  { bin: "971133", shortName: "PVcomBank Pay", name: "Ngân hàng số PVcomBank" },
  { bin: "970414", shortName: "MBV", name: "Ngân hàng TNHH MTV Việt Nam Hiện Đại" },
  { bin: "970419", shortName: "NCB", name: "Ngân hàng TMCP Quốc Dân" },
  { bin: "970424", shortName: "ShinhanBank", name: "Ngân hàng TNHH MTV Shinhan Việt Nam" },
  { bin: "970425", shortName: "ABBANK", name: "Ngân hàng TMCP An Bình" },
  { bin: "970427", shortName: "VietABank", name: "Ngân hàng TMCP Việt Á" },
  { bin: "970428", shortName: "NamABank", name: "Ngân hàng TMCP Nam Á" },
  { bin: "970430", shortName: "PGBank", name: "Ngân hàng TMCP Thịnh vượng và Phát triển" },
  { bin: "970433", shortName: "VietBank", name: "Ngân hàng TMCP Việt Nam Thương Tín" },
  { bin: "970438", shortName: "BaoVietBank", name: "Ngân hàng TMCP Bảo Việt" },
  { bin: "970446", shortName: "COOPBANK", name: "Ngân hàng Hợp tác xã Việt Nam" },
  { bin: "970452", shortName: "KienLongBank", name: "Ngân hàng TMCP Kiên Long" },
  { bin: "668888", shortName: "KBank", name: "Ngân hàng Đại chúng TNHH Kasikornbank" },
  { bin: "970434", shortName: "IndovinaBank", name: "Ngân hàng TNHH Indovina" },
  { bin: "970444", shortName: "CBBank", name: "Ngân hàng TM TNHH MTV Ngoại thương Công nghệ số" },
  { bin: "422589", shortName: "CIMB", name: "Ngân hàng TNHH MTV CIMB Việt Nam" },
  { bin: "970457", shortName: "Woori", name: "Ngân hàng TNHH MTV Woori Việt Nam" },
  { bin: "970462", shortName: "KookminHN", name: "Ngân hàng Kookmin - Chi nhánh Hà Nội" },
  {
    bin: "970463",
    shortName: "KookminHCM",
    name: "Ngân hàng Kookmin - Chi nhánh Thành phố Hồ Chí Minh",
  },
];

/** Tìm ngân hàng theo mã BIN. */
export function findVietQrBank(bin: string): VietQrBank | undefined {
  return VIETQR_BANKS.find((bank) => bank.bin === bin);
}

/** Bỏ dấu tiếng Việt và viết hoa, như tên chủ tài khoản trong app ngân hàng. */
export function toAccountHolderName(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[đĐ]/g, "D")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();
}

/** The payee account a user saves in their profile. */
export const bankAccountSchema = z
  .object({
    bankBin: z
      .string()
      .refine((bin) => Boolean(findVietQrBank(bin)), { message: "Choose a supported bank." }),
    accountNumber: z
      .string()
      .transform((value) => value.replace(/\s+/g, ""))
      .pipe(z.string().regex(/^[0-9A-Za-z]{4,19}$/, "4–19 letters or digits.")),
    accountName: z
      .string()
      .transform(toAccountHolderName)
      .pipe(
        z
          .string()
          .min(2)
          .max(50)
          .regex(/^[A-Z ]+$/, "Letters only."),
      ),
  })
  .strict();

export type BankAccountInput = z.infer<typeof bankAccountSchema>;

/** A saved payee account as the API returns it. */
export interface BankAccountDto {
  bankBin: string;
  accountNumber: string;
  accountName: string;
}
