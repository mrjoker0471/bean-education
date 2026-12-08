# BEAN ANYWHERE 1 — AUDIT (mandatory pre-implementation)

Milestone: `bean-anywhere-1` · Branch: `feat/bean-anywhere-1` · Base: `8b831d74b1853218127d4717549d5e4bbe027670` (live `origin/main`, `git ls-remote` byte-exact at kickoff)

Status: **committed BEFORE any application-code change** (evidence: this file's commit precedes every implementation commit on the branch).

Method: source-level reading of the live tree at the base SHA, corroborated by live-server header probes and the repo's own test suite inventory. Every claim below names an exact file path and symbol. Nothing is assumed to exist; every "MISSING" verdict lists the search terms tried.

---

## 1. What the architecture actually is (ground truth)

### 1.1 Application shell
- `src/app/layout.tsx` — `RootLayout` (L21–58): fonts `Geist`, `Geist_Mono`, `Playfair_Display` via `next/font/google`; `viewport` export (`width: device-width`, `themeColor #0A0A0C`); `<html lang="en" className="dark">`; no `manifest` key in metadata; no ThemeProvider.
- `src/app/page.tsx` — default `Page` (L71): **single-route SPA**. ~40 view components (e.g. `HomeView`, `CatalogView`, `ExamView`, `TestRunnerView`, `ResultView`, `RiisheView`) statically imported and switched by `useAppStore(s => s.route)`. Loading state is a manual `!hydrated` spinner (L93–96, `role="status"`). Legal re-acceptance gate L85–101.
- `src/lib/store.ts` — `useAppStore` (L438), `init()` (L447), `navigate()` (L488): **hash-based client routing** (`#/view/param`) via a `hashchange` listener. Zustand v5 **without** the `persist` middleware; manual `localStorage` hydration.
- Routing boundary files (`loading.tsx`, `error.tsx`, `global-error.tsx`, `not-found.tsx`) — **MISSING** repo-wide (glob searched); zero `<Suspense>`, zero `React.lazy` / `next/dynamic`, zero `useTransition` in `src/`.
- `src/instrumentation.ts` — `register()` (L84) + `bootstrapDurableQueueWorkers()` (L41): three in-process durable queue workers; single Node process.

### 1.2 Network layer (the only data path today)
- `src/lib/api.ts` — `jsonFetch` (L203): plain `fetch`, JSON, throws on `!res.ok`. **No retry, no timeout, no backoff, no offline queue, no `cache:` option.** ~120 typed endpoint methods including `api.startTest`, `api.attemptState`, `api.autosaveAttempt`, `api.submitAttempt`, `api.attemptResult`. Repo rule (DEVELOPMENT.md): components never call raw `fetch`.
- `@tanstack/react-query@5.90.19` and `@tanstack/react-table` are declared in `package.json` but **imported nowhere** (dead dependencies). `next-auth@4.24.11` likewise declared, never imported — auth is fully custom.

### 1.3 The practice loop (the flow BA-1 targets)
1. **Start**: `POST /api/tests/start` (`src/app/api/tests/start/route.ts`, `bodySchema` zod `{guestId, templateId?, examId?, subjectId?, topicId?, type?, durationMin?}`) — server-side selection from **VERIFIED-only** rows (`SELECTABLE_QUESTION` in `src/lib/academic.ts`; `PRACTICE_MIN_QUESTIONS=4` in `src/lib/exam-coverage.ts`), marking scheme derived from real `patternJson`, `db.attempt.create({status:'IN_PROGRESS'})`. Resume-by-title: `findFirst({guestId, status:'IN_PROGRESS', title})`, else old attempt marked `ABANDONED`.
2. **Runner**: `GET /api/attempts/[id]?guestId=` (`src/app/api/attempts/[id]/route.ts` L21+) — questions **without** `correctIndex` (via `loadAssessmentRunnerQuestions`, `src/lib/assessment-source.ts`), `serverNow`/`endsAt`, `savedAnswers`; server auto-submits `TIMED_OUT` after `endsAt + GRACE_MS (120s)` (L36). `PATCH` (L160+, `autosaveSchema`) merges only attempt-owned ids, index validity via `isValidAnswerIndex` (`src/lib/answer-index.ts`). Locked practice topic masking: `runnerTitleFor` / `stripQuestionTopicNames` (`src/lib/exam-lock.ts`).
3. **Submit**: `POST /api/attempts/[id]` (L197+) — zod `submitSchema = {guestId 8–64, answers Record<string,int 0..5>, timeSpentSec 0..21600}`; answers filtered to `attempt.questionIdsJson`; private `scoreAttempt()` = **exclusively server-side scoring** (negative marking, per-topic tallies, out-of-range ⇒ skipped-never-wrong); then inline `recordAttemptEvidence(attemptId)` (`src/lib/learning/evidence.ts`).
4. **Idempotency**: the ONLY duplicate-submission contract is the status check at L197–199 — `if (attempt.status !== 'IN_PROGRESS') return … duplicate: true`. **No unique constraint on `Attempt`** (schema L227–268: indexes only, zero `@@unique`); two truly concurrent POSTs are read-then-act (last-write-wins on the same row; downstream evidence hooks are individually idempotent).
5. **Evidence honesty chain** (must be preserved by anything BA-1 adds):
   - `src/lib/learning/mastery.ts` — `recomputeTopicMastery`: deterministic replay of ALL submitted attempts (pages of 200, `(startedAt, id)` cursor), DISTINCT-question evidence, latest-answer-wins; `NOT_ASSESSED` is **never persisted** (row absence = not assessed); `INSUFFICIENT_EVIDENCE` < `MIN_EVIDENCE_QUESTIONS=5` distinct questions (`src/lib/learning/mastery-semantics.ts`).
   - `src/lib/learning/twin.ts` / `twin-service.ts` — `canonicalJson` + `fingerprintState` (sha256); `LearningTwinSnapshot` `@@unique([guestId, domain, scopeKey])`, version increments only on fingerprint change; five honest categories incl. `NOT_ASSESSABLE` (no verified bank ⇒ never a fabricated zero).
   - `src/lib/learning/proof.ts` / `proof-service.ts` — proofs only from server-recomputed STRONG mastery (≥5 distinct, ≥80%, verifiedBank ≥ 1); claim + `contentHash` frozen at issuance; `LearningProof.activeKey` unique.
   - **Client-supplied score fields do not exist** in any submission schema (verified: only `guestId/answers/timeSpentSec`).

### 1.4 Identity model (bearer guest, custom sessions)
- Guest identity: client-generated UUIDv4 in `localStorage['bean_guest_id']` (`src/lib/store.ts` `init()` L440–473, `resetGuestIdentity()` L557). Attempt routes authenticate by **bare `guestId` param/body match** (`attempt.guestId !== guestId → 404`).
- Sessions: `src/lib/auth.ts` — opaque 256-bit token, SHA-256 at rest (`Session.tokenHash`), `SESSION_COOKIE='bean_session'` httpOnly+SameSite=Lax+secure-in-prod, 30-day sliding TTL, `getSessionStudent`, `requireStudent`, `sameOrigin` CSRF-lite.
- Newer learning routes add `assertLearningOwner` (`src/lib/learning/scope.ts` L190–217): fail-closed 503 on session/claim lookup failure; 403 when a *different* signed-in account claimed the guestId. **Legacy surfaces (`/api/attempts/*`, `/api/tests/*`, `/api/progress`, `/api/materials/*`) do NOT use it** — documented bearer contract (`docs/PHASE3B_CORRECTIONS_RELEASE_REVIEW.md` L85–90).
- Claiming: `POST /api/auth/claim-guest` — one `$transaction` of `updateMany({where:{guestId, studentId: null}})` across 21 learner tables; only takes unclaimed rows; guestId never rewritten; idempotent.
- Sign-out: `POST /api/auth/logout` destroys the session row + clears cookie; client `authSignOut` keeps `guestId`. **No guest-identity rotation on account switch** (known split-ownership consequence documented below).
- Export/deletion: `GET/POST /api/auth/account/export` (`bean-export-v2`, 44 domains, excludes `passwordHash`, `no-store`), `POST /api/auth/account/delete` (password re-auth, rate-limited, transactional purge by `studentId`), `DELETE /api/account` (guest purge — unauthenticated bearer, flagged below), `ConsentRecord` per-purpose consent (`src/lib/legal-acceptance.ts`, `CI_CONSENT_PURPOSE`, `TIS_CONSENT_PURPOSE`, `II_CONSENT_PURPOSE` precedents).

### 1.5 Deployment
- `next.config.ts` — `output: "standalone"` (L51), `reactStrictMode`, security headers via `headers()` (L57), **no Cache-Control at config layer**, no middleware (none exists **by design** — `src/lib/learning/scope.ts` L6 states it).
- SQLite-only per `src/lib/env-startup.ts` (`DATABASE_URL` must be `file:`); CI (`.github/workflows/ci.yml`) runs `prisma migrate deploy` on a fresh disposable DB + `prisma migrate diff` drift gate + lint + `tsc --noEmit` + `bun test --isolate` + `bun run build`.
- 39 migrations; additive-only convention; per-feature migration test suites (`tests/unit/*-migration.test.ts`).

---

## 2. PWA / offline / installability — DEFINITIVE STATUS

**MISSING in full.** Searches run repo-wide (excluding `node_modules`, `.next`): `serviceWorker`, `service-worker`, `navigator.serviceWorker`, `sw.js`, `workbox`, `serwist`, `next-pwa`, `manifest.json|webmanifest|site.webmanifest|manifest.ts`, `beforeinstallprompt`, `SyncManager`, `background sync`, `navigator.onLine`, `'online'`/`'offline'` listeners, `indexedDB|idb|localforage`, `caches.` / `CacheStorage`.

| Check | Verdict |
|---|---|
| Service worker (any) | **MISSING** — only `public/pdf.worker.min.mjs`, a pdf.js *Web Worker* (not a SW) |
| Web app manifest | **MISSING** (no `manifest` in `src/app/layout.tsx` metadata; no manifest file) |
| Install prompt handling | **MISSING** (`beforeinstallprompt` zero matches) |
| IndexedDB / localforage / `idb` | **MISSING** everywhere |
| Cache Storage API | **MISSING** everywhere |
| Online/offline event handling | **MISSING** everywhere |
| Offline-first libraries in lockfile | **MISSING** |

## 3. Browser-storage inventory (EVERY client-persistence hit in `src/`)

| File — line | Key | Contents |
|---|---|---|
| `src/lib/store.ts` L451/454/560 | `localStorage['bean_guest_id']` | UUIDv4 guest identity |
| `src/lib/store.ts` L456–460 | `localStorage['bean_bean_settings']` | BEAN chat settings `{style, showSourceContext}` |
| `src/lib/reading-progress.ts` L36/47 | `localStorage['bean_reading_progress_v1']` | per-guest → per-document `{lastPage, maxPage, zoom, rotation, updatedAt}`, 300-doc LRU prune |
| `src/components/bean/views/settings-view.tsx` L81/86 | `localStorage['bean_guest_created']` | guest creation timestamp |
| `src/components/bean/auth-view.tsx` L274–556 | `sessionStorage['bean_signup_intent']` | OAuth round-trip intent (`STUDENT\|TEACHER`) |
| `src/lib/ai-local/detect.ts` L123 | `navigator.storage.estimate()` | read-only quota probe; nothing written |

**No identity, session token, cookie, mastery record, proof, or aggregate is ever written to browser storage today.** OAuth tokens are used transiently server-side and never persisted anywhere (`src/lib/oauth-google.ts`).

## 4. Cache-policy status

- 271 API `route.ts` files; **83 set explicit `Cache-Control`** (private data overwhelmingly `no-store` — e.g. `api/auth/me` L25, `api/learning/twin` L74, `api/learning/graph` L65); **91 GET routes set none** (live-probed: `curl /api/catalog` and an unauthenticated `/api/student/dashboard` return **no** `cache-control` header — Next 16 emits none for dynamic handlers). Notable unheaded private GETs: `api/student/dashboard`, `api/attempts/[id]`, `api/attempts/[id]/result`, `api/learning/overview`, `api/progress`.
- Correct existing patterns: `api/materials/[id]/file` = `private, max-age=300` (owner-checked), `api/pdf` = `private, max-age=3600`, account export = `no-store`.
- `Caddyfile` — plain `reverse_proxy`, no caching directives; no shared cache sits in front today, but nothing structurally forbids one. `guestId`-in-query-string convention (`src/lib/learning/scope.ts` L16) would turn any future shared-cache misconfiguration into a cross-user leak vector.
- `api/auth/google/callback` — GET redirect that sets `bean_session` + clears OAuth cookies with **no** `Cache-Control` (defense-in-depth gap).

---

## 5. Capability inventory: connected / partially connected / offline

| Capability | State today |
|---|---|
| Curriculum browsing, exam trees, topic pages (`/api/exams`, `/api/exams/[slug]`, `/api/topics/[id]`, `/api/learning/graph`) | Connected-only |
| Practice start (`POST /api/tests/start`, `/api/academic/tests/start`, `/api/riishe/tests/[id]/start`, `/api/learning/diagnostic`) | Connected-only |
| In-flight answering + debounced autosave (`PATCH /api/attempts/[id]`, `queueAutosave` in `src/components/bean/views/test-runner-view.tsx` L94–104, **silent-catch on failure**) | Connected-only; failures silently dropped, changes kept in React state only |
| Submission (`POST /api/attempts/[id]`) | Connected-only; failure → `submitError` + manual Retry (L133–142); **a network interruption does not lose answers already kept in memory, but a page reload before any successful autosave loses them** |
| Result + explanations (`/api/attempts/[id]/result`) | Connected-only |
| Mastery / twin / proofs (`/api/learning/*`) | Connected-only, `no-store` |
| Reading progress | **Partially persistent**: localStorage per guest (`bean_reading_progress_v1`), never synced server-side |
| Guest identity across reloads | Partially persistent (localStorage UUID) |
| Anything usable while offline (initial load OR mid-session) | **Nothing** — no SW, no offline shell, no local persistence for practice state |
| Sync of locally retained work after reconnection | **Nothing** |

---

## 6. Gap / risk matrix (31 rows)

Legend: **EXISTS** (implemented and adequate) · **PARTIAL** · **MISSING** · **NEEDS-HARDENING** · **OUT-OF-SCOPE** (deliberately not in BA-1, with reason).

| # | Area | Finding — file · symbol | Class |
|---|---|---|---|
| 1 | Offline | No service worker / manifest / install support anywhere (§2 searches) | MISSING |
| 2 | Offline | No IndexedDB / Cache Storage / offline queue anywhere | MISSING |
| 3 | Offline | No online/offline event handling; `navigator.onLine` zero matches | MISSING |
| 4 | Practice | In-flight answers live only in React state + debounced network autosave; reload with unsynced answers loses them (`test-runner-view.tsx` L94–104 silent catch) | NEEDS-HARDENING |
| 5 | Practice | Submit failure = manual retry with no local retention of the submit payload (`doSubmit` L117–142) | NEEDS-HARDENING |
| 6 | Practice | Runner cannot be re-entered after refresh when the network GET fails (`loadError` path L86–90) | NEEDS-HARDENING |
| 7 | Practice | `Attempt` model has zero `@@unique`; duplicate-submit protection = non-transactional status check (`prisma/schema.prisma` L227–268; `route.ts` L197–199) | PARTIAL (tolerated, race-unsafe) |
| 8 | Practice | No `rateLimited`/`sameOrigin` on `POST /api/tests/start`, `/api/attempts/[id]` POST/PATCH, `/api/academic/tests/start` (`src/lib/rate-limit.ts` used by auth/learning but not attempts) | NEEDS-HARDENING |
| 9 | Practice | `Question`/`Topic`/`Stage`/`Subject`/`Unit`/`AcademicQuestion` carry no `updatedAt`/`version` → clients cannot detect stale cached content | MISSING |
| 10 | Content | No licensing/entitlement/release-date model; `Resource.accessType PAID` is display-only (`prisma/schema.prisma` `Resource` L131; no gate references it) | MISSING |
| 11 | Content | Answer-key discipline is solid: VERIFIED-only selection (`SELECTABLE_QUESTION`), runner never includes `correctIndex` (`loadAssessmentRunnerQuestions`), result reveal owner-gated post-submission, curator surfaces role-gated | EXISTS |
| 12 | Content | Exam-lock topic masking (`isLockedPracticeAttempt`, `stripQuestionTopicNames`) — offline caching of runner content must not defeat this masking | EXISTS (constraint on BA-1) |
| 13 | Auth | Attempt routes authenticate by bare `guestId` bearer; no `assertLearningOwner` (`docs/PHASE3B_CORRECTIONS_RELEASE_REVIEW.md` L85–90 documents the contract) | PARTIAL |
| 14 | Auth | No guest-identity rotation at sign-in/sign-out → split ownership under one guestId across accounts (`src/lib/store.ts` `authSignOut` keeps guestId) | NEEDS-HARDENING |
| 15 | Auth | Claim takes any unclaimed guestId (no proof of control); claimant inferred from most-recent attempt (`scope.ts` `claimedStudentIdFor` L154–161) | PARTIAL |
| 16 | Auth | `DELETE /api/account` (guest purge) is fully unauthenticated bearer, no sameOrigin/rate-limit | NEEDS-HARDENING |
| 17 | Privacy | localStorage keys are enumerated and small (§3); no secrets/tokens ever in client storage | EXISTS |
| 18 | Privacy | No shared-cache exposure today (no SW/CDN), but 91 GET routes emit no Cache-Control; `guestId` in query strings would leak through any future shared cache | NEEDS-HARDENING |
| 19 | Privacy | `api/auth/google/callback` GET redirect sets cookies with no Cache-Control | NEEDS-HARDENING |
| 20 | Truth | Server-authoritative scoring exclusively (`scoreAttempt`); no client score fields in any schema | EXISTS |
| 21 | Truth | NOT_ASSESSED / INSUFFICIENT_EVIDENCE semantics pinned in `mastery.ts`/`mastery-semantics.ts`/`twin.ts` + schema comments | EXISTS |
| 22 | Truth | Twin fingerprint-idempotent snapshots (`canonicalJson`+sha256, `LearningTwinSnapshot` versioning) | EXISTS |
| 23 | Truth | Proof content-hash freeze + one-active invariant (`LearningProof.activeKey`) | EXISTS |
| 24 | Truth | Evidence hook `recordAttemptEvidence` is inline + idempotent (per-attempt replay; `MistakeRecord @@unique([attemptId, questionId])`) | EXISTS |
| 25 | Shell | No `error.tsx`/`loading.tsx`/`not-found.tsx`/Suspense anywhere; uncaught render error white-screens the SPA | MISSING |
| 26 | Shell | Monolithic client bundle: `page.tsx` statically imports ~60 views; no `next/dynamic` | NEEDS-HARDENING |
| 27 | Perf | No `next/image`; 2.6 MB raw brand PNGs + 1.26 MB pdf worker in `public/`; wordmark on auth stage | NEEDS-HARDENING |
| 28 | A11y | Strong aria density (1,556 hits/100+ files) + 6 a11y suites; **no skip link** despite `<main id="main">`; no `prefers-reduced-motion` | PARTIAL |
| 29 | Resilience | `jsonFetch` has no timeout/retry/dedupe; `@tanstack/react-query` installed but unused | PARTIAL |
| 30 | Ops | Empty-DB migration validation + drift gate + full test suite in CI (`.github/workflows/ci.yml`); 39 additive migrations; walkthrough screenshot precedent (`scripts/ii1-walkthrough-browser.sh` → `docs/screenshots/`) | EXISTS |
| 31 | Scope | PWA installable-shell + offline content packs + background sync | OUT-OF-SCOPE for BA-1 (see §9–§10) |

---

## 7. Data-flow diagrams

### 7.1 Connected learning (today — unchanged by BA-1)

```
Learner browser                         Server (source of truth)
────────────────                        ────────────────────────
startTest ──POST /api/tests/start──▶ VERIFIED-only selection → Attempt(IN_PROGRESS)
runner ────GET /api/attempts/[id]──▶ questions WITHOUT correctIndex + serverNow/endsAt
answer ────PATCH (debounced 800ms)─▶ autosave merge (attempt-owned ids only)
submit ────POST /api/attempts/[id]─▶ scoreAttempt (server-only scoring)
                                          └▶ recordAttemptEvidence (inline, idempotent)
                                              ├▶ recomputeTopicMastery (NOT_ASSESSED never persisted)
                                              ├▶ recordMistakes (@@unique attemptId+questionId)
                                              └▶ applyRevisionOutcome
result ────GET /attempts/[id]/result▶ correctIndex + explanation revealed (owner, post-submit)
mastery/twin/proof ──GET /api/learning/*▶ recomputed from server evidence only
```

### 7.2 BA-1 target: network-resilient practice loop (dashed = new)

```
                        CONNECTED                         INTERRUPTION
────────────────────────────────────────────────────────────────────────────
runner GET ok ──▶ render + ┄┄┄ local mirror saved (identity-bound, no answers keys)
answer ┄┄┄┄┄┄┄┄┄┄┄┄ draft updated locally (immediate) ┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄
         └──PATCH ok──▶ SYNCED chip                     │ offline: PATCH fails
                                                        │ → chip = LOCAL_ONLY
                                                        │ → answers kept in draft
submit ──POST ok──▶ SUBMITTED → result                 │ offline: POST fails (network)
                                                        │ → chip = PENDING_SUBMISSION
                                                        │   ("saved on this device,
                                                        │    NOT yet a test result")
                        RECONNECT (online event / retry)
                                                        │ flush order:
                                                        │  1. pending autosave (PATCH)
                                                        │  2. pending submit (POST)
                                                        │     server re-checks auth identity,
                                                        │     status/timing, question membership,
                                                        │     option validity, then scores
                                                        │  3. duplicate:true ⇒ adopt, clear pending
                                                        │  4. 4xx rejection ⇒ chip = REJECTED,
                                                        │     draft preserved, honest reason shown
                                                        │ server truth always wins on reconcile
```

**Invariants the target flow must uphold:** the server is the only writer of `Attempt` scoring state; a locally retained response is *pending until the authoritative server accepts it*; a rejection never erases the local response; local clocks never extend exam timing (client clock stays derived from the last `serverNow` offset; server-side `TIMED_OUT` authority is untouched); nothing offline-derived ever reaches mastery/twin/proof (those read only server-accepted attempts).

---

## 8. Storage and cache classification

| Class | Items | Rule |
|---|---|---|
| **Safe to cache locally (private, identity-bound, answer-key-free)** | In-flight attempt runner state (question text + options of the learner's own started attempt, saved answers, `endsAt`/`serverNow` offset, title); draft answers; pending-submit payload; reading progress (existing) | localStorage only, key namespaced by `guestId`; never in Cache Storage / never service-worker-shared; stripped of any field the runner route itself never sends (`correctIndex`, `explanation` are structurally absent) |
| **Cache only with constraints** | Nothing new in BA-1. (Catalogue GETs could be `private, max-age` cached in future, but **only after** content versioning exists — see gap #9 — and never via a shared cache while `guestId` rides in query strings) | Constraint recorded, not exercised in BA-1 |
| **Never cache** | Session cookie material (httpOnly cookie only; no JS-readable token exists to cache — keep it that way); any authenticated private GET (`/api/student/dashboard`, `/api/learning/*`, `/api/attempts/*`, `/api/organizations/*`, admin routes) in any shared cache; `correctIndex`/`explanation` before submission; curator question provenance incl. `answerKeyRef`; mastery/twin/proof payloads; org/institution aggregates; OAuth state/verifier/nonce cookies; another account's drafts | Enforced by: no SW in BA-1; no Cache Storage usage; identity-bound keys; `no-store` preserved on private routes |

---

## 9. Sync-integrity analysis

1. **Duplicates** — Submit idempotency rests on the server's `status !== 'IN_PROGRESS' → duplicate: true` path (L197–199). BA-1 flush retries are **single-flight** (reuse `submittingRef` semantics; one in-flight POST; retry only after resolution), so the pre-existing concurrency race (#7) is not widened by BA-1. Autosave is merge-idempotent (same PATCH payload re-applied = same row state). Evidence hooks remain idempotent per attempt.
2. **Stale content** — Curriculum/question content has no version fields (#9), so **BA-1 caches only a started attempt's own runner state with a `savedAt` timestamp**, treated as a mirror of server truth, never as fresh content; on reconnect the runner re-fetches authoritative state and the server (which re-validates question ids and status) decides. Offline packs are explicitly **not** built (non-goal) precisely because staleness is undetectable today.
3. **Expired entitlements** — There is no licensing model (#10), but the effective entitlement gates are: VERIFIED-only selection, `canPracticeInCourse` (academic), exam-lock timing/masking. All are re-evaluated **server-side at sync time**: the submit/autosave routes re-check attempt ownership (`attempt.guestId`), status/timing (`IN_PROGRESS`, `endsAt + GRACE_MS`), question membership (`questionIdsJson` filter), and option validity (`isValidAnswerIndex`). A locally retained response whose server context changed is therefore accepted-or-rejected by the server, never by the client.
4. **Account changes** — Drafts are keyed by `guestId` (the bearer identity the attempt routes already honor). Claim (`claim-guest`) transfers server rows without rewriting guestId, so drafts follow naturally. Account switching: flush runs **only** for the current session's `guestId`; drafts of another identity are never read, flushed, or displayed. Sign-out does not rotate guestId (#14 — pre-existing; disclosed; BA-1 does not expand the exposure: drafts live under the same guest bearer the attempts already use). `resetGuestIdentity` orphans old drafts locally; orphans are never uploaded because flush is current-identity-only and attempt ids are server-validated against the caller's guestId.
5. **Interrupted sync** — Flush order is autosave → submit; each step independent; a failed autosave keeps `LOCAL_ONLY` honest state without blocking a later submit (submit itself carries the full answer set, so a submit success makes prior autosave state irrelevant); a failed submit keeps `PENDING_SUBMISSION` with the exact payload; repeated retries cannot duplicate (server `duplicate: true`); a page reload mid-offline restores from the identity-bound mirror with honest chip states.

---

## 10. Proposed vertical slice (decision + reasoning)

**Chosen slice: a network-resilient learning and practice loop** — the kickoff's preferred direction, scoped by the audit to the **existing bank-practice runner** (start → answer → autosave → submit → result):

1. **Identity-bound local draft store** (`src/lib/offline/attempt-draft.ts`): localStorage-backed mirror of an in-flight attempt (questions/options/saved answers/endsAt/serverNow offset/title + honest sync state machine `SYNCED | LOCAL_ONLY | PENDING_SUBMISSION | REJECTED`), namespaced per `guestId`, schemaVersioned, no answer keys (structurally absent from runner payloads), explicit expiry (`endsAt` + grace), size-bounded, refresh/restart-survivable.
2. **Runner resilience** (`src/components/bean/views/test-runner-view.tsx`): on network-failure to load, restore the identity-bound mirror with a truthful "offline — locally saved" banner (server-truth refresh on reconnect); autosave failures stop being silently dropped — honest `LOCAL_ONLY` chip + retained changes; submit on network failure retains the exact payload as `PENDING_SUBMISSION` with explicit "not yet recorded" semantics; single-flight flush on reconnect; server rejection (`4xx`) → `REJECTED` chip preserving local work + honest reason; `duplicate: true` → adopt server result, clear pending.
3. **Reconciliation** (`src/lib/offline/flush.ts` + online-event subscription): bounded flush queue (autosave then submit), no parallel duplicate requests, no background loops, no timers beyond the existing runner cadence.
4. **Honest UI states** in the runner only — Available locally / not saved locally / saved-but-unsynced / syncing / accepted / rejected distinctions (kickoff §6) expressed as the chip states above; no claim that BEAN Education "works offline" beyond this loop.
5. **Tests** (focused, per repo conventions): draft-store unit tests (identity binding, versioning, expiry, answer-key absence assertion, guest isolation); runner-flow tests with network-failure injection (offline entry, retention across simulated reload, reconnect flush, duplicate submit, rejection preservation, no-offline-mastery invariants); full regression suite unchanged elsewhere.

**Why this slice:** it is the highest-value smallest safe unit — a learner's work survives poor connectivity with zero truth degradation (the server pipeline remains the only writer of verified evidence); it needs **no schema changes, no migrations, no service worker, no new infrastructure, no paid services**; it reuses the existing idempotent submit contract; it is fully testable end-to-end in a browser (offline toggle + reload) and unit-testable with the repo's mock-module conventions.

**Why NOT the alternatives (reasoned scope decision):**
- *Service-worker app shell / installable PWA*: a shared SW cache is the single highest-risk surface for the §5 red lines (authenticated-response leakage, cross-account inheritance); "offline from initial load" without offline content would mostly serve an empty shell; deferred until content versioning (#9) and a deliberate cache-classification design exist.
- *Offline content packs*: impossible to do safely today — no content version fields (#9) make staleness undetectable; no licensing/entitlement model (#10) makes per-content authorization undetectable; exam-lock topic masking (#12) would be defeated by pre-fetched topic-labeled packs. Explicitly out of scope.
- *Mastery/twin/proof offline*: forbidden by the learning-truth rules — these pipelines read server-accepted attempts only; nothing to build.
- *Global cache-policy sweep* (91 unheaded GET routes): real hardening, but a separate cross-cutting change; not bundled into the offline slice to keep BA-1 minimal (recorded as future work).

---

## 11. Privacy, security and correctness threat table

| # | Threat | BA-1 mechanism |
|---|---|---|
| T1 | Session token / secret cached in browser storage | No token exists in JS-reachable storage today (httpOnly cookie); BA-1 stores only attempt mirrors + drafts; asserted by test (no `bean_session`, no token material in any written key) |
| T2 | Private learner graph / mastery / proof / aggregates leaked via shared cache | No service worker, no Cache Storage; all BA-1 storage is private localStorage namespaced per guest; nothing shared |
| T3 | One account inherits another account's pending work | Drafts keyed by current `guestId`; flush only for the active session's identity; server re-checks `attempt.guestId` on every sync; test-pinned cross-identity isolation |
| T4 | Offline responses silently become mastery/proof | Impossible by construction: mastery/twin/proof read server-accepted `Attempt` rows only; client cannot write them; BA-1 adds no write path; test-pinned (offline submit stays pending until server accepts) |
| T5 | Locally calculated score presented as server-verified | Client renders zero scores; result view is a server route; pending states explicitly labelled "not yet recorded" |
| T6 | Duplicate verified attempts from retries | Single-flight flush + server `duplicate: true` idempotency; test-pinned (duplicate sync creates no second server attempt) |
| T7 | Rejection erases local work | `REJECTED` state preserves the draft; honest reason surfaced; never represented as accepted |
| T8 | Local clock tampering extends exam time | Client clock remains offset-derived; server `endsAt + GRACE_MS` authority untouched; server auto-`TIMED_OUT` unchanged |
| T9 | Client-supplied mastery numbers / identities / entitlements trusted | None accepted: submission schema unchanged (`guestId/answers/timeSpentSec` only); identity = server-side cookie session or validated guest bearer; entitlement re-checked at sync |
| T10 | Answer keys / scoring rules in offline storage | Runner payloads structurally exclude `correctIndex`/`explanation`; draft store asserts their absence in tests |
| T11 | Restricted content (unverified/rejected questions, masked topics) cached | Draft mirrors only what the runner route already served for the learner's own started attempt (VERIFIED-only, masked title preserved); no prefetch of new content |
| T12 | Storage sprawl / quota abuse | One draft per in-flight attempt + explicit expiry (`endsAt`+grace) + schemaVersion + bounded payload; cleared on accepted submit |
| T13 | Third-party services / telemetry | None added; no new dependencies |

---

## 12. Explicit non-goals for BA-1

1. **No service worker, no web app manifest, no installability, no background sync.**
2. **No offline content packs / pre-downloadable learning content** (blocked by #9 staleness, #10 licensing, #12 masking).
3. **No offline mastery, twin, proof, or any locally computed learning verdict.**
4. **No changes to scoring, evidence, mastery, twin, or proof pipelines** (read-only respect).
5. **No new routes, no schema/migration changes, no new dependencies, no paid services.**
6. **No redesign of screens outside the practice runner**; existing visual identity preserved.
7. **No claim that BEAN Education as a whole works offline** — the resilient loop covers the started-attempt practice flow only.
8. **No changes to auth, claiming, export, deletion, or consent flows** (their pre-existing hardening gaps #14–#16 are recorded, not bundled).
9. **No global cache-policy sweep** (#18/#19 recorded as future hardening).
10. **No parallel work on Portable Learning Passport or later roadmap capabilities.**
