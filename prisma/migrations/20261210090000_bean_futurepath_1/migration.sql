-- BEAN-FUTUREPATH-1 — learner-stated goal trajectories (additive)
--
-- Scope: exactly FOUR new tables. No existing table gains or loses a column,
-- no index on an existing table changes, and no learning-evidence table is
-- touched. FuturePath is a read-only consumer of the existing mastery chain
-- (TopicMastery / AcademicTopicMastery through the twin classifier) — it
-- writes no mastery, proof or evidence rows of its own.
--
-- Integrity contract:
--   • FuturePathGoal carries the learner's OWN stated record (title,
--     motivation, outcome note, optional deadline). Everything in it is
--     learner-stated; nothing is ever inferred. `domain`/`scopeKey` pin the
--     goal to one curriculum scope (exam slug | course slug) or stay null for
--     a stated-only goal with no verified mapping surface (honest, unmapped).
--   • FuturePathRequirement is one learner-stated requirement over a
--     domain-qualified graph node. nodeId/refId are plain references (no FK)
--     so requirements survive catalogue edits and surface honestly as
--     UNRESOLVED instead of breaking. `@@unique([goalId, nodeId])` keeps one
--     requirement per concept per goal.
--   • FuturePathTrajectory stores ONE deterministic, versioned trajectory per
--     change: canonical JSON + sha256 fingerprint (the LearningTwinSnapshot
--     recipe), `version` increments ONLY when the fingerprint genuinely
--     changes, identical recomputation writes NOTHING, learner step controls
--     survive recomputation, and changeSummaryJson records the factual
--     transition. `@@unique([goalId, version])` serializes concurrent
--     reconciliations (the loser converges on P2002 — twin precedent, with a
--     bounded retry). twinSnapshotVersion/twinStateFingerprint anchor the
--     computation to the verified twin snapshot (the Proof twinContext
--     precedent). Rows are fully re-derivable derived state — droppable
--     without loss.
--   • FuturePathGoalEvent is the append-only material-change log (lifecycle
--     transitions, stated edits, requirement add/remove) — never updated,
--     deleted only with the goal/account (established audit-event pattern).
--
-- Privacy: all four tables are dual-ownership learner tables (required
-- `guestId` + nullable `studentId`) and join the established guest-claim,
-- export, account-deletion and guest-purge flows. No teacher, institution or
-- aggregate surface reads them.
--
-- Rollback story: dropping these four tables loses only learner-stated goals
-- and derived trajectory versions — no mastery evidence, no proofs, no
-- attempts; goals are re-statable and trajectories re-derivable.

-- CreateEnum not used: the learning family stores these statuses as plain
-- string columns with server-side validation (TopicMastery.status precedent).

CREATE TABLE "FuturePathGoal" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "guestId" TEXT NOT NULL,
    "studentId" TEXT,
    "title" TEXT NOT NULL,
    "motivation" TEXT,
    "outcomeNote" TEXT,
    "targetDate" DATETIME,
    "domain" TEXT,
    "scopeKey" TEXT,
    "scopeLabel" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "pausedAt" DATETIME,
    "completedAt" DATETIME,
    "archivedAt" DATETIME
);
CREATE INDEX "FuturePathGoal_guestId_status_idx" ON "FuturePathGoal"("guestId", "status");
CREATE INDEX "FuturePathGoal_studentId_status_idx" ON "FuturePathGoal"("studentId", "status");

CREATE TABLE "FuturePathRequirement" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "guestId" TEXT NOT NULL,
    "studentId" TEXT,
    "goalId" TEXT NOT NULL,
    "domain" TEXT NOT NULL,
    "nodeId" TEXT NOT NULL,
    "refId" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'LEARNER_STATED',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "FuturePathRequirement_goalId_nodeId_key" ON "FuturePathRequirement"("goalId", "nodeId");
CREATE INDEX "FuturePathRequirement_guestId_goalId_idx" ON "FuturePathRequirement"("guestId", "goalId");
CREATE INDEX "FuturePathRequirement_studentId_goalId_idx" ON "FuturePathRequirement"("studentId", "goalId");

CREATE TABLE "FuturePathTrajectory" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "guestId" TEXT NOT NULL,
    "studentId" TEXT,
    "goalId" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "stateJson" TEXT NOT NULL,
    "stateFingerprint" TEXT NOT NULL,
    "previousFingerprint" TEXT,
    "changeSummaryJson" TEXT,
    "twinSchemaVersion" INTEGER NOT NULL,
    "twinAlgorithmVersion" INTEGER NOT NULL,
    "twinSnapshotVersion" INTEGER,
    "twinStateFingerprint" TEXT,
    "computedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "FuturePathTrajectory_goalId_version_key" ON "FuturePathTrajectory"("goalId", "version");
CREATE INDEX "FuturePathTrajectory_guestId_goalId_idx" ON "FuturePathTrajectory"("guestId", "goalId");
CREATE INDEX "FuturePathTrajectory_studentId_goalId_idx" ON "FuturePathTrajectory"("studentId", "goalId");

CREATE TABLE "FuturePathGoalEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "guestId" TEXT NOT NULL,
    "studentId" TEXT,
    "goalId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "detailJson" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "FuturePathGoalEvent_goalId_createdAt_idx" ON "FuturePathGoalEvent"("goalId", "createdAt");
CREATE INDEX "FuturePathGoalEvent_guestId_goalId_idx" ON "FuturePathGoalEvent"("guestId", "goalId");
