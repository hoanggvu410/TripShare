// VietQR (NAPAS 247 "chuyển nhanh đến tài khoản"): an EMVCo merchant-presented QR payload.
// Every field is ID (2 digits) + length (2 digits) + value; the last field 63 is a CRC16 checksum.

/** NAPAS application id and the "transfer to account" service code. */
const NAPAS_GUID = "A000000727";
const SERVICE_TO_ACCOUNT = "QRIBFTTA";
/** Field 62.08 (purpose of transaction) holds at most 25 characters. */
export const VIETQR_MEMO_MAX = 25;

/** Ghép một trường EMVCo: mã, độ dài 2 chữ số, giá trị. */
function field(id: string, value: string): string {
  if (value.length > 99) throw new RangeError(`VietQR field ${id} is too long.`);
  return `${id}${String(value.length).padStart(2, "0")}${value}`;
}

/** Tính CRC16-CCITT (đa thức 0x1021, giá trị đầu 0xFFFF) như chuẩn EMVCo yêu cầu. */
export function crc16Ccitt(text: string): string {
  let crc = 0xffff;
  for (const byte of new TextEncoder().encode(text)) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

/** Làm sạch nội dung chuyển khoản: không dấu, chỉ chữ số và chữ cái, tối đa 25 ký tự. */
export function toVietQrMemo(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[đĐ]/g, "D")
    .replace(/[^0-9A-Za-z ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, VIETQR_MEMO_MAX)
    .trim();
}

/** Tạo chuỗi VietQR chuyển khoản đến một tài khoản, kèm số tiền VND và nội dung nếu có. */
export function buildVietQrPayload({
  bankBin,
  accountNumber,
  amount,
  memo,
}: {
  bankBin: string;
  accountNumber: string;
  /** Whole VND, e.g. "300000". */
  amount?: string;
  memo?: string;
}): string {
  if (!/^\d{6}$/.test(bankBin)) throw new RangeError("VietQR bank BIN must be 6 digits.");
  if (!/^[0-9A-Za-z]{1,19}$/.test(accountNumber))
    throw new RangeError("VietQR account number is invalid.");
  if (amount !== undefined && !/^[1-9]\d{0,12}$/.test(amount))
    throw new RangeError("VietQR amount must be a whole positive number of VND.");
  const cleanMemo = memo ? toVietQrMemo(memo) : "";
  const beneficiary = field("00", bankBin) + field("01", accountNumber);
  const merchant =
    field("00", NAPAS_GUID) + field("01", beneficiary) + field("02", SERVICE_TO_ACCOUNT);
  const body =
    field("00", "01") +
    // 12 = dynamic QR (one payment with an amount), 11 = static (reusable, no amount).
    field("01", amount ? "12" : "11") +
    field("38", merchant) +
    field("53", "704") +
    (amount ? field("54", amount) : "") +
    field("58", "VN") +
    (cleanMemo ? field("62", field("08", cleanMemo)) : "") +
    "6304";
  return body + crc16Ccitt(body);
}
