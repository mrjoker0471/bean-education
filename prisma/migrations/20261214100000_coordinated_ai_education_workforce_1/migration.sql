-- Coordinated AI Education Workforce 1 (CAEW-1) — additive migration.
-- Two new tables only; zero changes to existing tables.

-- One persisted review row per workforce run (validated StudyReviewDTO only).
PRAGMA foreign_keys=OFF;
CREATE TABLE "WorkforceStudyReview" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "guestId" TEXT NOT NULL,
    "studentId" TEXT,
    "domain" TEXT NOT NULL,
    "scopeKey" TEXT NOT NULL,
    "scopeLabel" TEXT NOT NULL,
    "replayKey" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "payloadJson" TEXT NOT NULL,
    "contentHash" TEXT NOT NULL,
    "adapterId" TEXT,
    "modelCallCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
CREATE UNIQUE INDEX "WorkforceStudyReview_replayKey_key" ON "WorkforceStudyReview"("replayKey");
CREATE INDEX "WorkforceStudyReview_guestId_createdAt_idx" ON "WorkforceStudyReview"("guestId", "createdAt");
CREATE INDEX "WorkforceStudyReview_studentId_createdAt_idx" ON "WorkforceStudyReview"("studentId", "createdAt");

-- Append-only workforce audit trail (personal-column precedent).
CREATE TABLE "WorkforceAuditEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "actorRole" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "detail" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "WorkforceAuditEvent_entityType_entityId_idx" ON "WorkforceAuditEvent"("entityType", "entityId");
CREATE INDEX "WorkforceAuditEvent_actorId_createdAt_idx" ON "WorkforceAuditEvent"("actorId", "createdAt");
PRAGMA foreign_keys=ON;
