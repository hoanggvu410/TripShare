import { z } from "zod";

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
};

export const createExpenseSchema = z.strictObject({
  ...fields,
  category: fields.category.optional(),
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
  })
  .refine((input) => Object.keys(input).length > 0, "At least one field is required.")
  .refine(
    (input) =>
      !(input.amount !== undefined || input.splitType !== undefined) || input.splits !== undefined,
    "Changing amount or split type requires complete splits.",
  );

export const createSettlementPaymentSchema = z
  .strictObject({
    fromUserId: z.string().min(1),
    toUserId: z.string().min(1),
    amount: decimalText,
  })
  .refine((input) => input.fromUserId !== input.toUserId, "Payer and receiver must differ.");

export type CreateExpenseInput = z.output<typeof createExpenseSchema>;
export type UpdateExpenseInput = z.output<typeof updateExpenseSchema>;
export type CreateSettlementPaymentInput = z.output<typeof createSettlementPaymentSchema>;
