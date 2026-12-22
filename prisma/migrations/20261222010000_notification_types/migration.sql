-- Plan 41 L4/L8: a new trip poll, and a reminder to pay a suggested transfer.
ALTER TYPE "NotificationType" ADD VALUE 'POLL_CREATED';
ALTER TYPE "NotificationType" ADD VALUE 'PAYMENT_REMINDER';
