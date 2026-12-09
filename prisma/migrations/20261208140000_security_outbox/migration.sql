
-- CreateEnum
CREATE TYPE "OutboxStatus" AS ENUM ('PENDING', 'SENT', 'DEAD');

-- CreateTable
CREATE TABLE "security_event_outbox" (
    "id" TEXT NOT NULL,
    "environment" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "sourceIp" TEXT,
    "subject" TEXT,
    "payload" JSONB NOT NULL,
    "status" "OutboxStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lockedUntil" TIMESTAMP(3),
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentAt" TIMESTAMP(3),

    CONSTRAINT "security_event_outbox_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "security_event_outbox_status_nextAttemptAt_idx" ON "security_event_outbox"("status", "nextAttemptAt");

-- CreateIndex
CREATE INDEX "security_event_outbox_action_subject_createdAt_idx" ON "security_event_outbox"("action", "subject", "createdAt");

-- CreateIndex
CREATE INDEX "security_event_outbox_action_sourceIp_createdAt_idx" ON "security_event_outbox"("action", "sourceIp", "createdAt");

-- CreateIndex
CREATE INDEX "security_event_outbox_environment_createdAt_idx" ON "security_event_outbox"("environment", "createdAt");


-- Integrity rules Prisma cannot express.
ALTER TABLE "security_event_outbox" ADD CONSTRAINT "security_event_outbox_attempts_nonneg" CHECK ("attempts" >= 0);
ALTER TABLE "security_event_outbox" ADD CONSTRAINT "security_event_outbox_sent_consistent" CHECK (("status" = 'SENT') = ("sentAt" IS NOT NULL));
ALTER TABLE "security_event_outbox" ADD CONSTRAINT "security_event_outbox_payload_object" CHECK (jsonb_typeof("payload") = 'object');
