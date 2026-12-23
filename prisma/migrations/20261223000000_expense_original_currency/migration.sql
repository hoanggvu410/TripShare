-- Plan 41 L17: an Expense paid in another currency keeps the amount, currency and rate it was
-- entered with. "amount" stays in the trip currency, so splits and settlement do not change.
ALTER TABLE "Expense" ADD COLUMN "originalAmount" DECIMAL(20,4);
ALTER TABLE "Expense" ADD COLUMN "originalCurrency" VARCHAR(3);
ALTER TABLE "Expense" ADD COLUMN "exchangeRate" DECIMAL(30,14);

ALTER TABLE "Expense" ADD CONSTRAINT "Expense_original_all_or_none"
  CHECK (
    ("originalAmount" IS NULL AND "originalCurrency" IS NULL AND "exchangeRate" IS NULL)
    OR ("originalAmount" IS NOT NULL AND "originalCurrency" IS NOT NULL AND "exchangeRate" IS NOT NULL)
  );

ALTER TABLE "Expense" ADD CONSTRAINT "Expense_original_valid"
  CHECK (
    "originalAmount" IS NULL
    OR ("originalAmount" > 0 AND "exchangeRate" > 0 AND "originalCurrency" ~ '^[A-Z]{3}$')
  );
