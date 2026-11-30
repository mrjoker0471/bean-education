# bean-education
An AI-powered learning ecosystem for every student. BEAN Education brings personalised learning, Riishe AI tutoring, deep research, document intelligence, practice, live classes, teacher opportunities, and student collaboration together in one platform.

## Repository

`mrjoker0471/bean-education` — branch `main`. This repository is the automatic source-control and backup destination for every completed development milestone; the development environment pushes verified work automatically (no manual uploads, no repeated authentication).

## Product status

| Area | Status |
|---|---|
| Exam catalogue + bank practice/revision tests, progress | Working (guest mode) |
| Locked topic practice — masked topic identity during active topic tests, mandatory server-validated 30/60/90/120-minute custom practice timing, topic context restored after submission, official exam timing/scoring untouched | Merged via PR #58, merge `0c154f6` (EXAM-LOCK-1) |
| Riishe document intelligence (upload → analysis → AI tests → explanations → chat) | Working (+ real OCR for scanned pages, English/Tamil) |
| Student accounts (email/password, guest migration, export, deletion) | Working (Phase 2A) |
| Onboarding, learning profile, student dashboard, My Learning workspace, goals & planning | Working (Phase 2B) |
| Roles (STUDENT / PYQ_CURATOR / ADMIN) + PYQ curation studio (import → review → verified, provenance, audit trail, coverage intelligence) | Working (Phase 2B; bank honestly zero-PYQ until a reviewed import) |
| Academic courses — institution-style course → semester → paper → unit → topic catalogue with its own verified question bank, official-paper practice (paper's own authoritative timing/marking), locked topic practice (EXAM-LOCK-1 presets), and curator import/review/coverage in the PYQ Studio Academic tab (`#/academic`) | Working (ACADEMIC-CATALOG-1; additive — `Question.examId` FK untouched, catalogue honestly empty until curated imports; private courses stay private, publication is curator-authorised) |
| Durable AI job queue + hourly quotas | Working (Phase 2A) |
| PYQ ingestion rules (validation, dedupe, review gating) | Working (Phase 2A foundation, curator-gated in 2B) |
| On-device AI (browser inference) | Capability detection + consent-gated adapter (foundation) |
| BEAN Teach — teacher marketplace foundation (apply → admin approval → classes → free bookings) | Working (Phase 4A, merged; free pilot — planned price is metadata only, no payments) |
| Live classroom — real LiveKit rooms behind `#/classroom/:id` (auth, tokens, whiteboard, verified attendance, usage budget) | Merged via PR #4 (Phase 5; live-only, never recorded; needs LiveKit Cloud credentials — see docs/PHASE5_LIVEKIT_SETUP.md) |
| Trust & quality — verified reviews tied to real ATTENDED bookings, teacher responses, private complaints & investigations, trust actions (pause/suspend/emergency stop) with enforcement, appeals with a self-review ban (`#/trust-policy`, `#/my-reports`, `#/admin/trust`) | Merged via PR #5 (Phase 6; human-only moderation — a negative review never triggers anything automatic; complaints never change ratings; still no payments) |
| Institution & career — multi-organization workspace with scoped memberships, secure invitations, groups/batches, private institution classes inside BEAN Teach + Live Classroom, assignments with private grading, student-owned career portfolio with truthful labels, verified-employer opportunities with candidate-controlled snapshots, consent-gated candidate discovery, adult-eligibility safeguard (`#/institution`, `#/career`, `#/admin/organizations`, `#/admin/career`) | Merged via PR #6, merge `129ab09` (Phase 7); full website UI completion merged via PR #7, merge `26dd3b8` (powers stay organization-scoped — never new global roles; discovery/applications blocked until the adult-eligibility review is APPROVED; still no payments) |
| Riishe Deep Research — source-grounded research workspace (`#/riishe/research`): planned searches, SSRF-guarded retrieval, evidence-aware source classification, cited findings with conflict/missing-evidence honesty, research follow-up chat, and exam-aware historical-question discovery feeding curator-gated PYQ candidates | Merged via PR #8, merge `716d55f` (Phase 3A; web_search quotas respected; AI never verifies — only PYQ_CURATOR review can; still no payments) |
| Personal learning intelligence (`#/learning`): evidence-based topic mastery over distinct submitted answers, diagnostic assessments through the authoritative engine, a personalized day planner with immutable completed history, a documented spaced-revision ladder, an evidence-only mistake ledger with self-tags, explainable next-best actions with dismiss/snooze/complete, dashboard integration, and a server-computed Riishe learning-history digest | Working on branch `feat/bean-personal-learning-intelligence` (Phase 3B; deterministic engines only — no LLM ever sets a score; guests and students both served; still no payments) |
| Payments (Razorpay) | Final milestone only — intentionally absent |

## Documentation

- docs/ARCHITECTURE.md — system and data-model overview
- docs/DEVELOPMENT.md — setup, verification, conventions
- docs/DEVELOPMENT_ROADMAP.md — BEAN LEARN phase plan
- docs/MILESTONE-LEDGER.md — permanent milestone commit accounting (machine-readable: docs/milestone-ledger.json)
- docs/EXAM-LOCK-1-RESULTS.md — locked topic practice & custom timers (implementation + verified publication record)
- docs/EXAM-CONTENT-COVERAGE-1.md — verified exam-content coverage baseline and audit methodology
- docs/PHASE1_AUDIT.md — current working/incomplete/broken inventory
- docs/PHASE2B_IMPLEMENTATION.md — what Phase 2B built, file by file
- docs/PHASE2B_RESULTS.md — executed test/verification numbers (82 unit tests, 37/37 API E2E, browser E2E)
- docs/PHASE2B_SECURITY.md — role model, provisioning & recovery procedures
- docs/PHASE2B_PYQ_CURATOR.md — curator handbook (import format, review workflow, limitations)
- docs/BEAN_TEACH_IMPLEMENTATION.md — teacher marketplace guide (flows, state machines, API)
- docs/BEAN_TEACH_DATABASE.md — the 4 new models, migration & baselining, seat-count invariants
- docs/BEAN_TEACH_SECURITY.md — authorization model, endpoint matrix, privacy & abuse controls
- docs/BEAN_TEACH_RESULTS.md — executed test/verification numbers (158 unit tests, live-server race evidence, browser E2E)
- docs/PHASE5_LIVE_CLASSROOM.md — live classroom guide (lifecycle, tokens, whiteboard protocol, reconnection)
- docs/PHASE5_LIVEKIT_SETUP.md — how the owner enables LiveKit Cloud (env vars, webhook, troubleshooting)
- docs/PHASE5_SECURITY.md — token grants, webhook verification, privacy, no-recording policy
- docs/PHASE5_USAGE_BUDGET.md — the free-pilot participant-minute budget and its atomic enforcement
- docs/PHASE5_RESULTS.md — executed test/verification numbers (238 unit tests, browser E2E, honest gaps)
- docs/PHASE6_TRUST_QUALITY.md — trust & quality guide (state machines, API surface, enforcement matrix, audit trail, limitations)
- docs/PHASE6_REVIEW_POLICY.md — verified-review rules (eligibility matrix, moderation state machine, edit windows, aggregates)
- docs/PHASE6_COMPLAINTS_AND_APPEALS.md — complaints & appeals handbook (categories, severity, what each party sees, admin actions, self-review ban)
- docs/PHASE6_SAFEGUARDING.md — sensitive-category handling, EMERGENCY_STOP procedure, privacy controls
- docs/PHASE6_SECURITY.md — authorization matrix, rate limits, XSS/privacy posture, free-pilot protection tests
- docs/PHASE6_RESULTS.md — executed test/verification numbers (349 unit tests, browser E2E, honest gaps)
- docs/DECISIONS.md — decision log (auth, data, git history, etc.)
- CHANGELOG.md — notable changes

## Quick start

```bash
bun install
cp .env.example .env
bun run db:generate && bun run db:deploy   # prisma client + full migration chain (migrate deploy)
bun prisma/seed.ts                          # idempotent catalogue seed (safe to re-run; no users are created)
bun run dev
bun test --isolate    # unit tests (same isolation the CI uses)
```

Before any schema change: `bun run db:backup` first (see docs/PHASE2A_DATABASE_MIGRATIONS.md). Schema deployment uses `prisma migrate deploy` (`bun run db:deploy`) — never `prisma db push` (see ADR-004/ADR-011 and the CI migration-diff gate).

## Protected paths (never commit)

`.env*` (except `.env.example`), `*.db`/`*.sqlite*`, `/db/` (local database + user uploads), `/upload/`, `/download/`, `/tool-results/`, `/agent-ctx/`, logs, `node_modules`, build output.
