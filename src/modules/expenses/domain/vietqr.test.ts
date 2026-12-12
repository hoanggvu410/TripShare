import { describe, expect, it } from "vitest";

import { buildVietQrPayload, crc16Ccitt, toVietQrMemo } from "@/modules/expenses/domain/vietqr";

/** Tách chuỗi EMVCo thành các cặp mã → giá trị. */
function parseTlv(text: string): Record<string, string> {
  const fields: Record<string, string> = {};
  let index = 0;
  while (index < text.length) {
    const id = text.slice(index, index + 2);
    const length = Number(text.slice(index + 2, index + 4));
    fields[id] = text.slice(index + 4, index + 4 + length);
    index += 4 + length;
  }
  return fields;
}

describe("crc16Ccitt", () => {
  it("matches the CRC-16/CCITT-FALSE check value", () => {
    expect(crc16Ccitt("123456789")).toBe("29B1");
  });
});

describe("toVietQrMemo", () => {
  it("drops accents and symbols and keeps 25 characters", () => {
    expect(toVietQrMemo("TripShare Đặng Thị Ánh!")).toBe("TripShare Dang Thi Anh");
    expect(toVietQrMemo("TripShare Nguyễn Hoàng Phương Linh")).toBe("TripShare Nguyen Hoang Ph");
  });
});

describe("buildVietQrPayload", () => {
  it("builds a dynamic NAPAS transfer with amount, note and a valid checksum", () => {
    const payload = buildVietQrPayload({
      bankBin: "970436",
      accountNumber: "0011001234567",
      amount: "300000",
      memo: "TripShare Mai",
    });
    const fields = parseTlv(payload);
    expect(fields["00"]).toBe("01");
    expect(fields["01"]).toBe("12");
    expect(parseTlv(fields["38"])).toEqual({
      "00": "A000000727",
      "01": "0006970436" + "0113" + "0011001234567",
      "02": "QRIBFTTA",
    });
    expect(parseTlv(parseTlv(fields["38"])["01"])).toEqual({
      "00": "970436",
      "01": "0011001234567",
    });
    expect(fields["53"]).toBe("704");
    expect(fields["54"]).toBe("300000");
    expect(fields["58"]).toBe("VN");
    expect(parseTlv(fields["62"])).toEqual({ "08": "TripShare Mai" });
    expect(payload.slice(-8, -4)).toBe("6304");
    expect(payload.slice(-4)).toBe(crc16Ccitt(payload.slice(0, -4)));
  });

  it("is static without an amount and omits the note when empty", () => {
    const fields = parseTlv(buildVietQrPayload({ bankBin: "970422", accountNumber: "123456" }));
    expect(fields["01"]).toBe("11");
    expect(fields["54"]).toBeUndefined();
    expect(fields["62"]).toBeUndefined();
  });

  it("rejects a bad BIN, account number or amount", () => {
    expect(() => buildVietQrPayload({ bankBin: "97043", accountNumber: "1" })).toThrow(RangeError);
    expect(() => buildVietQrPayload({ bankBin: "970436", accountNumber: "12-34" })).toThrow(
      RangeError,
    );
    expect(() =>
      buildVietQrPayload({ bankBin: "970436", accountNumber: "1234", amount: "10.5" }),
    ).toThrow(RangeError);
  });
});
