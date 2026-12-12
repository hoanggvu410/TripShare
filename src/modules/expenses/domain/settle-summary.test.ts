import { describe, expect, it } from "vitest";

import { buildSettleSummary } from "@/modules/expenses/domain/settle-summary";

describe("buildSettleSummary", () => {
  it("lists each transfer as one line under the heading", () => {
    const names: Record<string, string> = { u1: "Linh", u2: "Mai" };
    expect(
      buildSettleSummary({
        transfers: [
          { fromUserId: "u1", toUserId: "u2", amount: "120000" },
          { fromUserId: "u3", toUserId: "u1", amount: "5000" },
        ],
        nameOf: (id) => names[id] ?? "Former member",
        formatAmount: (amount) => `${amount} ₫`,
        heading: "Who pays whom",
        footer: "From TripShare",
      }),
    ).toBe(
      "Who pays whom\n• Linh → Mai: 120000 ₫\n• Former member → Linh: 5000 ₫\n\nFrom TripShare\n",
    );
  });
});
