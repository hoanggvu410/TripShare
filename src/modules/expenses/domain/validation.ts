import { z } from "zod";

import { foreignAmountSchema, paidInSchema } from "@/modules/expenses/domain/foreign-amount";

const decimalText = z.string().regex(/^(?:0|[1-9]\d*)(?:\.\d+)?$/);

const splitSchema = z.union([
  z.strictObject({ userId: z.string().min(1) }),
  z.strictObject({ userId: z.string().min(1), percentage: z.number().finite() }),
  z.strictObject({ userId: z.string().min(1), amount: decimalText }),
]);

const fields = {
  paidBy: z.string().min(1),
  amount: decimalText,
  description: z.string().trim().min(1).max(2_000),
  category: z.string().trim().max(100).nullable(),
  splitType: z.enum(["EQUAL", "PERCENTAGE", "CUSTOM"]),
  expenseDate: z.iso.datetime({ offset: true }),
  splits: z.array(splitSchema).min(1),
  // Plan 41 L17: paid in another currency; `amount` must equal the converted value.
  original: foreignAmountSchema.nullable(),
};

export const createExpenseSchema = z.strictObject({
  ...fields,
  category: fields.category.optional(),
  original: fields.original.optional(),
});

export const updateExpenseSchema = z
  .strictObject({
    paidBy: fields.paidBy.optional(),
    amount: fields.amount.optional(),
    description: fields.description.optional(),
    category: fields.category.optional(),
    splitType: fields.splitType.optional(),
    expenseDate: fields.expenseDate.optional(),
    splits: fields.splits.optional(),
    original: fields.original.optional(),
  })
  .refine((input) => Object.keys(input).length > 0, "At least one field is required.")
  .refine(
    (input) =>
      !(input.amount !== undefined || input.splitType !== undefined) || input.splits !== undefined,
    "Changing amount or split type requires complete splits.",
  )
  .refine(
    (input) => !input.original || input.amount !== undefined,
    "Setting an original currency requires the converted amount.",
  );

export const createSettlementPaymentSchema = z
  .strictObject({
    fromUserId: z.string().min(1),
    toUserId: z.string().min(1),
    amount: decimalText,
    /** Optional: what was actually handed over, in another currency (for the record only). */
    original: paidInSchema.nullable().optional(),
  })
  .refine((input) => input.fromUserId !== input.toUserId, "Payer and receiver must differ.");

export type CreateExpenseInput = z.output<typeof createExpenseSchema>;
export type UpdateExpenseInput = z.output<typeof updateExpenseSchema>;
export type CreateSettlementPaymentInput = z.output<typeof createSettlementPaymentSchema>;
