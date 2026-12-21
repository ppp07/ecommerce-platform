-- Account disable capability (Day 38). Additive: every existing account becomes ACTIVE, nothing is deleted or rewritten.
ALTER TABLE "users" ADD COLUMN "status" TEXT NOT NULL DEFAULT 'ACTIVE';
ALTER TABLE "users" ADD COLUMN "disabledAt" TIMESTAMP(3);
ALTER TABLE "users" ADD COLUMN "disabledReason" TEXT;

ALTER TABLE "users" ADD CONSTRAINT "users_status_valid" CHECK ("status" IN ('ACTIVE', 'DISABLED'));
-- A disabled account always records when it was disabled, and an active one never carries the markers.
ALTER TABLE "users" ADD CONSTRAINT "users_disabled_markers" CHECK (
  ("status" = 'DISABLED' AND "disabledAt" IS NOT NULL) OR ("status" = 'ACTIVE' AND "disabledAt" IS NULL AND "disabledReason" IS NULL)
);
CREATE INDEX "users_role_status_idx" ON "users"("role", "status");
