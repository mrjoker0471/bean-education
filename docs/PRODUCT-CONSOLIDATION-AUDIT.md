# PRODUCT-CONSOLIDATION-1 — Full-Repository Duplication Audit

Status: AUDIT COMPLETE (evidence gathered before any code change).
Baseline: `main` @ `4ab95cd1c3b2d6a54aea457bda3cd8c5f6e59d41` (post ACADEMIC-CATALOG-1, PR #65).
Branch: `feat/product-feature-consolidation-1`.
Companion design record: `docs/PRODUCT-INFORMATION-ARCHITECTURE.md`.

## 1. Scope and method

Product-wide consolidation milestone: find genuinely duplicated features, overlapping
screens, duplicate navigation destinations and fragmented architecture, then consolidate
into canonical experiences without removing distinct capabilities.

Audit surface (all inspected via direct file reads plus three parallel read-only
exploration passes over `src/` and `tests/`):

| Surface | Inventory |
|---|---|
| Route table | 48 route views in `src/lib/store.ts` (`Route` union + `not-found`), `parseHash`/`routeToHash` round-trip |
| View render switch | `src/app/page.tsx` lines 101–177 — every view mapped 1:1 to a component |
| View components | 48 files in `src/components/bean/views/` + `auth-view.tsx` (49 inventoried) |
| Persistent navigation | `header.tsx` (desktop `xl:` row + mobile Sheet; guest/signed-in/curator/admin sets), `footer.tsx` (9 links) |
| In-product navigation acts | every `navigate(…)`, `window.location.hash`, `href="#/…"` call site across `src/` (≈150 acts, tabulated per file) |
| Home surface | hero CTAs, "Where to begin" rows, 11 feature cards, audience splits, trust strip, final CTA |
| Dashboard & hub sub-navigation | dashboard cards/links, exam tabs, classes tabs, org (7 sections), group (6 tabs), employer (2 tabs), career hub quick actions |
| Services | 40+ `src/lib/` modules with importer counts; `src/lib/learning|riishe|ai-local|ci|livekit` directories |
| API surface | 237 route files matched against client callers |
| Tests | 153 unit test files mapped by feature prefix; navigation coverage today = `route-parse.test.ts` + `public-exp-routing.test.ts` |

Evidence rule: features were classified as duplicates only after comparing their actual
rendered content, data sources and actions — never by name similarity.

## 2. Duplication matrix

Actions used: `MERGE`, `REDIRECT`, `SHARE`, `RENAME`, `KEEP DISTINCT`, `REMOVE`, `FIX`.
Every FIX/REMOVE/SHARE below was re-verified by direct read of the cited lines.

### 2.1 Confirmed defects (must fix)

| # | Feature / workflow | Existing entry points | Existing routes | Implementations | Overlap / defect | Canonical destination | Action | Risk | Verification |
|---|---|---|---|---|---|---|---|---|---|
| F1 | Home "For teachers" path | `home-view.tsx:197` BEGIN_PATHS row (clicked :319) | `#/teach-apply` (literal) → `parseHash` default → **not-found** | `home-view.tsx:197` vs `store.ts:170-174` (only `#/teach/apply` parses) | Home page's primary teacher entry dead-ends on "Page not found" | `#/teach/apply` (`teach-apply`) | **FIX** literal to canonical hash | None — one string; no route widening | `public-exp-routing` begin-path test + browser click-through |
| F2 | CI-5 masked report evidence | `ci5-reviewer-governance.tsx:464` (openMaskedView) | client `POST /api/ci5/reviewer/assignments/report-view`; actual route `POST /api/ci5/reviewer/report-view` (`src/app/api/ci5/reviewer/report-view/route.ts`) | extra `assignments/` segment falls into the dynamic `[assignmentId]` route → masked evidence view always fails (`Masked view unavailable` toast) | Broken workflow; client contract (`{reportId}` → `{maskedView}`) matches the real route exactly | `POST /api/ci5/reviewer/report-view` | **FIX** client path (1 line) | None — route contract already matches; server untouched | `ci5-report-audit.test.ts` stays green; browser reviewer journey |
| F3 | Nav active state | header nav items | `#/materials`, `#/riishe` | `header.tsx:46` (`['workspace','materials','riishe']`), `:65` (guest `['materials','riishe']`), `:90` (Riishe item `[…,'materials']`) | TWO header items highlight simultaneously on `materials` and `riishe` (both guest and signed-in) — violates "avoid unrelated items becoming active together" | Single owner per view (see IA doc §4) | **FIX** via extracted pure navigation module (`src/lib/navigation.ts`): Riishe item owns `riishe*` + `topics`; workspace owns `workspace`+`materials` (signed-in); guest materials item owns `materials` | Navigation-only; no route/data change | new `navigation.test.ts` collision assertions + browser active-state check |
| F4 | Nav active coverage gaps | header | `#/institution/:org/groups/:gid`, `#/career/employer/:orgId`, `#/classroom/:id`, `#/teach/apply` (guest) | `header.tsx:50,51,63` | Deep org/group, employer workspace, live classroom and guest teacher-apply views highlight NO nav item (classroom gap found by the new navigation test suite) | Own by parent domain item | **FIX** `activeFor` extension (`institution-group`, `career-employer-org`, `classroom`, guest `teach-apply`/`teach-dashboard`) | None | navigation test + browser |
| F5 | Desktop/mobile nav parity | header | `#/bean` | `header.tsx:188` mobile-only; desktop nav `:159-170` lacks it | Desktop ≥1280px has no BEAN Intelligence entry (footer/home cards only); mobile has it — inconsistent IA | `#/bean` (`bean`) | **MERGE** into both navs via shared definition | Header width at exactly 1280px — measured in browser; CTA label fallback planned | browser at 1280/1440/1920 widths |
| F6 | Orphaned admin consoles | NONE (zero navigation acts to `#/admin/trust`, `#/admin/ci5-reviewers`) | `admin-trust`, `admin-ci5-reviewers` | `teacher-review-view.tsx:87` (Trust Center 2-hop), grep: zero refs to ci5-reviewers | Two full admin workspaces (Trust Center: 6 tabs; Reviewer Governance: reviewers/assignments/language/benchmarks/audits/verification) unreachable from any navigation | Administration menu (admin-only) | **SHARE** one role-gated "Administration" dropdown containing Teacher Review, Trust Center, Organizations, Career Moderation, Reviewer Governance + PYQ Studio (admins); curator-only accounts keep the top-level studio item | Role gating preserved (server still enforces); nav length reduced; all role sets fit at exactly 1280px (browser-measured) | browser admin journey + navigation test |
| F7 | Orphaned expert network | `#/experts` ZERO entries; `#/expert-apply` only from the orphaned directory; `#/reviewer` only as copy text | `expert-directory`, `expert-apply`, `reviewer-workspace` | `expert-directory-view.tsx:85`, `ci5-reviewer-governance.tsx:210` (copy only, and it names the WRONG route: says apply via `#/reviewer` instead of `#/expert-apply`) | CI-5/CI-6 expert-reviewer network has no discoverable entry point | `#/experts` (public directory) → `#/expert-apply` (application) → `#/reviewer` (approved reviewer workspace) | **FIX** discoverability: footer "Expert directory" link; `expert-apply` approved state gains "Open reviewer workspace"; governance copy corrected | None — additive links | browser + click test |
| F8 | Orphaned topics browser | NONE | `topics` | `store.ts:139-140`, `page.tsx:115` render it; nothing navigates there | Riishe-discovered topics index fully unreachable | Riishe AI domain | **FIX** contextual entries from workspace ("My Learning") and Riishe hub; Riishe nav item owns active state (`topics` added to its `activeFor`) | None | browser + navigation test |
| F9 | Legacy hash spellings | typed URLs / old bookmarks only | `#/riishe-research`, `#/riishe-research-session/:id` | parser branches `store.ts:133-136` accepted; `routeToHash` only ever emits `#/riishe/research[/…]` (`:282-285`); 0 literal usages of either alias in src/ | Two spellings for the same view; parser branch is dead surface | `#/riishe/research[/:sessionId]` | **REDIRECT** — `canonicalizeHash()` rewrites alias → canonical via `history.replaceState` (no history entry); parser keeps accepting both (backward compat) | None — aliases never emitted | route-parse tests (alias parses + canonicalizes) |
| F10 | Admin gate consistency | direct URL to `#/admin/ci5-reviewers` | `admin-ci5-reviewers` | `ci5-reviewer-governance.tsx` AdminCi5GovernancePanel renders for anyone (no client role check — server 403s only), unlike all other admin views (`admin-organizations-view.tsx:51,78`, `admin-career-view.tsx:74,83`) | Inconsistent client-side access surface | Admin-only | **SHARE** the standard client admin gate (EmptyState fallback) | None — server authorization unchanged | browser non-admin visit + existing tests |
| F11 | Home duplicate destination cards | home feature cards "Riishe AI" and "Interactive Learning Studio" | both → `#/riishe` | `home-view.tsx:67` and `:83` | Two cards, same destination — exactly the pattern the milestone targets (the interactive studio is a surface INSIDE the Riishe workspace, not a separate destination) | `#/riishe` — one card ("Riishe AI") | **MERGE** cards (11 → 10) | Home copy only | updated `public-exp-routing.test.ts` + browser |
| F12 | Home label/destination drift | home cards "Study Workspace" → `#/materials` (page h1 "My Materials"), "Personal learning intelligence" → `#/dashboard` (the intelligence hub is `#/learning`, which the dashboard itself links to as "Open hub") | `home-view.tsx:75,91` | Three names for the materials domain; intelligence card points at the aggregate dashboard rather than the named hub | Canonical names | **RENAME** cards: "My materials"; "Learning intelligence" now → `#/learning` (guest-compatible, so the sign-in badge moves off it — dashboard stays signed-in nav + post-auth) | Home copy only | updated tests + browser |
| F13 | Material organise/rename | workspace "Organise" dialog (`workspace-view.tsx:305-360`, title+subject+topic) and materials "Rename" dialog (`materials-view.tsx`, title only) — both `PATCH /api/materials/:id` via `api.renameMaterial` | `#/workspace`, `#/materials` | two hand-rolled dialogs, one endpoint, overlapping purpose | Duplicate form + duplicate modal markup | one shared `MaterialEditDialog` (`title` / `full` modes) | **SHARE** | UI-only; endpoint and payloads unchanged | browser both surfaces + build + tests |
| F14 | Verification badge copy | institution-view exports `verificationBadgeClass`/`verificationLabel` (`institution-view.tsx:56-82`); institution-org-view has private `verificationCopy` with the IDENTICAL label map (`institution-org-view.tsx:333-341`) | `#/institution`, `#/institution/:orgId` | same strings/classes implemented twice | Drift risk | `src/lib/institution-ui.ts` (already the client-safe institution presentation module) | **SHARE** | None — pure functions move | tsc + tests + browser |
| F15 | Dead component | none (zero imports) | — | `src/components/bean/classroom-intelligence/observer-controls.tsx` | grep across src/ + tests/: zero import sites; its API surface (`/api/teach/classes/:id/live/observer*`) stays untouched | — | **REMOVE** the component file only | None | build + tests |
| F16 | Dead exports | none (zero refs incl. tests) | — | VERIFIED by per-symbol grep before deletion: `teach.ts` (`BOOKING_STATUS`, `requireSignedIn`, `isProfileOwner`, `stringifyJsonArray`), `trust-dto.ts` (`toAdminTrustAction`), `career.ts` (`PROJECT_CATEGORIES`), `assessment-source.ts` (`isAssessmentSource`), `academic.ts` (`isValidAcademicVerificationStatus`) | obsolete exported surface; other candidate symbols proved in-file-used or test-covered on verification and were KEPT | — | **REMOVE** the eight verified-dead definitions only | tsc catches any missed reference | tsc + full tests + build |
| F17 | Wrong governance copy | Reviewer Governance empty state | — | `ci5-reviewer-governance.tsx:210` — "apply through #/reviewer" | Applications actually happen at `#/expert-apply`; `#/reviewer` is the workspace | `#/expert-apply` | **FIX** copy | None | browser |

### 2.2 Investigated and KEPT DISTINCT (verified different — not duplicates)

| # | Similar-looking surfaces | Evidence they are distinct | Decision |
|---|---|---|---|
| K1 | `learning` vs `dashboard` vs `goals` vs `progress` | learning = guest-compatible intelligence hub (`/api/learning/*` only); dashboard = signed-in aggregate (`/api/student/dashboard`) that links out; goals = full CRUD (`/api/student/goals`); progress = guest-scoped attempt stats (`/api/progress`). Dashboard embeds only a 4-stat slice of learning and never renders the full lists | KEEP DISTINCT — four scopes, two audiences |
| K2 | `learning` vs `workspace` vs `materials` vs `topics` vs `practice` | all five consume `/api/materials?guestId` but with different primary jobs: workspace = signed-in organise/library (no upload), materials = upload+processing pipeline, topics = topic index over analysed docs (`/api/riishe/topics`), practice = multi-doc generator config, learning = no document lists at all | KEEP DISTINCT; shared dialog (F13) + topics entries (F8) consolidate the genuine overlaps |
| K3 | `riishe` vs `riishe-research` vs `bean` | three different back-ends: `/api/riishe/generate|tests` (own documents), `/api/riishe/research*` (external cited dossiers feeding PYQ candidates), `/api/bean/chat` (exam-context chat) | KEEP DISTINCT — different data and purposes; hub links make the relationship clear |
| K4 | `catalog→exam→topic` vs `academic→course→paper` | government exam pipeline (`/api/exams|topics|tests`) vs academic pipeline (`/api/academic/*`); separate catalogues, permissions and practice starters — MANDATED separation per milestone rules | KEEP DISTINCT — explicit product requirement |
| K5 | PYQ Studio vs admin-trust vs admin-organizations vs admin-career vs ci5/ci6 governance | five consoles over disjoint domains (questions incl. academic / teacher trust / org verification / career moderation / reviewer governance); only admin-trust links onward to teach-review | KEEP DISTINCT consoles; SHARE one admin menu (F6) without merging the consoles |
| K6 | `institution-group` vs `institution-org` | group view = group-scoped filtered subset (+ roster/announcements) over the same org APIs; org view uniquely owns members/invitations/scheduling/grading/reports | KEEP DISTINCT (scopes differ) |
| K7 | career hub vs profile/portfolio/opportunities/applications/employer | strict hub→detail tree; employer workspace has disjoint endpoints (`/api/career/employer/*`) and roles; hub previews read the same endpoints the detail views manage | KEEP DISTINCT (summary vs management) |
| K8 | `career-market-ui` vs `career-ui` vs `employer-ui` | deliberate client-safe splits by audience (student vs marketplace vs employer/admin); `employer-ui` mirrors `career.ts` maps read-only | KEEP DISTINCT now; mirror-drift documented as follow-up |
| K9 | `exam-coverage.ts` vs `academic-coverage.ts` | declared mirror ("mirroring the discipline of exam-coverage.ts"); merging would couple government and academic coverage pipelines | KEEP DISTINCT — domain separation mandated |
| K10 | `my-reports` vs admin-trust complaints | owner-scoped read + add-info (`/api/teach/complaints`) vs admin investigation workflow (`/api/admin/trust/complaints*`) | KEEP DISTINCT |
| K11 | `class-detail` vs `classroom` | marketplace listing/booking page vs LiveKit live-session orchestrator | KEEP DISTINCT |
| K12 | terms vs privacy vs trust-policy | three static policy documents, same rendering stack (`PolicyPage`), zero content overlap | KEEP DISTINCT |
| K13 | expert-directory vs expert-apply | public ledger read (`/api/ci6/experts`) vs own application lifecycle (`/api/ci5/reviewers/me*`); complementary halves | KEEP DISTINCT; entry points added (F7) |
| K14 | teacher-apply vs teacher-dashboard vs classes TeacherPathwayCta | lifecycle vs management vs status-aware CTA; all read `/api/teach/application` but render different states | KEEP DISTINCT |
| K15 | Teach class lifecycle controls in teacher-dashboard vs institution-org | same endpoints, different scope (own classes vs institution classes) | KEEP DISTINCT (permissions differ) |

### 2.3 Potential overlap — documented, no action this milestone

| # | Finding | Why no action now |
|---|---|---|
| P1 | 24 API routes with no client caller (admin/ci5–ci7/knowledge surface) | Server surface preserved per non-negotiable rules ("preserve API contracts"); several are sibling admin endpoints reachable through the same consoles' future tabs. Documented in IA doc §7; removal would be a separate API-surface milestone |
| P2 | Three divergent upload implementations (materials XHR-progress, PYQ JSON-parse, expert evidence FormData) | Different transports (multipart + progress / client-parsed JSON / raw FormData). A shared uploader is a refactor with real regression surface across three flows — follow-up. **[RESOLVED — status update only, finding above unchanged]** This follow-up was delivered by UPLOAD-FOUNDATION-1: owner-merged via PR #82 (merge commit `d481086`, in main since post-closeout base `1a0a1ae`); compatibility gate recorded BEFORE implementation in `docs/UPLOAD-FOUNDATION-1-COMPATIBILITY-GATE.md` (full contract inventory for all three flows; verdict: primitives-only consolidation — auth wiring, response envelopes/status codes, quota vs rate-limit models, storage naming and the PYQ no-bytes design deliberately NOT merged); shared primitives live in `src/lib/upload/client.ts` with per-flow transport adapters preserved |
| P3 | ~10 hand-rolled list search/filter bars; only career centralised its filter logic | Each filters a different domain shape; a generic SearchBar would be weaker than the domain filters. Pattern-level duplication only |
| P4 | Two generations of loading/empty/error state handling (student views: Skeletons; admin surfaces: spinners + toasts) | Unifying is a broad UI refactor prohibited this milestone ("no broad refactors"); both generations are internally consistent |
| P5 | Spinner/badge/card-grid primitives re-implemented per view | Same as P4 — pattern-level; shared primitives are a follow-up |
| P6 | Client mirror maps (`types.ts` vs `*-dto.ts`, `teach-format.ts` vs `teach.ts`, `capabilities.ts` vs `institution.ts`) | Client/server boundary is deliberate (server-only modules must not leak into client bundles); codegen/shared pure module is a follow-up |
| P7 | `institution-org-view.tsx` (2,993 lines) and `riishe-view.tsx` (2,790 lines) monoliths | Splitting is a refactor, not consolidation; behaviour is correct |
| P8 | Duplicate fetch paths: progress data (`/api/progress` vs `studentDashboard.progress`), goals (embedded vs `/api/student/goals`) | Two shapes serve two audiences (guest vs signed-in); no cache layer exists (follow-up consideration, not duplication) |

## 3. Route and navigation inventory (summary)

- 48 route views; all reachable except the five orphan/defect destinations fixed above
  (`admin-trust`, `admin-ci5-reviewers`, `experts`+`expert-apply`+`reviewer-workspace` chain, `topics`).
- Header: 7 guest items / 10 signed-in items + Riishe item + mobile-only BEAN Intelligence
  + role-gated inserts (PYQ Studio, Teacher Review, Organizations, Career Moderation) + practice CTA + account.
- Footer: 5 platform links + 4 legal links.
- Home: 29 navigation acts (hero, 3 begin-paths, 11 cards, audience splits, trust strip, final CTA).
- Confirmed broken before this milestone: F1 (dead teacher path), F2 (CI-5 masked view),
  F3/F4 (active-state collisions and gaps), F5 (desktop gap), F6–F8 (orphans), F17 (wrong copy).

## 4. What this milestone does NOT do

- No API contract changes; no database migrations; no new dependencies.
- No removal of working capabilities (every orphaned feature gains an entry point; nothing is deleted except
  a dead component and zero-reference exports).
- No redesign of view internals, state-handling generations, or the two catalogue domains.
- No collapse of teacher/institution/employer/student/admin workflows — permissions and
  responsibilities differ by design.
