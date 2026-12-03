# API Surface Registry — central endpoint inventory and ownership metadata

Status: living registry introduced by API-SURFACE-GOVERNANCE-1 (PR #84).
Machine-readable census: `docs/api-surface-registry.json` (237 routes; regenerable —
counting rule documented in `docs/API-SURFACE-GOVERNANCE-1.md` §1).
Baseline: `main` @ `deddaa237c7a4dc0a2547d49bf6faba00ebb3143`.

## 1. Census

| Metric | Value |
|---|---|
| Route files (`src/app/api/**/route.ts`) | 237 |
| Routes with an internal client caller | 215 |
| Routes with no internal client caller (P1 census) | 21 + 1 revived (report-view, F2 fix) = 22 audited |
| Governance surface audited in depth | 22 |
| Retirement candidates | 0 |

## 2. Lifecycle status vocabulary

| Status | Meaning |
|---|---|
| `ACTIVE` | Has a live internal consumer; contract changes require owner approval via normal milestone rules |
| `ACTIVE-PRESERVED` | No internal caller today; contract deliberately preserved — documented external/automation/planned-console consumer or load-bearing invariant (audit §3, §4) |
| `RETIREMENT-CANDIDATE` | Candidate for removal pending separate owner approval — **none assigned** |

## 3. Domain ownership map

| API domain | Route prefix | Owning module / service | Governance notes |
|---|---|---|---|
| Auth & legal | `/api/auth/*`, `/api/legal/*`, `/api/privacy-request` | `src/lib/auth.ts`, `src/lib/oauth-google.ts`, `src/lib/legal-acceptance.ts` | CSRF guard applied; OAuth pair rate-limited; roles never raised via API |
| Account & privacy | `/api/account/*` | `src/lib/api.ts` client + auth lib | Data export/delete with confirmation contract |
| Student learning | `/api/student/*`, `/api/goals`, `/api/progress`, `/api/learning/*`, `/api/learn/*` | `src/lib/learning/*` | Guest/shared ownership model (`resolveOwnerScope`) |
| Practice & attempts | `/api/tests/*`, `/api/attempts/*`, `/api/exams/*`, `/api/catalog` | exam-coverage / assessment-source libs | Guest-scoped attempts; result checksum contract |
| Materials & Riishe | `/api/materials*`, `/api/riishe/*` | `src/lib/riishe/*`, upload foundation (`src/lib/upload/client.ts` primitives) | UPLOAD-FOUNDATION-1 consolidated transport primitives; contracts unchanged |
| PYQ curation | `/api/pyq/*` | `src/lib/pyq.ts`, roles (`requirePyqCurator`) | Role-gated; CSRF guard applied; audit-first batches |
| Academic catalogue | `/api/academic/*` | `src/lib/academic-server.ts` | MANDATED separation from exam pipeline (audit K4) |
| Teaching & trust | `/api/teach/*`, `/api/admin/trust/*` | `src/lib/teach.ts`, trust-quality libs | `requireAdmin` guard origin; complaint/appeal ledgers |
| Institutions | `/api/organizations/*` | `src/lib/institution*.ts` | Role-gated org/group/assignment surfaces |
| Career | `/api/career/*` | career libs | Employer role separation |
| Live classroom | `/api/teach/classes/*live*`, `/api/webhooks/livekit` | `src/lib/livekit/*` | Webhook = S2S signature-authenticated (audit row 21) |
| Classroom intelligence CI-1..4 | `/api/teach/classroom-intelligence*`, `/api/admin/classroom-intelligence/*`, `/api/admin/knowledge/*` | `src/lib/ci/*` | CI-4C curator surface: ADMIN + CI-5D qualification gate |
| CI-5 reviewer governance | `/api/ci5/*`, `/api/admin/ci5/*` | `src/lib/ci/fleet/*` (reviewers, assignments, expert-benchmarks, language-governance, re-review, report-audit) | Profile-binding authz; append-only ledgers; CSRF gap closed CP-3 |
| CI-7 pilot | `/api/admin/ci7/*` | `src/lib/ci/fleet/pilot.ts` | Activation state machine = append-only latest-event-wins; kill switch ungated by design |
| CI-6 expert network | `/api/ci6/*` | `src/lib/ci/fleet/reviewers.ts` | Public directory read vs application lifecycle split (audit K13) |
| BEAN intelligence | `/api/bean/chat` | riishe/ai-local libs | Exam-context chat |
| Ops | `/api/healthz` | `src/lib/health.ts` | External health probe |

## 4. Governance surface — the 22 audited routes

Full evidence tables: `docs/API-SURFACE-GOVERNANCE-1.md` §3. Summary:

| Route | Methods | Classification | Lifecycle | Tests |
|---|---|---|---|---|
| `/api/admin/knowledge/packs` | GET | 3 admin/curator | ACTIVE-PRESERVED | ci4-curator C5 |
| `/api/admin/knowledge/packs/[packId]` | GET | 3 admin/curator | ACTIVE-PRESERVED | ci4-curator C5 |
| `/api/admin/knowledge/packs/[packId]/review` | POST | 3 admin/curator | ACTIVE-PRESERVED | ci4-curator C4/C5, ci5-domain-validation D6 |
| `/api/ci5/reviewer/benchmarks/labels` | POST | 5 no-known-consumer | ACTIVE-PRESERVED | ci5-benchmark-programme BF2/BF3/BF8 |
| `/api/ci5/reviewers/me/pilot-consent` | GET,POST,DELETE | 2 external/automation (ops runbook) | ACTIVE-PRESERVED | ci7-cohort C1-C7, ci7-security-acceptance S5 |
| `/api/ci5/reviewer/report-view` | POST | 1 active internal consumer | ACTIVE | ci5-report-audit G1-G7 |
| `/api/admin/ci5/renewals` | GET,POST | 3 admin/curator | ACTIVE-PRESERVED | lib-level + CP-4 route-level |
| `/api/admin/ci5/renewals/[demandId]/resolve` | POST | 3 admin/curator | ACTIVE-PRESERVED | lib-level + CP-4 route-level |
| `/api/admin/ci5/adjudications` | POST,GET | 3 admin/curator (CI7-protocol consumer) | ACTIVE-PRESERVED | ci5-domain-validation D8 |
| `/api/admin/ci5/language/revoke` | POST | 3 admin/curator | ACTIVE-PRESERVED | lib-level + CP-4 route-level |
| `/api/admin/ci5/language/benchmark` | POST | 2 external/automation | ACTIVE-PRESERVED | lib-level + CP-4 route-level |
| `/api/admin/ci5/audit-export` | GET | 2 external/automation (compliance) | ACTIVE-PRESERVED | lib-level + CP-4 route-level |
| `/api/admin/ci5/assignments/[assignmentId]/cancel` | POST | 3 admin/curator | ACTIVE-PRESERVED | CP-4 route-level (was import-only) |
| `/api/admin/ci5/assignments/[assignmentId]/reassign` | POST | 3 admin/curator | ACTIVE-PRESERVED | ci5-review-assignments (real-route 403) |
| `/api/admin/ci5/benchmarks/runs` | GET,POST | 2 external/automation | ACTIVE-PRESERVED | ci5-benchmark-programme BF8 |
| `/api/admin/ci5/benchmarks/runs/compare` | GET | 2 external/automation | ACTIVE-PRESERVED | ci5-benchmark-programme BF8, lib BF6 |
| `/api/admin/ci7/pilot/activate` | POST | 3 admin/curator (+security battery) | ACTIVE-PRESERVED | ci7-activation G2-G8, S5/S6 |
| `/api/admin/ci7/pilot/status` | GET | 3 admin/curator | ACTIVE-PRESERVED | ci7-activation G9, S5 |
| `/api/admin/ci7/pilot/deactivate` | POST | 3 admin/curator (kill switch) | ACTIVE-PRESERVED | ci7-activation G5/G6/G8, S5 |
| `/api/admin/ci7/disagreements` | GET,POST | 3 admin/curator (CI7-FINDINGS consumer) | ACTIVE-PRESERVED | ci7-disagreement E1-E6, S5 |
| `/api/webhooks/livekit` | POST | 4 server-to-server | ACTIVE-PRESERVED | live-webhook-route |
| `/api/auth/google/callback` | GET | 2 external (browser redirect) | ACTIVE-PRESERVED | oauth-routes, oauth-google |

## 5. Owner decisions recorded (not changed by this milestone)

From `API-SURFACE-GOVERNANCE-1.md` §6 (details and evidence there):

1. **Rate limits** on audit-export / benchmark-run routes (cost amplifiers, unbounded
   export) — recommended future owner-approved change.
2. **`agentKind` strict runtime validation** on benchmarks/runs POST — would 400
   previously-accepted input; contract decision for owner.
3. **No-reviewer-profile status convention** (403 vs 404 vs 200+null across the ci5
   surface) — standardization would change client-visible codes; owner decision.
4. **audit-export bounding** (take/cursor) — alters the bulk-export contract; owner
   decision.
