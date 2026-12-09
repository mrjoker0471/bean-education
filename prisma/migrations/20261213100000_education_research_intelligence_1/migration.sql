-- EDUCATION-RESEARCH-INTELLIGENCE-1 — governed research audit trail (additive)
--
-- Scope: exactly ONE new table, `ResearchAuditEvent`. The research computation
-- itself persists NOTHING: aggregates are computed on demand over live consent
-- rows and the EXISTING claim-linked mastery tables, so there is no research
-- snapshot, no second copy of the learning graph, and no historical aggregate
-- to retain. The only durable new state is the append-only audit trail for:
--   • the learner's purpose-specific research consent actions (the new
--     ConsentRecord purpose RESEARCH_LEARNING_EVIDENCE_SHARE — consent rows
--     themselves live in the existing ConsentRecord table, no schema change
--     needed there because the purpose field is free-form by design), and
--   • every research-insight output access by a BEAN administrator.
--
-- Deliberate non-goals:
--   • No columns are added to existing tables; nothing existing is rewritten.
--   • No per-learner research data is stored anywhere: `detail` never contains
--     learner identity, only question ids and cohort-size disclosures.
--   • No guest-bound research state: guests cannot consent and never
--     contribute, so nothing here is needed in the claim or purge flows.
--
-- Rollback story: the table can be dropped without touching any evidence,
-- mastery, consent or credential table. Dropping it loses only the audit
-- history, which is governance metadata, not learner evidence.

-- CreateTable
CREATE TABLE IF NOT EXISTS "ResearchAuditEvent" (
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
CREATE INDEX IF NOT EXISTS "ResearchAuditEvent_entityType_entityId_idx" ON "ResearchAuditEvent"("entityType", "entityId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ResearchAuditEvent_actorId_createdAt_idx" ON "ResearchAuditEvent"("actorId", "createdAt");
