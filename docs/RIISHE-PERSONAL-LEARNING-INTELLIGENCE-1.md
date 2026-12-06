# RIISHE PERSONAL LEARNING INTELLIGENCE — DEEPENING 1

Milestone id: `riishe-personal-learning-intelligence-1`
Branch: `feat/riishe-personal-learning-intelligence-1`
Base: verified origin/main `8595abce1b3768e409001ab5cb2493effe3187a3` (PROOF-OF-MASTERY-AND-ABILITY-1 fully merged; PRs #94/#95 owner-merged; post-merge main CI verified SUCCESS; zero open PRs; gate PASS).

## 1. Audit findings (recorded before implementation)

Audited against the live merged tree at `8595abce`:

### 1.1 RIISHE document intelligence (what exists)

- **Ingestion**: `POST /api/materials` (`src/app/api/materials/route.ts`) — PDF-only upload, sha256 `contentHash`, per-guest dedupe, quota reserve, durable `RiisheJob` queue, pipeline `processDocument` (`src/lib/riishe/pipeline.ts`, PIPELINE_VERSION 7): extraction → OCR → structure/analysis → merge/verification. Document states: `QUEUED → EXTRACTING → ANALYSING → READY`, plus `NEEDS_OCR`/`FAILED`.
- **Storage**: `StudyDocument` (prisma/schema.prisma:272) carries `guestId` (required owner), `studentId?`, `status`, `contentHash` (sha256 of file bytes), `extractionJson` (per-page text) and `analysisJson` (the `DocumentAnalysisDTO`, including `topics: AnalyzedTopic[]` with names, subtopics, verified 1-based pages). There is NO pages/sections/chunks relational table — page text lives in `extractionJson`; derived structure lives in `analysisJson.structure`; retrieval is the in-memory TF-IDF `SectionIndex` (`src/lib/riishe/index.ts`). **Nothing to duplicate here — the mapping layer must reference pages/sections by locator, never copy content.**
- **Ownership**: every document route scopes by `doc.guestId !== guestId → 404`; session-aware guard `assertLearningOwner(guestId)` (`src/lib/learning/scope.ts:190`) is fail-closed (503 unresolvable / 403 foreign claimant / guest-bearer ok).
- **Deletion**: `DELETE /api/materials/[id]` is a hard delete inside one transaction (attempts' `documentId` nulled, tests/questions/chat turns deleted, row deleted, file unlinked last). No remapping logic exists today.
- **`t:` free-text labels**: `RiisheQuestion.topic` / `StudyDocument.topicLabel` / attempt `perTopicJson` keys `t:<label>` — manufactured at scoring time, deliberately **excluded** from mastery and revision (`src/lib/learning/evidence.ts:29-31`) and quarantined in the graph as `GraphUnmappedDocumentActivityDTO` ("never merged into the graph"). There is no label parser/storage layer and no bridge from a `t:` label to a catalogue concept.
- **Tutor/research/chat**: `src/lib/riishe/tutor.ts` (pure prompt builders), `ai.ts` (server-only z-ai-web-dev-sdk), `explain.ts`/`research.ts`/chat route resolve documents to **page excerpts**, never to curriculum nodes. LLM output is fenced and verified verbatim against page text where claimed.

### 1.2 Curriculum, graph, mastery, twin, proofs (what exists)

- **Node identity grammar** (`src/lib/learning/graph.ts:36-145`): `exam:<exam>[:<stage>[:<subject>[:<unit>[:<topic>]]]]` (2–6 segments, slug-validated) and `academic:<course>:<semester>:<paper>:<unit>:<topic>` (exactly 6 segments; below-course segments are catalogue ids). Builders/parsers are strict inverses. Only TOPIC-depth nodes (exam depth 5, academic depth 5) can be mapping targets.
- **Graph service** (`src/lib/learning/graph-service.ts`): `buildKnowledgeMap(guestId, params, now, viewer?)` builds the domain tree WITH learner state; `buildTopicDetail` shows the exact slug-chain `findFirst` resolution pattern for exam topics and the id-chain + integrity-check pattern for academic topics. The graph never writes mastery.
- **Mastery truth**: `recomputeTopicMastery` / `recomputeAcademicTopicMastery` over SUBMITTED/TIMED_OUT attempts against VERIFIED bank questions; thresholds pinned in `src/lib/learning/mastery-semantics.ts` (MIN_EVIDENCE_QUESTIONS 5, STRONG 80, DEVELOPING 60). Reading, uploading, extraction, RIISHE conversations and AI explanations are never mastery evidence.
- **Digital Twin** (`src/lib/learning/twin*.ts` + `LearningTwinSnapshot`): recompute-then-read; five honest categories; canonical JSON fingerprint; zero-write reproduction.
- **Proof-of-Mastery** (`src/lib/learning/proof*.ts` + `LearningProof`): deterministic eligibility (STRONG band + ≥5 distinct + ≥80% + verified bank + catalogue-resolved); frozen claim + content hash; revocation/supersession; share consent with hashed one-time token; `bean-proof-v1` portable artifact; five routes under `/api/learning/proofs/*`.
- **Lifecycle**: claim (`/api/auth/claim-guest` — 15 `updateMany` where `guestId AND studentId: null`), export (`/api/auth/account/export` — studentId-scoped findMany), account delete (`/api/auth/account/delete` — one interactive transaction), guest purge (`DELETE /api/account` — one array transaction).
- **Conventions**: routes use `dynamic = 'force-dynamic'`, `runtime = 'nodejs'`, `sameOrigin` on mutations, zod validation, `rateLimited`, `Cache-Control: no-store` on private payloads, `{ error }` envelope, additive-only migrations named `YYYYMMDDHHMMSS_<milestone_id>`, registry `docs/api-surface-registry.json` (245 entries at base), CI = migrate deploy + drift gate + lint + tsc + `bun test --isolate` + build.

### 1.3 Missing capability (verified absent)

Repo-wide search found **no** document→curriculum-concept mapping of any kind: no persistence, no state model, no verification workflow, no staleness detection, no UI. The graph deliberately quarantines document activity; nothing connects a learner's actual documents to actual curriculum concepts.

## 2. Architecture decisions

1. **One new learner-owned table** `DocumentTopicMapping` — additive-only migration, dual ownership (`guestId` required + `studentId?`), plain (FK-less) references exactly like `TopicMastery.topicId` and `RiisheStudioActivity.documentId` so a hard document deletion or catalogue edit never cascades history away.
2. **Mapping truth states** (small, unambiguous, documented in the DTO module):
   `SUGGESTED` → `OWNER_CONFIRMED` / `CURATOR_VERIFIED` / `REJECTED`; live states → `REVOKED`; any live state → `STALE` (system-detected only). An owner assertion is never a curator verification: `confirmedByStudentId/confirmedAt` and `verifiedByStudentId/verifiedAt` are separate recorded actors, and no transition path turns a confirmation into a verification.
3. **Suggestions are never verified mappings.** The suggestion engine is deterministic (token overlap between the document's existing RIISHE `analysisJson` topics and the catalogue, reusing the analysis the pipeline already produced — no new LLM call, no new document processing) and every suggestion is born `SUGGESTED` with explicit `origin: 'RIISHE_SUGGESTION'` and an unverified provenance note. Only the explicit owner confirm route or the curator verify route (existing permission model: session student with role `PYQ_CURATOR`/`ADMIN`, per `src/lib/academic.ts isAcademicModerator`) can move a suggestion forward, and each records who and when.
4. **Node resolution reuses the graph**: `parseExamNodeId`/`parseAcademicNodeId` from `graph.ts` + the same catalogue chain queries `graph-service.ts` already uses (topic-level depth enforced). The graph engine itself is untouched; no second graph is built. The scope tree for "concepts without mapped material" comes from the existing `buildKnowledgeMap` (the same source the Knowledge Map, Twin and Proofs use) — one concept universe everywhere.
5. **Staleness anchors**: `documentContentHash` (sha256 at mapping time) + `targetRefId` (resolved catalogue id at mapping time). Detection (pure, deterministic): document missing → `DOCUMENT_DELETED`; hash mismatch → `DOCUMENT_CONTENT_CHANGED`; target unresolvable → `TARGET_UNRESOLVED`; resolved id ≠ stored refId → `TARGET_CHANGED`. Detection runs on list reads (bounded to the returned page), before every lifecycle transition (a stale mapping cannot be confirmed/verified — remap is the remedy), and in the document-deletion transaction. A stale mapping keeps its history: `staleFormerStatus` records the status it held; nothing is silently reinterpreted.
6. **Remapping is supersession, never mutation**: a remap creates a NEW mapping with fresh evidence and fresh anchors (linked via `supersedesMappingId`) and revokes the old live row (`REVOKED`, reason `REMAPPED`) in one transaction; a stale old row stays STALE. Live-pair uniqueness is enforced with the nullable `activeKey` pattern proven by `LearningProof`.
7. **Mastery/evidence semantics untouched**: the mapping layer imports no mastery engine, writes no `TopicMastery`/`AcademicTopicMastery`/`LearningProof` row, adds no threshold, and changes no eligibility rule. Document activity and mapping counts cannot move mastery or proof eligibility (pinned by a dedicated test).
8. **Connected experience, not a dashboard**: the hub (`#/learning`) gains a "Study material mappings" section immediately after Proofs (Knowledge Map → Twin → Proofs → Mappings), and the RIISHE document workspace (`#/riishe/<docId>`) gains a "Curriculum" tab. Same service, same DTOs, same semantics; document↔concept navigation in both directions; honest empty states; existing sections preserved byte-for-byte in their order.
9. **Privacy**: mappings are learner-owned rows behind the established ownership contract (validated guestId + `assertLearningOwner`, fail-closed), `no-store` everywhere, cross-learner isolation by construction (all queries owner-scoped), guest claim/export/deletion/purge integrated at all four lifecycle points. The curator verify route is role-gated and never returns document bytes or another learner's document content — only mapping facts.
10. **Bounded queries everywhere**: list take ≤ 100 with truncation flag; suggestion candidates bounded (≤ 8 created per run); unmapped-concept list bounded (≤ 12 shown, count reported); staleness finalization touches only the fetched page.

## 3. Files

- `prisma/schema.prisma` — model `DocumentTopicMapping` (additive)
- `prisma/migrations/20261207090000_riishe_personal_learning_intelligence_1/migration.sql` — one CREATE TABLE + indexes
- `src/lib/learning/document-mapping-dto.ts` — schema versions, states, DTOs, semantics disclosure
- `src/lib/learning/document-mapping.ts` — pure engine: transitions, staleness, activeKey, deterministic suggestion matching, evidence digest
- `src/lib/learning/document-mapping-service.ts` — DB service: list (staleness finalize), create, suggest, confirm, verify, reject, revoke, remap, document-deletion hook
- `src/app/api/learning/documents/mappings/route.ts` — GET list, POST owner-create
- `src/app/api/learning/documents/mappings/suggest/route.ts` — POST suggestions
- `src/app/api/learning/documents/mappings/[id]/confirm|reject|revoke|remap/route.ts` — owner lifecycle
- `src/app/api/learning/documents/mappings/[id]/verify/route.ts` — curator verification (role-gated)
- `src/components/bean/learning/document-mappings.tsx` — hub section
- `src/components/bean/riishe/document-curriculum-panel.tsx` — workspace panel
- `src/components/bean/views/learning-view.tsx` — mount the new section (after Proofs)
- `src/components/bean/views/riishe-view.tsx` — add the Curriculum tab
- `src/lib/api.ts` — client functions
- `src/app/api/auth/claim-guest/route.ts`, `src/app/api/auth/account/export/route.ts`, `src/app/api/auth/account/delete/route.ts`, `src/app/api/account/route.ts` — lifecycle integration
- `src/app/api/materials/[id]/route.ts` — staleness on document deletion
- Tests: `tests/unit/learning-document-mapping-{core,service,routes,migration}.test.ts`, `tests/unit/learning-mapping-a11y.test.tsx`; updated pins in `learning-compat` + `account-deletion-export`
- Docs: registry entries, ledger entry, roadmap paragraph, QA fixture `scripts/seed-riishe-mapping-qa.ts`

## 4. Testing and evidence

Focused suites cover: state-transition legality (including "AI suggestion cannot become verified automatically"), exam/academic node resolution, rejection/revocation/remapping supersession, staleness after document deletion / content change / target change, cross-learner isolation, private-document authorization, no-mastery-drift and no-proof-eligibility-drift from mapping activity, API ownership/privacy/no-store/CSRF, migration (empty + populated DBs, idempotency), and UI accessibility/mobile pins. Full validation battery: `bun test --isolate`, lint, tsc, production build, migration deploy + drift gate, browser evidence on disposable QA fixtures.

## 5. Publication status (honest, dated 2026-12-07)

Implementation, the complete validation battery and 15 genuine browser screenshots are COMPLETE on the local feature branch (tip `4f85270f89b642556b2968d1df9b831bc3166d58`, 16 commits over verified main `8595abce1b3768e409001ab5cb2493effe3187a3`). PUBLICATION IS BLOCKED: the durable BEAN GitHub authentication facility is NOT PRESENT in this sandbox session (`bean-auth-status`: `/run/secrets/github_app_private_key` absent, no token file, no env credential; `git push --dry-run` fails with `could not read Username for 'https://github.com'` — the fail-closed credential helper correctly refuses and NO credential was invented, imported or stored). This is a genuine loss of the authorization material caused by the sandbox reset, which the standing directive anticipates. The complete work is protected by the durable checkpoint bundle `riishe-personal-learning-intelligence-1-implementation-4f85270.bundle` (sha256 in MANIFEST.txt). Publication completes in one interaction once the secret facility is restored: ordinary fast-forward push → independent ls-remote verification → exactly one PR → CI run-ID verification → dated ledger reconciliation → bundle refresh → branch-health gate PASS.

## 6. Known limitations and extension points

- The deterministic suggestion engine uses the document's existing analysis topics (label matching). A future milestone may add an explicitly-unverified LLM-assisted proposal layer on the same SUGGESTED contract; the invariant (suggestions are never auto-confirmed) would not change.
- Curator verification ships as a role-gated API where the existing permission model allows it (`PYQ_CURATOR`/`ADMIN` via session). A curator review console is a separate, future surface; this milestone deliberately does not add cross-learner listing (privacy by construction).
- Section-level locators reference the analysis structure (`analysis-topic:<id>` / toc entries); a deeper chunk-level provenance layer can extend `evidenceLocator` without schema change.
