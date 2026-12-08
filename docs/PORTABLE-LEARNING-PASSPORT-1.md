# PORTABLE LEARNING PASSPORT 1 — implementation record

Milestone: `portable-learning-passport-1` (roadmap capability #10)
Audit: `docs/PORTABLE-LEARNING-PASSPORT-1-AUDIT.md` (committed at `3741136` BEFORE any application code, on verified base `903163f` = live `origin/main` byte-exact)

## 1. What was built

The selected vertical slice (audit §13): **Learner Passport v1 — assemble, understand, download, share-gate, verify** in the existing Learning hub.

1. **`bean-passport-v1` artifact** — a deterministic, versioned assembly of records that already exist: ACTIVE proof claims (referenced verbatim from `bean-proof-v1`, integrity re-verified) whose CURRENT engine output still satisfies the documented rule, and currently-valid institution credentials (stored ISSUED + not past expiry) for a claimed learner. Whole-passport integrity = SHA-256 over the canonical body (the twin/proof recipe, `sha256-canonical-json-v1`); `generatedAt` and privacy flags live outside the hash. Excluded records are named, reasoned and counted — never silently dropped.
2. **Owner API** — `GET /api/learning/passport` (the full honest view: artifact + per-record why-qualifies facts + exclusions + share state), `GET /api/learning/passport/download` (the artifact as an attachment — a privacy right, NOT a sharing action; creates no share state).
3. **Consent-gated sharing** — `POST /api/learning/passport/share` (explicit learner action; one-time code returned exactly once; only its SHA-256 hash stored in the ONE additive table `LearningPassportShare`; rotation kills the previous code; disable kills it immediately).
4. **Verification** — `GET /api/learning/passport/verify?code=…` (public-by-token, strictly read-only, rate-limited, no-store): current per-record facts — proof status/claimState/evidenceSuperseded/integrity per record (including records NOT in the current assembly, so revocation/supersession of a held artifact's entries is detectable, never hidden), credential status derived honestly (ACTIVE / EXPIRED / REVOKED).
5. **UI** — `PassportSection` in the Learning hub (below Proofs of Mastery): what qualifies and why, what was left out and why (named + counted), the three verification questions (integrity / authenticity / current truth), snapshot-vs-live, sharing exposures and the claw-back limitation, download, one-time code display, disable/enable.
6. **Learner lifecycle** — the share row joins the guest→account claim (`studentId` stamped, `guestId` never rewritten), the account-delete flow and the guest purge flow.

## 2. Files

- `prisma/schema.prisma` — additive `LearningPassportShare` model (one row per learner identity; tokenHash + consent timestamps only; NO passport content, NO identity fields).
- `prisma/migrations/20261212100000_portable_learning_passport_1/migration.sql` — additive-only CREATE TABLE + 2 indexes.
- `src/lib/learning/passport-dto.ts` — format constants (`bean-passport-v1` / v1 / `sha256-canonical-json-v1`), DTOs, `PASSPORT_SEMANTICS`, `PASSPORT_OFFLINE_RECIPE`, `PASSPORT_ISSUER_REQUIRED_FOR`, `PASSPORT_BODY_DISCLOSURES` (honesty disclosures are INSIDE the hashed body — a tampered artifact cannot silently drop them).
- `src/lib/learning/passport.ts` — pure engine: passport-salted pseudonymous learner ref, canonical body hash, id-free credential fingerprint, derived credential states (expiry is a derived current fact — never a stored rewrite), the documented proof re-check with the pinned mastery constants.
- `src/lib/learning/passport-service.ts` — deterministic assembly (recompute path for generation, strictly read-only path for verification), sharing consent lifecycle, verification.
- `src/app/api/learning/passport/{route,download/route,share/route,verify/route}.ts` — the four routes (ownership contract identical to the proof routes: `assertLearningOwner` fail-closed, `sameOrigin`, `rateLimited`, `no-store`).
- `src/components/bean/learning/learning-passport.tsx` + mount in `src/components/bean/views/learning-view.tsx`.
- `src/lib/api.ts` — three client functions.
- `src/app/api/auth/claim-guest/route.ts`, `src/app/api/auth/account/delete/route.ts`, `src/app/api/account/route.ts` — additive lifecycle joins for the share row.
- `scripts/seed-portable-passport-qa.ts`, `scripts/plp1-walkthrough-browser.sh` — disposable QA tooling (clearly labelled; nothing fabricated).
- Tests: `tests/unit/learning-passport-{core,service,routes,a11y,migration}.test.ts(x)` — 59 new tests.

## 3. Truth and evidence rules (compliance)

- All mastery values originate from the existing deterministic engines; eligibility reuses the documented `bean-proof-v1` rule and the pinned `mastery-semantics` constants — no new thresholds, no new proof kinds, no LLM-derived scores anywhere.
- Claims are referenced verbatim; the passport never re-derives, re-scores or edits an issued claim. Lifecycle changes only; the frozen claim and its hash are immutable.
- Revoked / superseded / expired / integrity-failed / unresolved / no-longer-strong records NEVER appear as achievements — they are excluded at generation with the honest reason and reported at verification with their current state.
- Integrity ≠ authenticity ≠ current truth, kept visibly separate in the artifact disclosures and the UI. A hash proves content integrity only; authenticity and current truth require BEAN's online verification; no issuer signatures exist and none are claimed (audit §10 — no home-grown scheme, no key lifecycle in scope).
- No compliance claim with W3C VC / Open Badges / CLR / xAPI / EDC — the artifact and UI state this verbatim (audit §11).
- No learner identity, attempts, answers, internal ids, verification codes (raw or hashed) or account-export content anywhere in the artifact or the verification response — test-pinned at the engine, service, route and wire levels.

## 4. Migration details

`20261212100000_portable_learning_passport_1` — additive only: one new table `LearningPassportShare` (`id`, `guestId` UNIQUE, `studentId?`, `tokenHash?`, `sharedAt?`, timestamps) + `LearningPassportShare_tokenHash_idx`. No existing table is touched. Proven in BOTH paths (`tests/unit/learning-passport-migration.test.ts`): empty-database deploy with exact columns/indexes, and existing-data preservation (pre-existing proof rows survive untouched; the new table starts empty; the guestId unique constraint holds; `prisma migrate diff --exit-code` = no drift).

## 5. Testing and evidence

- Full suite: `bun test --isolate` → **3059 pass / 0 fail across 209 files** (was 3000/204 pre-milestone; +59 tests / +5 files), including all pre-existing `bean-proof-v1`, `bean-export-v2`, credential, claim, deletion and migration suites green.
- New tests: core 17 (canonical hashing/tamper/pseudonyms/fingerprints/derived states/rule mirror/format honesty), service 12 (real isolated Prisma+SQLite: inclusion exactness, cross-time hash determinism, id-free privacy pins, credential lifecycle, regressed/integrity-failed exclusion, one-time code rotation/disable, read-only verification with row-count proof, cross-learner isolation, claim/deletion lifecycle), routes 13 (validation, ownership 403/fail-closed 503, no-store + attachment headers, consent gating, rotation, rate limits 429, wire-level privacy greps), a11y 7 + source pins, migration 5.
- `bun run lint` → 0 problems. `bunx tsc --noEmit` → 0 errors. `bun run build` → clean production build.
- Browser evidence: 13 genuine screenshots from the PRODUCTION standalone server (`docs/screenshots/portable-learning-passport-1/`) via `scripts/plp1-walkthrough-browser.sh` against the disposable `/tmp/plp1-qa.db` with clearly-labelled QA fixtures (`scripts/seed-portable-passport-qa.ts`, VERIFIED fixture questions, safe to delete): guest passport with the honest credentials note (01–02), download notice (03 — share rows stayed 0), one-time verification code (04), disable notice (05), how-it-works (06), live Record-proof→passport-update loop (07–08), claimed learner's valid credential + issuer facts (09), excluded revoked/expired credentials named and reasoned (10), mobile 390 (11–12), keyboard focus (13). End-to-end API checks against the standalone build: verify endpoint 200 with `integrityVerified=true` / ACTIVE / DEMONSTRATED / issuer BEAN Education; privacy grep CLEAN (no guestId, no studentId, no tokenHash, no answers, no correctIndex, no email); code after disable → 404; unknown code → 404; owner view exclusions [REVOKED 1, EXPIRED 1]. Disclosed: one walkthrough log line shows a MISS for the guest-note needle — a case-sensitivity issue in the walkthrough's own grep (the text renders capitalized and is visible in screenshots 01–02); the UI was unaffected.
- OPS-2 migration-count pins honestly updated 39 → 40 with the dated comment (the documented additive-migration pin-update pattern).

## 6. Security and privacy

- Sharing consent is explicit and revocable; codes are 256-bit `base64url`, returned once, stored only as SHA-256 hashes; rotation invalidates; disable kills immediately; verification is rate-limited per code hash (30/5min) and never writes.
- Ownership: every route passes `assertLearningOwner` (fail-closed 503; foreign claimant 403); the share row is guestId-bound and the claim flow stamps studentId without rewriting guestId, so consent stays with the correct learner.
- Downloading creates no share state (test-pinned: share rows stayed 0 after a real download click).
- Verification exposes only record facts for the code's own learner — no attempts, answers, identities, other learners' records, or share material (route-level text pins).
- Minor safeguarding boundaries unchanged: no under-18 accounts exist (DPDP §9 fail-safe), no directory, no public profile, no employer surface; the passport adds no identity collection.

## 7. Known limitations and extension points

- The artifact is a historical snapshot: it does not update, and BEAN cannot recall a file already downloaded or copied — disclosed verbatim in the artifact, the UI and the verification recipe.
- Authenticity remains issuer-held-records-based (online verification while sharing is enabled); a future signed-issuer variant is an extension point that must be separately specified with a real key lifecycle (audit §10) — the versioned format allows adding it without breaking v1 readers.
- One additive table was required for share-consent persistence; everything else reads existing tables with existing ownership filters.
