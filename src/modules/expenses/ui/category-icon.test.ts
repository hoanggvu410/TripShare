import { BedDouble, Bus, Receipt, ShoppingBag, Ticket, UtensilsCrossed } from "lucide-react";
import { describe, expect, it } from "vitest";

import { expenseCategoryIcon } from "@/modules/expenses/ui/category-icon";

describe("expenseCategoryIcon", () => {
  it("maps the standard categories regardless of case and spacing", () => {
    expect(expenseCategoryIcon("Accommodation")).toBe(BedDouble);
    expect(expenseCategoryIcon(" transport ")).toBe(Bus);
    expect(expenseCategoryIcon("FOOD")).toBe(UtensilsCrossed);
    expect(expenseCategoryIcon("Activities")).toBe(Ticket);
    expect(expenseCategoryIcon("Shopping")).toBe(ShoppingBag);
  });

  it("falls back to a receipt for missing or custom categories", () => {
    expect(expenseCategoryIcon(undefined)).toBe(Receipt);
    expect(expenseCategoryIcon(null)).toBe(Receipt);
    expect(expenseCategoryIcon("Tiền xăng")).toBe(Receipt);
  });
});
