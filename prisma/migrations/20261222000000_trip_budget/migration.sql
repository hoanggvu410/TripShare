-- Plan 41 L1: optional trip budget in the trip currency.
ALTER TABLE "Trip" ADD COLUMN "budgetAmount" DECIMAL(20,4);

ALTER TABLE "Trip" ADD CONSTRAINT "Trip_budgetAmount_positive"
  CHECK ("budgetAmount" IS NULL OR "budgetAmount" > 0);
