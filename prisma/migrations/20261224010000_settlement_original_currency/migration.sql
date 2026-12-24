-- A settlement payment paid in another currency keeps what was actually handed over. "amount"
-- stays the full suggested transfer in the trip currency, so balances do not change.
ALTER TABLE "SettlementPayment" ADD COLUMN "originalAmount" DECIMAL(20,4);
ALTER TABLE "SettlementPayment" ADD COLUMN "originalCurrency" VARCHAR(3);

-- Both or neither; explicit IS NOT NULL so a half-filled row cannot pass as NULL.
ALTER TABLE "SettlementPayment" ADD CONSTRAINT "SettlementPayment_original_valid"
  CHECK (
    ("originalAmount" IS NULL AND "originalCurrency" IS NULL)
    OR (
      "originalAmount" IS NOT NULL
      AND "originalCurrency" IS NOT NULL
      AND "originalAmount" > 0
      AND "originalCurrency" ~ '^[A-Z]{3}$'
    )
  );
