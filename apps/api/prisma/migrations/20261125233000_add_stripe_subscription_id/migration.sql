-- Link the customer deployment license to its billing subscription.
ALTER TABLE "Establishment" ADD COLUMN IF NOT EXISTS "stripeSubscriptionId" TEXT;
