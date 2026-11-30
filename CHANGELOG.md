# Changelog

All notable changes to BEAN Education. Format based on Keep a Changelog.

## [PRODUCT-CONSOLIDATION-1] — Feature consolidation & product alignment (2026-11-30)

### Changed
- Navigation: `src/lib/navigation.ts` is now the single source of truth for the desktop AND mobile header (role-scoped, unit-tested for disjoint active-state ownership). BEAN Intelligence appears on both surfaces; deep routes highlight their parent domain; the signed-in personal surfaces (Learning intelligence, My Learning, Goals, My Progress) group behind one **My Learning** menu; admins get one **Administration** menu (Teacher Review, Trust Center, Organizations, Career Moderation, Reviewer Governance + PYQ Studio) — curator-only accounts keep the studio top-level. Desktop CTA renamed to "Practise" (same `#/practice` destination).
- Home: the duplicate "Interactive Learning Studio" card (same destination as "Riishe AI") was merged; card labels now match their canonical destinations ("My materials", "Learning intelligence" → `#/learning`).
- The previously unreachable features are discoverable: Trust Center + Reviewer Governance via the Administration menu; the expert network via a footer "Expert directory" link plus an "Open reviewer workspace" link on approved applications; the topics browser via workspace/Riishe-hub "Discovered topics" links.
- One shared `MaterialEditDialog` (title / full modes) replaces the duplicate workspace-organise and materials-rename dialogs; one verification-badge helper replaces two identical implementations; the CI-5 governance panel gains the standard client admin gate.

### Fixed
- Home "For teachers" begin-path navigated to a never-valid `#/teach-apply` hash (Page not found) — now the canonical `#/teach/apply`.
- CI-5 masked report-evidence view called a non-existent API path — corrected to `POST /api/ci5/reviewer/report-view` (route contract unchanged).
- `routeToHash` had no `learning` case: the dashboard's "Open hub" button navigated home instead of `#/learning`.
- Legacy `#/riishe-research[/session]` hash spellings now canonicalize to `#/riishe/research[/…]` in place (parser still accepts both for bookmarks).
- Reviewer-governance empty-state copy pointed applicants to `#/reviewer` instead of `#/expert-apply`.

### Documentation
- `docs/PRODUCT-CONSOLIDATION-AUDIT.md`: the full evidence-based duplication matrix (17 confirmed findings with exact file/line evidence, 15 verified-distinct surfaces, 8 documented follow-ups).
- `docs/PRODUCT-INFORMATION-ARCHITECTURE.md`: canonical destination registry, navigation structure, alias table and shared-service ownership map.

### Verification
- Full regression green: 2,096 tests / 154 files / 0 fail (including the new navigation-invariant, canonicalization and no-duplicate-home-card suites); lint, `tsc --noEmit` and production build clean; Prisma drift gate "No difference detected."; 36 genuine browser screenshots (`docs/screenshots/product-consolidation-1/`).

## [ACADEMIC-CATALOG-1] — Academic courses & semester assessments (2026-11-30)

### Added
- Additive academic catalogue: `AcademicCourse → AcademicSemester → AcademicPaper → AcademicUnit → AcademicTopic` with course code/programme/credits/language, official paper configuration (authoritative duration, question count, marks per question, negative marking) and syllabus provenance metadata.
- Academic question bank (`AcademicQuestion`) with five-way provenance separation (`ORIGINAL | AI_GENERATED | IMPORTED` source types; human verification `UNVERIFIED | VERIFIED | REJECTED`), content-hash duplicate detection, per-row source citations, import-batch audit and append-only review/management audit events.
- Shared assessment-source adapter (`src/lib/assessment-source.ts`): the attempt lifecycle (runner state, autosave, scoring, timeout, idempotent submission, result reveal) now resolves questions through one module — `BANK`/`RIISHE` behaviour unchanged, `ACADEMIC` added. Official paper practice (`timingMode: 'OFFICIAL_PAPER'`) and locked topic practice (EXAM-LOCK-1 presets + additive runner masking) reuse the existing engine contracts.
- Learner surface: `#/academic` → `#/academic/course/:slug` → `#/academic/paper/:paperId` with honest empty states, verified-count badges and practice-eligibility gating (verified ≥ 4).
- PYQ Studio **Academic** tab: curator-only structured import, human review queue (mandatory 10–400 char justification, append-only audit in the same transaction), import history, and aggregate-only academic coverage reported SEPARATELY from government coverage.

### Security
- `Question.examId` remains a hard foreign key; no synthetic exam records; the government catalogue, PYQ review semantics and every existing selection query are untouched.
- Visibility model `PRIVATE | ORG | PUBLIC` with curator-only publication, org-scoped management (org powers never become global), guest isolation (404 on non-visible courses), curator-only import/review, and no AI verification path anywhere.
- Migration `20261130010345_academic_catalog_1` is additive-only (CREATE TABLE/INDEX/ADD COLUMN) and was proven data-preserving on a seeded pre-migration database; no destructive operations anywhere.
- Full regression green: 2,073 tests / 153 files / 0 fail (all prior suites incl. EXAM-LOCK-1 unchanged); lint, tsc and production build clean. Docs: `docs/ACADEMIC-CATALOG-1-DESIGN.md`, `docs/ACADEMIC-CATALOG-1-RESULTS.md`.

## [EXAM-CONTENT-1] — Verified exam coverage intelligence (2026-11-29)

### Added
- Server-side coverage intelligence (`src/lib/exam-coverage.ts` + curator-only `GET /api/pyq/coverage`): bounded aggregate statistics across exam / stage / subject / unit / topic, separating ORIGINAL questions, verified historical PYQs (`PYQ_VERIFIED`), unverified imported PYQs (`PYQ_UNVERIFIED`) and rejected rows, and classifying every topic against the real practice-eligibility contract (`verificationStatus: 'VERIFIED'`, minimum 4 — the unchanged `SELECTABLE_QUESTION` semantics of `/api/tests/start`).
- Curator **Coverage** tab in PYQ Studio (`#/pyq-studio`): overall verified-coverage summary, exam-level table, stage/subject drill-down, paginated topic-level coverage, source/verification filters, explicit "cannot start practice" identification, honest empty states, links into the existing import/review/candidate workflows. Server authorization (`PYQ_CURATOR`/`ADMIN`) enforced by the route — hiding UI is never the guard.
- Measured content baseline with methodology and limitations: `docs/EXAM-CONTENT-COVERAGE-1.md` (the repository's configured database measured read-only; no fabricated counts).

### Security
- Coverage responses are aggregates only — no question text, options, answer keys, review notes or private user data; role checks server-side via the existing `requirePyqCurator` guard; the endpoint is read-only (no database writes).
- No migration; no change to the question-selection contract, official exam timing/scoring, or any EXAM-LOCK-1 behavior (pinned by new regression guards).

## [EXAM-LOCK-1] — Locked Topic Practice & Intelligent Timer (merged via PR #58, 2026-11-29)

### Added
- Lock mode: topic identity masked during active topic-practice attempts (neutral runner title, per-question topic labels stripped server-side), restored in results/explanations/revision after submission.
- Topic-practice timers: mandatory 30/60/90/120-minute duration selection, validated server-side, stored in the existing attempt `configJson` snapshot (`timingMode: "CUSTOM_TOPIC_PRACTICE"` — no migration), server-derived `endsAt` authoritative, resumed attempts keep their original duration.
- 26 targeted tests; full regression 1,935 pass / 0 fail. Implementation + verified publication record: `docs/EXAM-LOCK-1-RESULTS.md`.

### Security
- Official examinations keep their authoritative duration/count/marks/negative marking; custom timing cannot be applied to any official scope; PYQ verification restrictions and the `SELECTABLE_QUESTION` gate unchanged.

## [Phase 7] — Institution & Career Ecosystem

### Added
- Multi-organization architecture: `Organization` (8 types, slug, truthful verification states DRAFT → PENDING_REVIEW → APPROVED/REJECTED/SUSPENDED with append-only `OrganizationAuditEvent`), `OrganizationMembership` (unique org+student pair; scoped roles OWNER/ADMIN/INSTRUCTOR/STAFF/LEARNER/CAREER_COORDINATOR/RECRUITER; INVITED/ACTIVE/SUSPENDED/LEFT history-preserving states) — a membership NEVER changes `Student.role`.
- Secure invitations: 32-byte tokens stored as SHA-256 hashes only, raw token shown exactly once (copy-link; no email service is pretended), expiry/revocation/max-uses enforced, OWNER/ADMIN never invitable, LEARNER auto-activation policy, rate-limited.
- Groups/batches/cohorts with unique enrollment and leave-preserves-history semantics.
- Private institution classes on the existing BEAN Teach + Live Classroom stack: `ClassSession` gains nullable `audience/organizationId/organizationGroupId` (PUBLIC defaults; SQLite table-rebuild migration copies every existing row); public discovery filters `audience=PUBLIC`; detail 404s ineligible callers; booking re-checks org/group eligibility inside the seat-claim transaction; live tokens re-check on every request.
- Institution assignments: group-scoped publication, one submission record per student per assignment (unique pair) with documented resubmission, HTTPS-only links, instructor-only grading restricted to the owning group, grades private to student + permitted staff.
- In-app announcements and HTTPS learning resources (no email/notification service; no public feed; no private teacher-to-minor messaging).
- Institution workspace UI: `#/institution` hub + `#/institution/:id` sections (Overview, Members, Invitations, Groups, Classes, Assignments, Resources, Reports) deriving only from authorized org-scoped endpoints.
- Career portfolio (student-owned, PRIVATE by default): `CareerProfile` with PRIVATE/DISCOVERABLE/PAUSED visibility, truthful skill labels (SELF_DECLARED server-forced; INSTITUTION_ISSUED only via real issuance; BEAN_ASSESSMENT_VERIFIED unreachable — no assessment process exists), per-project sharing, institution-issued credentials with student-controlled portfolio sharing and audited revocation.
- Adult-eligibility safeguard: `CareerEligibilityReview` (NOT_ELIGIBLE → PENDING_REVIEW → APPROVED/DENIED, admin decision, no identity documents collected) — server-blocks employer discovery AND applications until APPROVED while private planning stays available.
- Verified-employer exchange: opportunities (JOB/INTERNSHIP/APPRENTICESHIP/PROJECT) with admin-moderated publication, candidate-controlled application snapshots (whitelist keys, ≤8KB, frozen at submission, contact only with explicit consent), one application per student/opportunity (DB unique), withdrawal, employer pipeline with candidate-visible vs private notes, consent-gated rate-limited candidate discovery (no AI scoring, opaque candidate refs, no contact details shown).
- Admin: `#/admin/organizations` verification queue (deliberate human decisions with required written reasons) and `#/admin/career` (opportunity moderation, private safety reports with explicit pause actions — reports never auto-suspend, privacy-minimizing eligibility reviews).
- Tests: 69 new tests across 4 suites — 418 total, all passing; free-pilot protection extended (no payment models/packages/routes/env vars; no refund code anywhere).

### Docs
- New: `docs/PHASE7_DESIGN.md`, `docs/PHASE7_INSTITUTIONS.md`, `docs/PHASE7_ORGANIZATION_SECURITY.md`, `docs/PHASE7_ASSIGNMENTS.md`, `docs/PHASE7_CAREER_PORTFOLIO.md`, `docs/PHASE7_EMPLOYER_EXCHANGE.md`, `docs/PHASE7_PRIVACY_AND_SAFEGUARDING.md`, `docs/PHASE7_RESULTS.md`. Updated: README, ARCHITECTURE, DEVELOPMENT, DEVELOPMENT_ROADMAP, DECISIONS.

### Security
- All institution/employer power is organization-scoped and server-verified from the session; client-supplied roles/ids/statuses are never trusted. Scoping re-checked on every nested resource (org A admin cannot touch org B).
- Invitation security: hash-only storage (raw never persisted/logged), generic 404 for unknown tokens, email-restricted redemption, unique-pair duplicate prevention, rate limits (3 orgs / 30 invites / 10 accepts / 10 groups / 20 assignments / 30 submission edits per rolling 24h).
- Private classes: eligibility re-checked inside the seat-claim transaction and on every live-token request; suspended/left members lose new access while history is retained.
- Career privacy: discovery requires DISCOVERABLE + APPROVED eligibility (both server-enforced); snapshots contain only explicitly selected fields; employerNotes never leave employer DTOs; candidate DTOs never contain account ids/emails/phones; search audits omit query strings.
- Append-only `OrganizationAuditEvent` + `CareerAuditEvent` written in the state-change transaction; no cascade deletion of audit history.

## Phase 6 — BEAN Trust & Quality (2026-11-19)

Branch `feat/bean-trust-quality-phase-6`. Additive milestone: every Phase 4A/5 surface, route and rule is unchanged; still no payments, wallets or refunds (free pilot — refund rules are Phase 8).

### Added
- Trust & quality data model: additive migration `20261119050000_phase6_trust_quality` with 7 new tables — `ClassReview` (one review per booking, `bookingId` UNIQUE at DB level), `TeacherReviewResponse` (one reply per review), `TeachComplaint` + append-only `ComplaintEvent`, `TrustAction`, `TeachAppeal` (+ append-only `AppealEvent`) — 2 unique indexes + 11 lookup indexes; zero columns added to existing tables.
- Verified reviews (`POST/GET /api/teach/classes/:id/reviews`, `PATCH /api/teach/reviews/:reviewId`): eligibility is a real ATTENDED booking after class end (server-evaluated, identity from the session cookie); one review per booking with P2002 → 409 on racing duplicates; author self-edit within a 7-day window (HIDDEN reviews cannot be edited); reviewers render as "Verified student" plus an opt-in consented displayName — never emails or account ids.
- Review moderation: teacher/ADMIN flag with a written reason (flagging NEVER auto-hides — FLAGGED stays publicly visible but is excluded from aggregates), ADMIN-only HIDE/RESTORE/KEEP_PUBLISHED with documented reasons, every transition audited (`REVIEW_*` on `TeachAuditEvent`).
- Teacher responses: one public reply per review by the reviewed class's owner teacher (unique FK), 7-day edit window, audited; teachers can never edit a student's review.
- Quality metrics: server-computed from authoritative rows only (`src/lib/trust-quality.ts`) — averageRating over PUBLISHED+verified reviews, reviewCount, completed/completionRate, publishedClasses; below the 3-review sample the UI honestly shows "New teacher — not enough verified reviews yet" instead of a fabricated score. Complaint data is structurally excluded from the math.
- Private complaints: 11 categories, severity + sensitivity SERVER-DERIVED (clients cannot assert them), legitimate-relationship rule (booking holder or class teacher; platform-level only for SAFEGUARDING/HARASSMENT/OTHER), append-only case history with redacted admin notes for the complainant, 10/day rate limit. Teachers see only an anonymous open-complaint count — never content or reporter identity; there are no public complaint endpoints.
- Trust actions: admin-issued NOTICE / WARNING (record-only), PAUSE_LISTINGS (hide browse + detail from non-seat-holders, block NEW bookings inside the booking transaction), SUSPEND_PUBLISHING (block create + publish), EMERGENCY_STOP (blocks live start AND join tokens — the immediate-safeguarding procedure), REINSTATE (ends every enforcing row, individually audited); optional `endsAt` expiry evaluated at enforcement time; documented reason mandatory. Filing a complaint NEVER creates a trust action (static tests).
- Appeals: against complaint decisions, review moderation or trust actions with relationship checks; duplicate open appeals 409; 5/day rate limit; `originalDecisionById` captured server-side from the audit trail so a deciding admin cannot be the original decision maker (self-review ban, 403); only the assigned reviewer may decide; OVERTURNED applies documented restorations (review → PUBLISHED + REVIEW_RESTORED; trust action → deactivated + TRUST_REINSTATE; complaint → re-opened UNDER_REVIEW with original events preserved). Appeals never create payments or refunds.
- ADMIN Trust Center at `#/admin/trust` (overview counters, review queues, complaint investigation with filters/full notes, teacher trust actions, appeal adjudication) + student `#/my-reports` (own complaints & appeals with timelines) + public `#/trust-policy` (policy page with the exact safeguarding guidance wording; no invented emergency numbers). Integrations: class detail (quality line, review section, "Report a concern"), My bookings (per-booking report entry), teacher dashboard (Trust & Quality tab), footer (Trust & Safety), Teacher Review view (Trust Center entry).
- Enforcement hooks in Phase 4A/5 routes (additive): class create/publish checks, browse-filter + detail hiding for paused teachers (seat-holders keep access), booking-transaction pause check, live start/token EMERGENCY_STOP checks.
- Tests: 6 new suites — trust-quality 23 (pure rules), free-pilot-protection 9 (static no-payment/no-auto-consequence guards), trust-review-route 19, trust-complaint-route 20, trust-action-route 19, trust-appeal-route 21 — 111 new tests → **349 tests / 28 files passing**.
- Docs: 5 new PHASE6_* docs (trust-quality, review-policy, complaints-and-appeals, safeguarding, security) + PHASE6_RESULTS (executed numbers, browser E2E, honest gaps); README/ARCHITECTURE/DEVELOPMENT/DEVELOPMENT_ROADMAP/DECISIONS updated.

### Security
- Authorization stays server-side end-to-end: ADMIN-guarded trust surfaces (`requireAdmin`), ownership intrinsic to the session identity (foreign complaints get a bare 404, no existence leak), paused-teacher classes return the same 404 as missing ones while owners and seat-holders keep access.
- Same-origin + Zod on every mutation; plain-text-only validation rejects control characters (no HTML is ever stored or rendered — React escaping only); rate limits: reviews 10/day, complaints 10/day, appeals 5/day, flags 20/day (durable 24 h row counts — the flag cap counts append-only audit events).
- Privacy DTO rules enforced by construction (`src/lib/trust-dto.ts`): public reviews never carry identity or complaint data; admin DTOs are the only surfaces with reporter/reviewer identity; complaints never appear in teacher-facing DTOs beyond the anonymous count.

## Phase 4A — BEAN Teach marketplace foundation (2026-11-18)

Branch `feat/bean-teach-marketplace` (from merged main f573b54).

### Added
- Teacher application lifecycle: any signed-in student applies via `#/teach/apply` ("Become a BEAN Teacher") — one profile per account (unique `studentId`), no second login, no paid registration, deliberately no DOB/bank/ID collection. States NOT_APPLIED → PENDING → APPROVED | REJECTED; rejection shows the reason and allows resubmission that reuses the same row while preserving the append-only history.
- Admin review (`#/teach/review`, ADMIN-only): pending/approved/rejected/all queues, bounded search, full application dialog with append-only history, approve (optional note) / reject (mandatory 10–400 char reason); self-review forbidden; reviewer id/role/date/note recorded on the profile and in the audit trail.
- Teacher capability = an APPROVED `TeacherProfile` attached to the existing authenticated Student — NO new role; the single `Student.role` field is untouched; curator/admin accounts can also be teachers.
- Class management (`#/teach/dashboard`, approved teachers only): public profile view/edit (verification-relevant edits trigger re-review — see Security), class lifecycle DRAFT → PUBLISHED → CANCELLED | COMPLETED, create dialog (duration 60–360 min in 30-min steps, capacity 1–50, minimum enrolment ≤ capacity, future schedule validated server-side, IANA time zone stored separately from UTC timestamps, optional planned price stored as paise metadata), explicit publish/unpublish (unpublish blocked while seats are held), audited class cancellation which releases all reservations.
- Student marketplace (`#/classes` for guests AND students; class detail `#/classes/:id`): subject/level/language/duration-bucket/date/teacher filters + search + bounded pagination; free reservations with atomic seat claiming; cancellation window until class start; "My bookings" tab (upcoming/completed/cancelled groups, attendance badges); guests browse freely and are asked to sign in only at reservation time.
- Attendance: teacher marks ATTENDED / NO_SHOW only after the class has ended (server-side time check), per-change audit events; teachers see enrolled students (display names only — never emails).
- Navigation: Classes entry added to the guest + signed-in header (desktop + mobile sheet), Teacher Review entry for ADMIN; every existing route/link unchanged.
- Typed API client methods in `src/lib/api.ts` + DTOs in `src/lib/types.ts`; 14 new route files under `/api/teach/*` and `/api/admin/teach/*` (19 handler functions).
- Tests: 5 new suites (application lifecycle, class rules/permissions, booking incl. concurrent last-seat + cancellation + attendance, admin review, seat-claim SQL against a real in-memory SQLite engine) — 158 tests / 15 files passing; route-level bun tests with mocked db/auth (established pattern).
- Docs: 4 new BEAN_TEACH_* docs (implementation, database, security, results) + roadmap/decisions/architecture/development updates.

### Changed
- Migration workflow baselined: the runtime DB had been built with `prisma db push`, so the 4 pre-existing migrations were recorded via `prisma migrate resolve --applied` (zero-drift verified with `prisma migrate diff` first; no data touched, no reset). The 4A schema change ships as an additive committed migration (`20261118030000_bean_teach_marketplace`, generated via `prisma migrate diff` from live DB → new schema).
- Prisma schema extended additively: `TeacherProfile`, `TeachAuditEvent`, `ClassSession`, `ClassBooking` + `Student` back-relations (`teacherProfile`, `classBookings`). No existing column or row changed.

### Security
- Seat integrity: `bookedCount` is maintained ONLY inside the booking transaction via one conditional SQL `UPDATE … WHERE bookedCount < capacity` (`src/lib/teach-booking.ts`) — two students racing for the last seat cannot both win; verified on the live server (exactly one 201, one 409).
- Identity always from the httpOnly session cookie; client-supplied ids never trusted for ownership (server-side lookups; foreign resources return 404). Every mutation enforces same-origin; every body is Zod-validated (`src/lib/teach-schema.ts`).
- Privacy: no public emails or phones — teachers appear by teaching name, enrolled students by display name only, review notes stay private (applicant + admins); the admin application list is the only surface exposing the applicant email. Applications deliberately exclude DOB/bank/Aadhaar/PAN.
- Authorization: self-review forbidden; no API can grant ADMIN (roles change only via the operator CLI, unchanged from 2B); bounded page sizes (≤48 public / ≤50 admin), query length caps, ≤50 active classes per teacher, duration/capacity/future-schedule validation on create, edit and publish.

## Phase 2B — Student experience & PYQ curation (2026-11-18)

Branch `feat/bean-learn-phase-2b` (from merged main 1b57633).

### Added
- Role system: `Student.role` (STUDENT default, additive migration) + server-only `src/lib/roles.ts`; PYQ import/review/batches/questions restricted to PYQ_CURATOR/ADMIN (guest 401, student 403); operator CLI `scripts/grant-role.ts` (dry-run default, last-ADMIN protection); append-only `PyqReviewEvent` audit trail.
- Onboarding wizard (`#/onboarding`, skippable, re-openable as profile editor): education category (7 student groups), level, interests, language, style, daily time, optional exam focus, first real goals; one-way `onboardedAt` stamp.
- Student dashboard (`#/dashboard` + extended `GET /api/student/dashboard`): today summary, continue-learning cards, in-progress analyses, recent attempts/topics, goals triple, deterministic data-backed recommendations.
- My Learning workspace (`#/workspace`): library, subject grouping, search, processing status, organise-by-subject, continue/practise links — over the existing materials + Riishe APIs.
- Goals manager (`#/goals`): create/edit/complete/archive/reopen/delete + deterministic plan hints (days-left × daily minutes).
- PYQ curation studio (`#/pyq-studio`): structured JSON import with client pre-flight + honest row errors; review queue with provenance-complete cards, mandatory approval justification, explicit rejection confirmation, status/exam/year/batch/text filters with exact live counts; import history. New curator-only `GET /api/pyq/questions`.
- Role-aware header navigation; "Edit my profile" in settings; reconstructed `local-ai-card.tsx` (fixes broken 2A build — see below).
- Tests: 10 suites / 82 tests (route-level authorization, isolation, honesty rules); API E2E suite `scripts/verify-phase2b.sh` (37 checks); browser E2E; QA demo-catalogue seed.

### Changed
- Registration now refuses client-supplied roles (400) — every account is STUDENT.
- PYQ import guest path REMOVED (curator-only provenance accountability).
- Auth responses carry `role` + `onboardedAt`; sign-up routes to onboarding, sign-in routes by onboarding state.

### Fixed
- `.gitignore` `local-*` rule silently ignored `src/components/bean/local-ai-card.tsx` (referenced by settings since 2A) — the merged main build was broken. Scoped the rule to `/local-*` and committed the reconstructed card.

### Security
- A student can no longer approve/reject PYQ records (was: any signed-in student). Reviewer identity, role held, justification and timestamp are recorded per decision; verified rows cannot be casually downgraded (409).

## [Unreleased] — 2026-11-18

### Added
- Project documentation suite: README (extended), CHANGELOG, docs/ARCHITECTURE.md, docs/DEVELOPMENT.md, docs/DEVELOPMENT_ROADMAP.md, docs/DECISIONS.md, docs/PHASE1_AUDIT.md.
- `.env.example` with placeholder values (variable names only).

### Changed
- Connected the repository to GitHub (`mrjoker0471/bean-education`), preserving the remote initial commit via an unrelated-histories merge.

### Security
- Scrubbed secrets and private files from entire git history before first push: `.env`, `db/custom.db`, `db/uploads/*` (user PDFs). Files restored to disk; git-ignored permanently (ADR-007).
- Untracked and ignored runtime artifacts: `tool-results/`, `agent-ctx/`, `upload/`, `download/`.
- GitHub authentication established via sandbox-local SSH key (ADR-008); no tokens or secrets stored in plaintext files.

### Notes
- Phase 1 (audit & preserve) completed; no application code modified in this milestone. Audit findings and Phase 2 entry backlog in docs/PHASE1_AUDIT.md.

## [Phase 2A] — 2026-11-18 (branch feat/bean-learn-phase-2a)

### Added
- Student identity: email/password accounts (scrypt), hashed session tokens, httpOnly cookies, guest-data claim, JSON export, account deletion; #/auth view and settings account card. Guest mode unchanged.
- PYQ ingestion foundation: structured import with provenance + duplicate detection, review workflow (PYQ_VERIFIED only via justified approval), batch audit trail, CLI script. Bank honestly still zero-PYQ.
- OCR: Tesseract 5.5 + pdftoppm (English + Tamil) inside the Riishe pipeline — scanned pages get real text with provenance and honest failure states.
- Durable background jobs: RiisheJob/JobQuota tables, atomic claims, lease recovery, bounded retries, per-owner limits, durable hourly quotas, cancellations.
- Student profile/learning level/interests/preferences, study goals, dashboard aggregate endpoints.
- On-device AI foundation: capability detection, consent-gated WebLLM adapter, settings card — no automatic downloads; server AI remains default.
- Prisma migration history (baseline + 2 incremental) with backup-first workflow; test runner (`bun test`) with 23 focused tests.

### Changed
- Answer correctness: one canonical per-question valid-index rule across scoring/autosave/result/explanations — invalid indices are skipped, never wrong-with-undefined-text.
- BEAN chat: prompt-injection fencing for notes and external document excerpts.
- Riishe generation: exact generated/validated/flagged/rejected accounting; FLAGGED workflow retains validator-doubted questions unpublished; `_parts` retry state stripped from complete analyses.
- Engineering: reactStrictMode ON, ignoreBuildErrors removed, tsconfig scoped to the app, db query logging opt-in (DB_QUERY_LOG=1), --accept-data-loss removed, dead /api scaffold removed.

### Security
- Uploads: file-first creation (no empty-storedPath window), compensating cleanup, orphan sweep, transactional deletes incl. chat turns, job cancellation.
- Auth mutations guarded by same-origin; no plaintext secrets anywhere; no user data in logs.

## Phase 5 — BEAN Live classroom (2026-11-18)

Branch `feat/bean-live-classroom-phase-5` (from merged main 4dbc4d0). Additive milestone: every Phase 4A surface, route and rule is unchanged.

### Added
- Real live classrooms on LiveKit Cloud behind `#/classroom/:classId` (hash route + `page.tsx` mounting). Teacher starts the room from the class page or teacher dashboard inside the scheduled window (opens 15 min early); confirmed students join while the room is LIVE. Live-only: no recording, egress, transcription or replay anywhere.
- Server-only LiveKit configuration (`src/lib/livekit/config.ts`): `LIVEKIT_WS_URL/HOST_URL/API_KEY/API_SECRET` (placeholders in `.env.example` only), honest configuration status surfaced to the UI (`NOT_CONFIGURED | CONFIGURED | CONNECTION_ERROR | AVAILABLE`), credentials never exposed or logged. The rest of BEAN stays fully usable when unconfigured.
- Additive schema migration `20261118040000_phase5_live_classroom`: `LiveClassSession` (one per class, unique room name, single-use `usageFinalisedAt`), `LiveClassParticipant` (verified per-person connection evidence), `LiveKitWebhookEvent` (idempotency ledger), `LiveUsageMonth` (monthly accounting), `LiveWhiteboardState` (teacher-authored snapshot).
- Live API group: `POST live/start` (owner-only, window + ≥1 booking checks, ATOMIC monthly reservation of `(confirmed+1) × duration` participant-minutes via conditional SQL, opaque room name, `maxParticipants` = confirmed+1 capped, duplicate start safe, failed room creation releases the reservation), `POST live/token` (role re-derived from DB; role-scoped grants; students never get screen share), `GET live/status` (safe public payload, participant COUNT only), `POST live/end` (single-use finalisation: intervals closed, usage reconciled once, room deleted best-effort), `POST live/moderate` (audited mute/remove), `GET/POST live/whiteboard` (teacher-only writes, bounded snapshots), `GET live/attendance` (verified evidence + advisory suggestion).
- Signed webhook endpoint `POST /api/webhooks/livekit`: raw-body-first signature verification (TokenVerifier + sha256 body binding — the same checks as `WebhookReceiver.receive`, with a tolerant JSON parse because the protocol codegen rejects real-world `createdAt` shapes), idempotent processing keyed by provider event id, out-of-order-safe interval accounting, `room_finished` reconciliation (INTERRUPTED + single-use finalise).
- Bookings freeze once a live session exists (checked inside the Phase 4A booking transaction): no seats sold after the room is reserved; cancelled bookings can never (re)join.
- Collaborative whiteboard: teacher-only pen/eraser/colours/size/undo/clear over validated data messages (fixed palette, normalised coords, ≤500 strokes, ≤200 KB), students view-only, late joiners restore from the persisted snapshot + live sync, debounced persistence, high-DPI canvas. Raise hand via data messages. No images, no scripts.
- BEAN-styled classroom UI (no imported conference skin): pre-join screen (opt-in camera preview, mic level test, device list, permission explainer — nothing activates before the user joins), responsive video grid with teacher highlighting, screen-share view, control bar (mic/cam/share/hand/board/participants/leave), participant panel with audited teacher moderation, connection states (CONNECTING/CONNECTED/RECONNECTING/DISCONNECTED/CONNECTION_FAILED/SESSION_ENDED) with honest retry that re-applies previous consent.
- Entry points woven additively: class detail entry card, teacher dashboard Start/Open/Ended control, My Bookings live badges; attendance strip now shows verified live evidence (first joined, last left, connected time, reconnections) with the documented ≥60% attendance SUGGESTION — advisory only, the teacher still confirms/overrides via the Phase 4A endpoint.
- Tests: 7 new suites / 80 tests — total 238 passing (158 pre-existing remain green), including the usage-budget SQL proven against real SQLite and real webhook signature verification.

### Docs
- New: `docs/PHASE5_LIVE_CLASSROOM.md`, `docs/PHASE5_LIVEKIT_SETUP.md`, `docs/PHASE5_SECURITY.md`, `docs/PHASE5_USAGE_BUDGET.md`, `docs/PHASE5_RESULTS.md`. Updated: README, ARCHITECTURE, DEVELOPMENT, DEVELOPMENT_ROADMAP, DECISIONS.

### Security
- `LIVEKIT_API_SECRET` server-only; no response contains it (tested). Participant identity is the opaque `bean:<studentId>` — never an email. Tokens are short-lived, room-specific, with `roomAdmin`/`roomCreate`/`roomRecord` explicitly denied — moderation and room management stay on the BEAN server (audited).
- Usage budget cannot be oversubscribed under concurrent starts (conditional UPDATE re-checked at commit time, proven on real SQLite); reservations release on failure; finalisation is single-use; duplicate webhooks never double-count.
- Same-origin + Zod on every mutation; ownership re-checked server-side on every request; append-only audit for start/end/mute/remove.

