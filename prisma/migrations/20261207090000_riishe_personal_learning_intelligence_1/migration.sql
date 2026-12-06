-- RIISHE-PERSONAL-LEARNING-INTELLIGENCE-1 — verified document→curriculum mapping (additive)
--
-- Scope: exactly ONE new table, `DocumentTopicMapping` — the trustworthy
-- mapping layer connecting an actual learner-owned RIISHE document (or a page/
-- section/label of it) to an actual curriculum concept, with explicit human
-- confirmation and (where the existing permission model allows it) curator
-- verification. Truth states: SUGGESTED (explicitly unverified) /
-- OWNER_CONFIRMED / CURATOR_VERIFIED / REJECTED / REVOKED / STALE.
--
-- Deliberate non-goals:
--   • No columns are added to existing tables; nothing existing is rewritten.
--   • `documentId` is a PLAIN reference (no FK, no cascade) — documents hard-
--     delete, mappings survive as history and go STALE (DOCUMENT_DELETED),
--     exactly the FK-less convention TopicMastery uses for catalogue edits.
--   • No extracted document content is duplicated: mappings carry locators
--     (pages/section/label) and a bounded evidence digest, never text blobs.
--   • Mapping activity is learning context only — it never feeds mastery,
--     Proof-of-Mastery eligibility or the Digital Twin's categories, so this
--     table is independent of every assessment engine.
--   • Single-live-pair uniqueness is enforced through the nullable `activeKey`
--     column (set while SUGGESTED/OWNER_CONFIRMED/CURATOR_VERIFIED, NULL on
--     REJECTED/REVOKED/STALE) so history rows accumulate without ambiguity;
--     no mapping is ever deleted except through the existing learner lifecycle
--     (claim/erase/purge flows).
--
-- Rollback story: mappings are learner-curated context — the table can be
-- dropped without touching any document, evidence or mastery data. Dropping
-- it loses only the mapping history; every mapping is re-creatable through
-- the same explicit confirmation workflow.

-- CreateTable
CREATE TABLE IF NOT EXISTS "DocumentTopicMapping" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "guestId" TEXT NOT NULL,
    "studentId" TEXT,
    "domain" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "documentTitle" TEXT NOT NULL,
    "documentContentHash" TEXT NOT NULL,
    "nodeId" TEXT NOT NULL,
    "targetRefId" TEXT NOT NULL,
    "targetLabel" TEXT NOT NULL,
    "scopeKey" TEXT NOT NULL,
    "scopeLabel" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'SUGGESTED',
    "origin" TEXT NOT NULL,
    "suggestedBy" TEXT,
    "originNote" TEXT,
    "evidenceKind" TEXT NOT NULL,
    "evidencePagesJson" TEXT,
    "evidenceLocator" TEXT,
    "evidenceTextDigest" TEXT,
    "confirmedAt" DATETIME,
    "confirmedByStudentId" TEXT,
    "verifiedAt" DATETIME,
    "verifiedByStudentId" TEXT,
    "rejectedAt" DATETIME,
    "rejectReason" TEXT,
    "revokedAt" DATETIME,
    "revokedReason" TEXT,
    "revokedByStudentId" TEXT,
    "staleReason" TEXT,
    "staleFormerStatus" TEXT,
    "staleCheckedAt" DATETIME,
    "supersedesMappingId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "activeKey" TEXT
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "DocumentTopicMapping_activeKey_key" ON "DocumentTopicMapping"("activeKey");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DocumentTopicMapping_guestId_status_idx" ON "DocumentTopicMapping"("guestId", "status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DocumentTopicMapping_studentId_status_idx" ON "DocumentTopicMapping"("studentId", "status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DocumentTopicMapping_documentId_idx" ON "DocumentTopicMapping"("documentId");
