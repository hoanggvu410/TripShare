// Settle-up summary (2026-12-13): the suggested transfers as text for the group chat.
import type { SettlementDto } from "@/modules/expenses/domain/dto";

export interface SettleSummaryInput {
  transfers: SettlementDto["transfers"];
  nameOf: (userId: string) => string;
  formatAmount: (amount: string) => string;
  heading: string;
  /** Optional last line, e.g. who has a VietQR account saved. */
  footer?: string;
}

/** Tạo tóm tắt ai trả cho ai để dán vào nhóm chat. */
export function buildSettleSummary(input: SettleSummaryInput): string {
  const lines = [
    input.heading,
    ...input.transfers.map(
      (transfer) =>
        `• ${input.nameOf(transfer.fromUserId)} → ${input.nameOf(transfer.toUserId)}: ${input.formatAmount(transfer.amount)}`,
    ),
  ];
  if (input.footer) lines.push("", input.footer);
  return `${lines.join("\n")}\n`;
}
