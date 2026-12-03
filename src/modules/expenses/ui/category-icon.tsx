import {
  BedDouble,
  Bus,
  Receipt,
  ShoppingBag,
  Ticket,
  UtensilsCrossed,
  type LucideIcon,
} from "lucide-react";

const categoryIcons: Record<string, LucideIcon> = {
  accommodation: BedDouble,
  transport: Bus,
  food: UtensilsCrossed,
  activities: Ticket,
  shopping: ShoppingBag,
};

/** Icon for an expense category; free-text categories fall back to a receipt. */
/** Chọn biểu tượng cho loại chi phí. */
export function expenseCategoryIcon(category: string | null | undefined): LucideIcon {
  return categoryIcons[category?.trim().toLowerCase() ?? ""] ?? Receipt;
}
