# API-SURFACE-GOVERNANCE-1 — Full P1 API Route Audit and Governance Record

Status: COMPLETE (audit evidence gathered before any code change; safe implementation shipped
as CP-1..CP-6; both PRs merged; milestone gate PASS — final closeout in §10).
Branch: `feat/api-surface-governance-1` (PR #84 MERGED at `b63e01c` 2026-12-03T03:41:04Z;
follow-up PR #85 MERGED at `54b8aa5` = live main, 2026-12-03T04:20:12Z).
Baseline: `main` @ `deddaa237c7a4dc0a2547d49bf6faba00ebb3143` (post #83 ledger finalization).
Source mandate: `docs/PRODUCT-CONSOLIDATION-AUDIT.md` §2.3 row P1.

## 1. Census and reconciliation with the historical P1 record

The 2026-12-02 consolidation audit recorded **"24 API routes with no client caller
(admin/ci5–ci7/knowledge surface)"** as a count only; the per-route list was never
published. This milestone re-derives the census with a reproducible methodology and
reconciles the delta.

**Counting rule (reproducible):** a route is *called* when at least one non-comment
code line in `src/` (excluding `src/app/api`) references its path pattern (dynamic
segments matched as one-or-more non-slash characters, so string concatenation and
template-literal callers are found). Comment-only mentions do not count. The census
generator is committed as `docs/api-surface-registry.json` (regenerable from the
route tree).

| Snapshot | Census |
|---|---|
| Audit baseline `4ab95cd` (PR #65, pre-consolidation) | 22 routes with no internal client caller |
| Current main `deddaa2` (this milestone's baseline) | 21 routes with no internal client caller |
| Delta | `/api/ci5/reviewer/report-view` — gained its correct caller through the PRODUCT-CONSOLIDATION-1 **F2 fix** (client path corrected from the dead `/api/ci5/reviewer/assignments/report-view` to the real route; one-line client change, server untouched) |

Reconciliation with the historical "24": the original audit's counting rule was not
published; at its own baseline this milestone's reproducible rule yields 22 (not 24).
The two-route variance is attributable to counting-rule differences at that time and is
disclosed rather than guessed at. What matters for governance is the current,
evidence-backed census: **21 uncalled routes + the recently-revived report-view route =
22 audited below** (the full P1-adjacent surface, so no route that could have been in
the historical 24 is left uninspected).

Two of the 21 (`/api/webhooks/livekit`, `/api/auth/google/callback`) are not part of the
admin/ci5–ci7/knowledge surface at all — they are external-transport routes with no
*internal* caller by design (provider callback, OAuth redirect). They are audited here
because they sit in the same no-internal-caller census and their contract preservation
is load-bearing.

## 2. Audit scope and method

All 22 route files were read in full together with every `src/lib` module they import
(`auth.ts`, `roles.ts`, `rate-limit.ts`, `teach.ts`, `oauth-google.ts`, the
`src/lib/ci/fleet/*` governance services, `src/lib/livekit/*`), the Prisma schema, the
complete `tests/` corpus, `scripts/`, and the docs corpus. Caller verification used the
reproducible rule above. No code was changed during the audit phase.

Shared infrastructure facts (apply across the surface):

- **Authentication:** session cookie `bean_session` (httpOnly, SameSite=Lax, Secure in
  production; DB-backed with SHA-256 token hash and 30-day sliding TTL) via
  `requireStudent()` / `getSessionStudent()` (`src/lib/auth.ts:104-159`). Roles are
  STUDENT | PYQ_CURATOR | ADMIN; promotion happens exclusively through the operator CLI
  (`scripts/grant-role.ts`); no API can raise a role (`src/lib/roles.ts:1-5`).
- **Authorization guard:** admin families use `requireAdmin()`
  (`src/lib/teach.ts:116-123`): 401 unauthenticated, 403 signed-in non-ADMIN. The
  reviewer surface uses profile binding instead of roles
  (`resolveReviewerProfile`, `src/lib/ci/fleet/reviewers.ts:360-369`) — "a general
  administrator is NEVER automatically a qualified subject expert".
- **CSRF:** `sameOrigin()` exists (`src/lib/auth.ts:146-154`; Origin-vs-host when a
  browser sends Origin; non-browser clients without Origin pass). It IS applied by the
  auth/trust/career/pyq route families, and IS NOT applied anywhere in the
  ci5/ci7/knowledge surfaces (gap §6.1). No `middleware.ts` exists; all guards are
  per-route.
- **Rate limiting:** in-memory sliding window (`src/lib/rate-limit.ts`); used by the
  OAuth start/callback pair and the CI-6B evidence upload; unused across the rest of
  the audited surface.

## 3. Per-route audit (22 routes)

Contract shapes below are summarized from the code; error statuses are the route's
actual responses. "No internal client caller" was verified with the §1 rule.

### 3.1 Knowledge pack governance (CI-4C curator surface)

| # | Route | Methods | Contract (summary) | Auth / Authorization | CSRF | Rate limit | Validation | Logging / sensitivity | Internal client | Potential consumers | Tests | Classification |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | `/api/admin/knowledge/packs` | GET | 200 `{packs[12]}` (domainId, title, riskClass, curatedStatus, approvals, checksum, counts); 401/403/500 | Session + `requireAdmin` (ADMIN-only, `teach.ts:119`) | n/a (GET) | none | none needed (zero input) | `console.error` on 500 only; pack metadata only, no PII | NONE — confirmed | Admin pack-inspector console (planned); ops audit | `ci4-curator.test.ts` C5: 401/403/200 golden (12 packs, HIGH_STAKES needs 2 approvals) | **3** Administrator/curator workflow |
| 2 | `/api/admin/knowledge/packs/[packId]` | GET | 200 `{pack, curated, sources(readonly:true), reviews(append-only ledger)}`; 404 unknown pack; 401/403/500 | Session + `requireAdmin` | n/a (GET) | none | packId validated by registry lookup (registered IDs match `^[a-z0-9][a-z0-9-]*$`) | Full review ledger incl. reviewerStudentId + reviewerName (admin-only audience); no emails | NONE — confirmed | "Inspect before deciding" screen; ops audit | `ci4-curator.test.ts` C5: 200 readonly sources; 404 | **3** |
| 3 | `/api/admin/knowledge/packs/[packId]/review` | POST | Body `{packVersion, packChecksum, decision∈4, rationale 20-2000, evidence 20-2000}`; 200 `{reviewId, curated, disagreement}`; 400/401/403(×2)/404/409(×3)/500 | Session + `requireAdmin` **plus CI-5D qualification** (APPROVED requires membership of `qualifyingApproverIdsForDomain`) | **not applied** (§6.1) | none | zod strict `packReviewInputSchema`; decision binds to exact version+sha256 (409 on drift); body `reviewerStudentId` ignored — server-resolved | The write IS the append-only audit row (`ClassroomPackReview`) | NONE — confirmed | Human publication gate (HIGH_STAKES: 2 distinct qualified approvals); qualified experts use the separate pack-review route | `ci4-curator.test.ts` C4/C5 + `ci5-domain-validation.test.ts` D6 (incl. forged-reviewer-ignored, unqualified-admin-403) | **3** |

### 3.2 CI-5 reviewer surface

| # | Route | Methods | Contract (summary) | Auth / Authorization | CSRF | Rate limit | Validation | Logging / sensitivity | Internal client | Potential consumers | Tests | Classification |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 4 | `/api/ci5/reviewer/benchmarks/labels` | POST | zod strict body (datasetSlug/caseKey/expectedResults/prohibitedConclusions/confidence…); 201 `{label:{id,caseKey,rubricVersion}}`; 400/401/403(sealed holdout, scope, inactive)/404/409(duplicate)/500 | Session + reviewer profile binding (ACTIVE re-checked; domain/language scope verified server-side) | not applied | none | zod strict; case existence re-verified against dataset JSON; append-only duplicate refusal | Label row is the record (non-personal reviewerCode); response reveals only id/caseKey/rubricVersion | NONE — confirmed | Sole open write path for CI-5F expert reference labels feeding the CI-7 evaluation-readiness gates | `ci5-benchmark-programme.test.ts` BF2/BF3/BF8 | **5** No known consumer; contract must be preserved (feeds CI-7 gates) |
| 5 | `/api/ci5/reviewers/me/pilot-consent` | GET, POST, DELETE | GET 200 `{participation, protocolVersion, consentPoints[7], pilot}`; POST `{protocolVersion exact, acknowledged=ALL 7 points, compensationStatus∈3}` → 201; DELETE `{reason≥10}` → 200; 400/401/404/409(non-ACTIVE/APPROVED)/500 | Session + reviewer profile binding; POST restricted to APPROVED/ACTIVE | not applied | none | manual JSON + lib-level exact-protocol, all-7-points, enum checks; append-only events (latest governs) | Writes append-only `ExpertReviewerEvent`; GET returns own participation only | NONE — confirmed via grep; **documented external consumer**: ops runbook `BEAN-EXPERT-ONBOARDING-OPERATIONS.md:172-176` instructs participants to call this endpoint | Real pilot-cohort experts (human workflow over HTTP); gates admin assignments via `pilotAssignmentGate` | `ci7-cohort.test.ts` C1-C7 (real handlers; consent gates real admin assignment route) + `ci7-security-acceptance.test.ts` S5 | **2** External/automation consumer (documented participant workflow) |
| 6 | `/api/ci5/reviewer/report-view` | POST | Body `{reportId}`; 200 `{maskedView}` (deny-list masking of student PII, checksum-bound); 400/401/403/404/500 | Session + reviewer profile + assignment binding (assignment IS the ownership proof; ACTIVE not required — completed auditors may re-inspect) | not applied (structural protection: SameSite=Lax + JSON POST) | none | JSON parse guard; reportId non-empty; read-time recursive masking | Response is the sensitive payload (masked per CI-5G charter); **logs full error object** (loosest of the surface — §6.4) | **YES** — `ci5-reviewer-governance.tsx:485` (revived by F2 fix) | CI-5 reviewer workspace | `ci5-report-audit.test.ts` G1-G7 (masking invariants, route-level 403/200) | **1** Active internal consumer |

### 3.3 CI-5 admin governance surface

| # | Route | Methods | Contract (summary) | Auth / Authorization | CSRF | Rate limit | Validation | Logging / sensitivity | Internal client | Potential consumers | Tests | Classification |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 7 | `/api/admin/ci5/renewals` | GET, POST | GET `?status&subjectKey` → 200 `{demands[full rows]}`; POST zod strict (subjectType∈3, trigger∈8, detail 20-2000) → 201; 409 duplicate OPEN demand; 400/401/403/500 | Session + `requireAdmin` | not applied | none | POST zod strict; GET query unvalidated | Demand rows carry demandedBy admin id + governance detail | NONE — confirmed | Admin re-review/renewal queue tab (planned); CI-5H trigger evaluator (lib) | lib-level only (`ci5-reliability.test.ts` H1/H3) — route-level added CP-4 | **3** |
| 8 | `/api/admin/ci5/renewals/[demandId]/resolve` | POST | zod `{resolution 20-2000}` → 200 `{demand{id,status,resolvedBy}}`; 404 unknown; 409 not OPEN; 400/401/403/500 | Session + `requireAdmin` | not applied | none | zod strict; demandId → 404 lookup | Resolution + resolvedBy appended; prior approvals never erased | NONE — confirmed | Admin demand-closure workflow | lib-level only (CP-4 adds route-level) | **3** |
| 9 | `/api/admin/ci5/adjudications` | POST, GET | POST `{adjudicatorAssignmentId, resolution∈3, rationale≥20}` → 201 `{adjudication}`; 409 independence/duplicate/no-disagreement; GET `?status` → masked queue (reviewerCode only) | Session + `requireAdmin` + adjudicator ACTIVE + domain scope + participated-refusal | not applied | none | manual enum/length; server-side integrity gates (verbatim-ledger independence) | ADJUDICATED event embeds reviewer ids + rationale (by design, append-only) | NONE — confirmed; **documented external reference**: CI7-PILOT-PROTOCOL.md:72 names this path | CI7 pilot adjudication workflow; domain-validation disagreements | `ci5-domain-validation.test.ts` D8 (real route: 409 participation, 201, exactly-once) | **3** |
| 10 | `/api/admin/ci5/language/revoke` | POST | `{task∈4 (TRANSCRIPTION structurally irrevocable), languageTag, reason}` → 200 `{binding: REVOKED, note}`; 400 short reason; 404 no status row; 409 already REVOKED | Session + `requireAdmin` | not applied | none | manual task enum; lib normalisation; reason ≥20 | Status row note records admin displayName + studentId + reason; history-preserving | NONE — confirmed | Language tab action (planned); CI-5H safety response | lib-level only (`ci5-language-governance.test.ts` LG7) — CP-4 adds route-level | **3** |
| 11 | `/api/admin/ci5/language/benchmark` | POST | No body; honest 200 `{ran:false}` without adapter; 201 `{ran:true, persisted[]}` with adapter; 400/422 | Session + `requireAdmin` | not applied | **none — cost amplifier** (N model-adapter calls per invocation) | none in route; lib validates catalogue/binding | Machine-evidence provenance persisted; **gap: failed persist silently dropped** (`if (res.ok)`) | NONE — confirmed | Benchmark automation on model change; planned tab button | lib-level only (`ci4-language.test.ts` F2-F4) — CP-4 adds route-level | **2** External/automation consumer |
| 12 | `/api/admin/ci5/audit-export` | GET | 200 single JSON attachment `bean-ci5-audit-<date>.json` with 10 full ledgers (reviewerEvents, profiles incl. studentId join key, assignments, packReviews, measurements, disputes…) | Session + `requireAdmin` | n/a (GET) | **none — unbounded bulk export** | none needed | **HIGH sensitivity**: complete governance corpus incl. reviewer profile provenance + studentId join key to Student.email | NONE — confirmed | Compliance/retention export tooling; operator reviews | lib-level only (`ci5-reliability.test.ts` H7) — CP-4 adds route-level | **2** External/automation consumer (compliance) |
| 13 | `/api/admin/ci5/assignments/[assignmentId]/cancel` | POST | `{reason}` (≥10 in lib) → 200 `{assignment:{id,status:'CANCELLED'}}`; 400/404/409 | Session + `requireAdmin` | not applied | none | manual passthrough; lib length gate; 404 lookup | CANCELLED event with admin id + reason (append-only) | NONE — confirmed | Admin assignments tab (planned); recusal response | handler imported but never invoked pre-CP-4 (`ci5-review-assignments.test.ts:491`) — CP-4 closes the gap | **3** |
| 14 | `/api/admin/ci5/assignments/[assignmentId]/reassign` | POST | zod strict `{reason 10-1000, newReviewerProfileId, expiresAt?}` → 200 `{closedAssignmentId, status:'REASSIGNED'}`; replacement re-runs ALL creation gates; failed replacement leaves original open; 400/403/404/409 | Session + `requireAdmin` + reviewer eligibility gates | not applied | none | zod strict (strongest of the set) | REASSIGNED event with reason + replacement id | NONE — confirmed | Admin reassign dialog (planned) | `ci5-review-assignments.test.ts` (real route 403 path) + lib A5 | **3** |
| 15 | `/api/admin/ci5/benchmarks/runs` | GET, POST | GET 200 `{runs[full metrics], vocabularies.agents[9]}`; POST `{datasetSlug, datasetVersion, agentKind, agentDomain?}` → 201 ran / 200 honest non-run; 404 unknown dataset | Session + `requireAdmin` | not applied | **none — cost amplifier** | **weakest of the set: `agentKind` cast to union but never runtime-checked** (arbitrary string persisted); dataset 404-checked | Runs store runBy admin id + metrics; governance ledgers never mutated (BF7) | NONE — confirmed | Benchmark programme automation (model regression); planned runs tab | `ci5-benchmark-programme.test.ts` BF8 (real route: honest non-run 200 + list 200) | **2** External/automation consumer |
| 16 | `/api/admin/ci5/benchmarks/runs/compare` | GET | `?datasetSlug&datasetVersion&baselineRunId&candidateRunId` → 200 `{comparison{deltaAccuracy, verdict}}`; 400 cross-dataset; 404 unknown run; 409 non-run | Session + `requireAdmin` | n/a (GET) | none | delegated to lib | Accuracy deltas + run ids only (low sensitivity) | NONE — confirmed | Regression gate in model-release workflow | BF8 (real route 404 path) + lib BF6 | **2** External/automation consumer |

### 3.4 CI-7 pilot governance surface

| # | Route | Methods | Contract (summary) | Auth / Authorization | CSRF | Rate limit | Validation | Logging / sensitivity | Internal client | Potential consumers | Tests | Classification |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 17 | `/api/admin/ci7/pilot/activate` | POST | Body: eventType (ACTIVATED/REACTIVATED only), pilotScope ≥10, reason ≥10; packId/version/checksum/protocol ALL server-overridden → 201 `{eventId, curated}`; 400/401/403/409(stale binding, not VERIFIED)/500 | Session + `requireAdmin` **+ CI-4/CI-5 approval gate** (curated VERIFIED at live checksum required — "the pack has not earned activation") | not applied | none | eventType whitelist; exact protocol; checksum binding; no upper length bounds | Append-only `Ci7PilotActivation` row with server-resolved admin actor + reason | NONE — confirmed | CI7 pilot ops lifecycle; security-acceptance battery | `ci7-activation.test.ts` G2-G8 + `ci7-security-acceptance.test.ts` S5/S6 | **3** (+ contract pinned by security battery) |
| 18 | `/api/admin/ci7/pilot/status` | GET | 200 `{state{state∈5, currentStatus, reReviewRequired, note}, curated, pilot, events[]}` (actorAdminName exposed, id withheld) | Session + `requireAdmin` | n/a (GET) | none | none needed (zero input) | Read-only projection incl. operator reasons | NONE — confirmed | Pilot status dashboards; CI-7H reporting derives same state from same ledger | `ci7-activation.test.ts` G9 (exact event sequence) + S5 | **3** |
| 19 | `/api/admin/ci7/pilot/deactivate` | POST | eventType (DEACTIVATED/ROLLED_BACK), reason ≥10 → 201 `{eventId}`; deliberately NO approval gate ("turning the pilot OFF is always available") | Session + `requireAdmin` | not applied | none | same as activate minus scope | Kill-switch ledger row; never deletes | NONE — confirmed | Pilot kill switch / rollback drills; incident runbooks | `ci7-activation.test.ts` G5/G6/G8 + S5 | **3** (kill-switch availability is a safety guarantee — contract preserved) |
| 20 | `/api/admin/ci7/disagreements` | GET, POST | GET `?packId` → 200 `{summary, analyses[]}` (decisions embed reviewer ids/rationales; recordedByAdminName exposed); POST `{packId, reviewIds≥2 real rows, classification∈4, analysis≥20, flags}` → 201 `{analysisId}`; 400 phantom/cross-version; 409 no-genuine-disagreement | Session + `requireAdmin` (both handlers) | not applied | none | decisions NEVER taken from body — copied verbatim from ledger rows; append-only | Most privacy-laden response of the family (expert identities + verbatim rationales) — ADMIN-only audience | NONE — confirmed; **documented external consumer**: CI7-FINDINGS.md:9/:56 declares this endpoint the authoritative write/read path for the findings report | Findings-report process (operator-run); adjudication workflows | `ci7-disagreement.test.ts` E1-E6 (fabrication refused) + S5 | **3** (+ documented reporting consumer) |

### 3.5 External transport surface

| # | Route | Methods | Contract (summary) | Auth / Authorization | CSRF | Rate limit | Validation | Logging / sensitivity | Internal client | Potential consumers | Tests | Classification |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 21 | `/api/webhooks/livekit` | POST | LiveKit event JSON; 200 `{ok:true}` (+duplicate:true on redelivery, +skipped on unhandled); 400 missing id/room; **401 missing/invalid signature**; 503 unconfigured | **LiveKit JWT signature (HS256 vs api secret) + sha256 body binding** (`webhook-verify.ts:64-69`); no session (correct for S2S) | deliberately absent — replaced by signature + idempotency | none (signature is the gate; duplicates short-circuit) | event allow-list (5 types); unknown rooms/foreign identities SKIPPED, never mutate other sessions; timestamp clamping; single-use finalisation | `LiveKitWebhookEvent` rows record honest SKIPPED/FAILED; raw bodies/secrets never logged (verified) | NONE (by design — DB rows are the internal interface) | LiveKit Cloud servers (webhook registered per PHASE5_LIVEKIT_SETUP.md:40); side effects: CI-1B trigger, CI-3D cancel, CI-4G dispatch | `live-webhook-route.test.ts` (real SDK-signed JWTs: sig/tamper/missing 401, duplicates, reordering, finalisation) | **4** Server-to-server consumer — the only public provider callback; contract load-bearing for usage billing |
| 22 | `/api/auth/google/callback` | GET | Query `code&state(&error)`; every outcome redirects to `/#/auth` markers (`google_done/google_link/google_signup/google_error`) with OAuth cookies cleared | **state cookie↔query timing-safe compare + OIDC nonce + PKCE S256**; ID token fully verified (RS256 vs JWKS, issuer, audience, expiry, email_verified) | deliberately absent — cross-site redirect by nature; three independent bindings replace it | **yes** — `rateLimited(clientKey,'oauth-callback',20,60s)` | provider error mapping; required cookies; strict token chain; 10-minute pending TTL | Only error NAMES logged — code/state/tokens/email never logged | NONE (browser-facing; SPA consumes redirect markers) | Google authorization server redirecting the user's browser (redirect URI registered with Google) | `oauth-routes.test.ts` (state machine incl. CSRF mismatch) + `oauth-google.test.ts` (real crypto: forged sig, nonce, PKCE) | **2** External consumer (browser-redirect half of the OAuth flow) |

## 4. Classification summary

| Class | Routes |
|---|---|
| 1 — Active internal consumer | #6 report-view (and, beyond this surface, 215 of 237 routes have live internal callers) |
| 2 — External / automation consumer | #5 pilot-consent (documented ops-runbook workflow), #11 language/benchmark + #15 runs + #16 compare (benchmark automation), #12 audit-export (compliance), #22 google/callback |
| 3 — Administrator / curator workflow | #1, #2, #3 (knowledge packs), #7-#10, #13, #14 (ci5 governance), #17-#20 (ci7 pilot), #9 adjudications additionally carries the CI7-protocol documented consumer |
| 4 — Server-to-server consumer | #21 livekit webhook |
| 5 — No known consumer, contract preserved | #4 benchmarks/labels (sole open write path feeding CI-7 evaluation gates) |
| 6 — Candidate for retirement | **NONE** — zero routes qualify |

**Retirement finding: empty.** Do not classify an endpoint as dead merely because there
is no frontend caller — every uncalled route here is either a documented automation /
compliance / external-workflow consumer, a test-pinned governance surface with a planned
console tab, or a structural external callback. Several carry explicit invariants the
security-acceptance battery binds to (pilot kill-switch availability, expert-label seal,
consent gating, adjudication independence).

## 5. Contract-preservation guarantees observed (strengths)

- Every mutating governance route is append-only with actor attribution
  (server-resolved identity, never body-supplied — proven by forged-reviewer tests).
- Authorization layering is deliberate: ADMIN-only for admin surfaces; profile binding
  (never role) for reviewer qualifications, with explicit "an administrator is never
  automatically a qualified expert" enforcement; assignment binding for evidence access.
- Honesty rules are test-proven: honest non-run benchmarks (200 `ran:false`), no
  self-certification, verbatim-ledger decisions, checksum/version binding on approvals
  (409 on drift), masked evidence with deny-list + checksum, OAuth failures never
  escalate to sessions.
- External transports use real cryptographic authentication (LiveKit JWT+body hash;
  OAuth state+nonce+PKCE with full ID-token chain).

## 6. Gap register (what the audit found)

### 6.1 CSRF: `sameOrigin()` not applied to the audited surface's mutating handlers
The guard exists and is the established pattern in the auth/trust/career/pyq families,
but none of the 14 mutating handlers below calls it. Mitigation today is SameSite=Lax +
JSON content-type + role/assignment gates. **Addressed in CP-3** (additive guard; no
Origin header from non-browser callers passes; test harness already stubs it):
knowledge packs review (row 3), pilot-consent POST/DELETE (row 5), renewals POST (7),
renewals resolve (8), adjudications POST (9), language revoke (10) + benchmark (11),
assignments cancel (13) + reassign (14), benchmarks runs POST (15), ci7 activate (17) +
deactivate (19) + disagreements POST (20).

### 6.2 Rate limiting absent on bulk/cost-amplifier routes
audit-export (unbounded 10-ledger dump) and the two model-adapter triggers
(language/benchmark, benchmarks/runs POST) have no quota. **NOT changed in this
milestone**: adding limits would alter behavior for the automation consumers these
routes exist to serve (the owner's rules prohibit contract changes; rate limits are
behavioral). Recorded here as an owner decision with a recommendation (bounds + quota)
for a future owner-approved change.

### 6.3 Input-validation gap: `agentKind` on benchmarks/runs POST
Cast to a 9-value union but never runtime-checked; arbitrary strings persist verbatim.
**NOT changed**: strict rejection would 400 inputs that previously succeeded — a
request-contract change for the automation consumers of this route. Recorded as an
owner decision. (Everything else on the surface is zod-strict or lib-validated.)

### 6.4 Log hygiene gradient
report-view logs the full error object (`console.error('[api/ci5/reviewer/report-view
POST]', err)`) — the loosest of the surface; webhook logs `err.message`; OAuth callback
logs only `err.name`. None leaks request payloads or credentials. **CP-5** aligns
report-view to the conservative pattern (error name + message only).

### 6.5 Doc/code drift
`docs/PHASE5_SECURITY.md:21` claims malformed webhook bodies → 400; the route actually
returns 401 (`bad_body` folded into the signature-failure branch). **CP-5** corrects the
doc to match the code (doc-only change).

### 6.6 Test-coverage gaps
Six routes have lib-level-only or import-only coverage: renewals (7), renewals/resolve
(8), language/revoke (10), language/benchmark (11), audit-export (12), assignments/cancel
(13 — handler imported but never invoked). **CP-4** adds thin route-level
contract+authorization tests mirroring the established BF8/D8 style (401 anonymous,
403 wrong role, golden path, honest error codes). Additionally, webhook 503/400 branches
are untested and report-view route tests use mocked auth — recorded, not addressed
(mocked-auth route tests are the established harness pattern).

### 6.7 Status-code convention variance (recorded, not changed)
"no reviewer profile" surfaces as 403 (labels), 404 (pilot-consent), and 200+`{profile:
null}` (`reviewers/me`). Same condition, three conventions across one surface. Changing
codes would alter client-visible contracts → owner decision, not this milestone.

## 7. Safe governance implementation scope (what CP-3..CP-5 do)

Implemented (all justified by §6): sameOrigin guards + CSRF regression tests (6.1);
route-level contract/authorization tests (6.6); log hygiene (6.4); doc drift fix (6.5);
central registry with explicit lifecycle status (docs/api-surface-registry.json).

Explicitly NOT implemented (owner decisions recorded in §6.2/6.3/6.7): rate limits,
agentKind strict validation, status-code convention changes, audit-export bounding.
No route deleted; no request/response contract changed; no authorization weakened; no
schema/migration; no new dependency; no UI behavior change.

## 8. Validation performed (this document's audit phase)

- Reproducible census at audit baseline and current main (§1), worktree-compared.
- Full reads of 22 route files + every imported lib module + Prisma schema.
- Test-corpus sweep per route (evidence per row in §3).
- Caller sweep across `src/` (excluding `src/app/api`), `scripts/`, and the docs corpus
  for documented external consumers.

## 9. Implementation evidence (CP-3 / CP-4 / CP-5 — published checkpoints)

All changes were published on `feat/api-surface-governance-1` following the permanent
checkpoint cycle (IMPLEMENT → TEST → COMMIT → PUSH → VERIFY REMOTE SHA → UPDATE PR →
VERIFY CI → DURABLE CHECKPOINT). (Historical publication-time statement: PR #84 was OPEN/UNMERGED
for owner review at publication time; the completed merge sequence is recorded in §10.)

| Checkpoint | Commit | Scope | CI (push + pull_request) |
|---|---|---|---|
| CP-1 | `fc0d0a3` | P2 record correction (Phase 1) | both runs concurrency-cancelled — superseded by the green CP-2 head (content included there) |
| CP-2 | `8bdd3b2` | this audit record + registry | 47028368303 + 47028373636 SUCCESS |
| CP-3 | `5d6113a` | sameOrigin guards (14 handlers) + CSRF proof | 47029236875 + 47029243526 SUCCESS |
| CP-4 | `eba9660` | route-level contract/authorization suite (S1–S7) | push run 47030120573 concurrency-cancelled — superseded by the green CP-5 head (content included there) |
| CP-5 | `48d39a6` | report-view log hygiene + PHASE5_SECURITY drift fix | 47030259352 SUCCESS |

Test evidence (all local, foreground):

- New suite `tests/unit/api-surface-contracts.test.ts` (CP-4+S7, merged single
  registration set): **61 tests pass / 0 fail** — contract + authorization for the six
  gap routes (S1–S6) and the 14-handler CSRF proof (S7) binding the REAL sameOrigin
  implementation via a query-specifier module instance.
- Affected regression families (ci4-curator, ci5-domain-validation,
  ci5-review-assignments, ci5-benchmark-programme, ci7-cohort, ci7-activation,
  ci7-disagreement, ci7-security-acceptance, ci5-language-governance): **96 pass / 0
  fail** (after CP-4; 80/80 at CP-3).
- `ci5-report-audit` after the CP-5 log change: 8 pass / 0 fail.
- Lint: clean. TypeScript (`tsc --noEmit`): clean.

**Full-suite flake disclosure (pre-existing, proven on the baseline):** the complete
`bun test` run is timing-sensitive under concurrent load for five tests — OPS-1B worker
bootstrap B2/B3/B4 and two POST /api/materials contract tests. The exact same five
tests fail on the pristine baseline `deddaa2` (2224 pass / 5 fail / 1 skip) and on this
branch (2285 pass / 5 fail / 1 skip) with IDENTICAL failure sets; each passes in an
isolated file run (ops1-worker-bootstrap: 4/4; materials route suite green in CI). The
branch adds 61 tests over the baseline; every non-flaky test passes. Zero regressions
introduced by this milestone.

**Production build:** the local 4 GB sandbox previously OOM-killed the production build
(exit 137, disclosed in the upload-foundation-1 ledger); the authoritative build gate
is the CI pipeline, green on every published head above.

**Owner merge disclosed with head discrepancy:** the owner merged PR #84 at
2026-12-03T03:41:04Z while the branch head was `5d6113a` (CP-1 + CP-2 + CP-3) — merge commit
`b63e01c` (parents `deddaa2` + `5d6113a`), post-merge main gate run 47029528939 SUCCESS. The
checkpoints published AFTER that merge — CP-4 (`eba9660`), CP-5 (`48d39a6`), CP-6 (`c38a819`)
and the baseline-audit pin fixup (`519c4a1`) — were NOT included; they remain on
`feat/api-surface-governance-1`, which was reconciled with post-merge main by an ORDINARY merge
`2c68213` (no force/reset/rebase/deletion) and republished as a follow-up PR that was OPEN/UNMERGED
for owner review at publication time. Every claim above about CP-4..CP-6 applies to that follow-up
PR; the owner subsequently merged it (PR #85, 2026-12-03T04:20:12Z — final closeout in §10).

**Follow-up fixup (ledger-pinning baseline test):** the closeout's ledger append tripped the
`ci5-baseline-audit` pinning test (ledger pinned at exactly 38 entries). The fixup commit raises
the pinned count to 39, adds the `api-surface-governance-1` baseline assertions (PUBLISHED-AWAITING-
OWNER-REVIEW, PR #84 OPEN, never author-merged) and appends the closeout commit to the ledger's
commits array. No commit can contain its own SHA, so the fixup commit itself is recorded textually
in the ledger ciNote — the established per-milestone maintenance pattern for that test.

**Owner decisions recorded (not implemented here):** rate limits on cost-amplifier
routes (§6.2), agentKind strict validation (§6.3), no-reviewer-profile status-code
convention (§6.7), audit-export bounding (§6.2). Any of these would change
client-visible behavior and requires separate owner approval.

## 10. Final closeout (2026-12-03) — status COMPLETE

**Merge sequence (both merges by the owner, verified via the authenticated GitHub API):**

| PR | Merged at | Head | Merge commit | Scope |
|---|---|---|---|---|
| #84 | 2026-12-03T03:41:04Z | `5d6113a` | `b63e01c` (parents `deddaa2` + `5d6113a`) | CP-1 (P2 record correction) + CP-2 (audit record + registry) + CP-3 (sameOrigin CSRF guards) |
| #85 | 2026-12-03T04:20:12Z | `23782d0` | `54b8aa5` (parents `b63e01c` + `23782d0`) = live main | CP-4 (61-test contract/authorization suite) + CP-5 (log/doc hygiene) + CP-6 (closeout records) + ledger-pin fixup `519c4a1` + reconciliation merge `2c68213` + reconciliation records `23782d0` |

Historical fact preserved (not erased): **PR #84 did not contain CP-4..CP-6** — the owner merged
it while those checkpoints were still unpublished; that content entered main exclusively via
PR #85. The pre-closeout `finalMainSha` `b63e01c` remains the immutable historical record of the
#84 integration and stays an ancestor of live main.

**CI evidence (each verified via the authenticated API: `status=completed`, `conclusion=success`,
exact `head_sha` match):**

- PR-head CI #804: run `47033589662` SUCCESS on final PR #85 head `23782d0` (event `pull_request`).
- Post-merge main CI #805: run `47034483496` SUCCESS on final main `54b8aa5` (event `push`).

**Ancestry proofs:** every recorded commit — `fc0d0a3`, `8bdd3b2`, `5d6113a`, `eba9660`,
`48d39a6`, `c38a819`, `519c4a1`, `2c68213`, `23782d0` — AND both merge commits (`b63e01c`,
`54b8aa5`) were proven ancestors of live main `54b8aa5` via `git merge-base --is-ancestor`
(11-commit span `deddaa2..54b8aa5` fully accounted).

**Fresh branch reconciliation (owner directive: regenerate the census from fresh refs):** the
former 56/56 synchronization result targeted the previous main `deddaa2`. Fresh census
2026-12-03 ~04:30Z: 58 remote heads = `main` + 57 feature branches; 56 branches stale at
`deddaa2` (0 ahead / 11 behind) + this milestone's branch at `23782d0` (0 ahead / 1 behind).
Every branch tip was proven an ancestor of main BEFORE any push (57/57, zero unique work —
nothing overwritten). All 57 branches were fast-forward-synchronized to `54b8aa5` by ordinary
non-force pushes, and every changed remote SHA was independently re-verified by a fresh
`git ls-remote` (57/57 at `54b8aa5`, zero mismatches). Branch-health gate: "57 feature branches:
57 in sync, 0 ahead-only, 0 fast-forward candidates, 0 divergent, 0 unprovable — no branch
behind origin/main. Hygiene condition met."

**Gates:** the API-SURFACE-GOVERNANCE-1 milestone gate and the four existing repository gates
(`branch-sync-1`, `academic-catalog-1`, `product-consolidation-1`, `db-foundation-1-g0-phase1`)
were re-run on the closeout records — PASS (exact outputs in the ledger ciNote and the
closeout checkpoint record; no gate result was invented).

**Ledger state:** `docs/milestone-ledger.json` entry `api-surface-governance-1` — status
`COMPLETE`, `syncStatus` `SYNCHRONIZED`, `pr` → #85 MERGED with a `prHistory` array preserving
BOTH merges (#84 `b63e01c` CP-1..CP-3, #85 `54b8aa5` CP-4..CP-6), `mergeCommitSha`/`finalMainSha`
= `54b8aa5`, commits array = 8 feature commits (the two merge commits live in `prHistory` per the
schema), CI array = 8 runs (6 historical + #804 + #805). This finalization records commit is
published on `docs/api-surface-governance-1-closeout` (recorded textually — a commit cannot
contain its own SHA; established maintenance pattern).

Milestone `api-surface-governance-1` is COMPLETE.
