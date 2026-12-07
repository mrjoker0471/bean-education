-- TEACHER-INTELLIGENCE-STUDIO-1 — consent-gated aggregate class evidence (additive)
--
-- Scope: exactly THREE new tables. No existing table gains or loses a column,
-- no index on an existing table changes, and no learning-evidence table is
-- touched. The aggregation reads `studentId`-stamped mastery rows through the
-- existing `@@index([studentId, status])` indexes, which already exist on
-- TopicMastery, AcademicTopicMastery and SimulationRun — nothing to add.
--
-- Integrity contract:
--   • ClassroomEvidenceSnapshot stores AGGREGATE counts and distributions for
--     one class per product-timezone day (unique per (classSessionId, dayKey)).
--     A teacher payload can never contain a per-learner row or identifier —
--     the aggregate shape is pinned by tests. Rows are written on read ONLY
--     when the recomputed fingerprint genuinely changes (the twin precedent).
--   • ClassroomReteachItem is the teacher's own intervention plan for one
--     class: topics enter ONLY from the evidence-backed priority list; the
--     catalogue reference is FK-less so catalogue edits never orphan the plan;
--     PLANNED → COMPLETED | DISMISSED; dismissal persists (teacher-controlled
--     workflow), it never deletes evidence.
--   • TeacherIntelAuditEvent records meaningful access and administrative
--     actions (class-evidence access, consent grant/withdraw, plan mutations)
--     as append-only rows per the established audit-event pattern; rows are
--     never updated and are removed only with the actor's account deletion.
--   • Consent gating lives in ConsentRecord (existing table, new purpose
--     CLASSROOM_LEARNING_EVIDENCE_SHARE) — no schema change was required for
--     consent because the purpose field is free-form by design.
--   • Class deletion cascades snapshots and plan items via ClassSession.
--
-- Rollback story: dropping these three tables loses only snapshots (re-derivable),
-- plan items (teacher-authored), and audit history — no learner evidence,
-- mastery state or curriculum data depends on them.

-- CreateTable
CREATE TABLE "ClassroomEvidenceSnapshot" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "classSessionId" TEXT NOT NULL,
    "dayKey" TEXT NOT NULL,
    "coverageJson" TEXT NOT NULL,
    "topicJson" TEXT NOT NULL,
    "activityJson" TEXT NOT NULL,
    "simulationJson" TEXT,
    "fingerprint" TEXT NOT NULL,
    "computedAt" DATETIME NOT NULL,
    CONSTRAINT "ClassroomEvidenceSnapshot_classSessionId_fkey" FOREIGN KEY ("classSessionId") REFERENCES "ClassSession" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ClassroomReteachItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "classSessionId" TEXT NOT NULL,
    "teacherStudentId" TEXT NOT NULL,
    "domain" TEXT NOT NULL,
    "topicRefId" TEXT NOT NULL,
    "topicLabel" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "note" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PLANNED',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "completedAt" DATETIME,
    CONSTRAINT "ClassroomReteachItem_classSessionId_fkey" FOREIGN KEY ("classSessionId") REFERENCES "ClassSession" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "TeacherIntelAuditEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "actorRole" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "detail" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE UNIQUE INDEX "ClassroomEvidenceSnapshot_classSessionId_dayKey_key" ON "ClassroomEvidenceSnapshot"("classSessionId", "dayKey");

-- CreateIndex
CREATE INDEX "ClassroomEvidenceSnapshot_classSessionId_computedAt_idx" ON "ClassroomEvidenceSnapshot"("classSessionId", "computedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ClassroomReteachItem_classSessionId_domain_topicRefId_key" ON "ClassroomReteachItem"("classSessionId", "domain", "topicRefId");

-- CreateIndex
CREATE INDEX "ClassroomReteachItem_teacherStudentId_status_idx" ON "ClassroomReteachItem"("teacherStudentId", "status");

-- CreateIndex
CREATE INDEX "TeacherIntelAuditEvent_entityType_entityId_idx" ON "TeacherIntelAuditEvent"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "TeacherIntelAuditEvent_actorId_createdAt_idx" ON "TeacherIntelAuditEvent"("actorId", "createdAt");
