# PROOF-OF-MASTERY-AND-ABILITY-1 — implementation record

Milestone: `proof-of-mastery-and-ability-1` · branch `feat/proof-of-mastery-and-ability-1` · base: verified `origin/main` `6f86a3cfe8c0df25b83a98d99f46301069d811e0` (LEARNING-DIGITAL-TWIN-1 owner-merged via PR #92, post-merge CI 47478782285 SUCCESS).

## 1. What was built

BEAN Education's genuine, evidence-backed Proof-of-Mastery and Proof of Ability system: **private-by-default, learner-controlled proof records** that state exactly what a learner has demonstrated, against which documented criteria, with which evidence numbers — never exaggerating what they know.

- **Evidence-backed proof records** (`LearningProof`, additive migration `20261206090000_proof_of_mastery_and_ability_1`): each record connects a claim to the actual Learning Digital Twin context, the existing mastery rows and the immutable Attempt evidence; the claim content (`claimJson`) and its integrity hash (`contentHash` = SHA-256 over canonical JSON) are **frozen at issuance** — only lifecycle fields (status, revocation, supersession, sharing consent) ever change.
- **Deterministic, documented eligibility** (v1 supports exactly ONE capability kind, `TOPIC_MASTERY_STRONG`, because it is the only capability the current evidence system can genuinely establish): eligible iff the existing engine holds `STRONG` (≥ 5 distinct answered questions, ≥ 80% accuracy over distinct questions — the pinned `mastery-semantics.ts` constants, reused verbatim), the topic is assessable (≥ 1 verified bank question), and the node resolves in the current catalogue. The rule string is embedded verbatim in every claim.
- **Honest states everywhere**: demonstrated / insufficient / regressed / unassessed / unassessable / unresolved (catalogue dropped the node) — verification re-reads the CURRENT mastery row and classifies it with the SAME twin classifier, so a proof never claims a state the current evidence does not support.
- **Verification that separates three questions** (rendered verbatim in the UI disclosure): integrity (content hash — checkable offline), authenticity (the issuer holds this exact record — needs the issuer), and truth (what the current evidence shows — re-read at verification time). Revoked, superseded, stale-evidence (`evidenceSuperseded`, computed by CONTENT comparison) and review-recommended (60-day cadence reusing the existing revision ladder's longest interval) are all detected; nothing "expires silently".
- **Learner control and privacy**: proofs are private by default; sharing = explicit consent (the one-time verification link is shown once; only the SHA-256 hash of the code is stored; disabling kills the link immediately; re-enabling rotates the code); revocation with a two-step confirmation; no public profile or searchable proof directory anywhere; verification reveals only claim facts and evidence numbers — never attempts, answers or the internal learner identity.
- **Portable format**: `bean-proof-v1` — versioned JSON export with the frozen claim, integrity block, pseudonymous learner reference (`bpr_…`, sha256-derived, not reversible), the documented offline integrity recipe, and honest privacy flags. No external-standards compliance is claimed.
- **Connected experience**: one accessible section below the Learning Digital Twin in the existing `#/learning` hub — what you can prove now (with evidence numbers), what you are working toward (specific missing requirements, bounded), what you have issued (status chips, consent wording, artifact download).

## 2. Audit findings and architecture decisions (recorded before implementation)

Audit of merged main `6f86a3cf` (graph + twin + mastery + identity contracts):

1. **Mastery truth already exists** — `recomputeTopicMastery` / `recomputeAcademicTopicMastery` (evidence-weighted, latest-answer-wins, 5-question threshold) and the twin classifier `classifyTopicState`. Decision: the proof layer introduces **no second mastery engine and no new thresholds**; eligibility is a documented boolean rule over the engines' output; the twin classifier maps the current state at verification time.
2. **The fingerprint recipe is fixed** — the twin's `canonicalJson` + SHA-256 is the canonicalization precedent. Decision: proofs reuse the exact recipe (`canonicalClaimJson`) so the offline recipe is real and reproducible; `mastery-semantics.ts` remains the single source of thresholds.
3. **Volatile time must stay OUT of the integrity hash** — the twin keeps `computedAt` outside its state. Decision carried further: the claim's evidence anchor is **content only** (`lastActivityAt` — derived from attempt content — not the mastery row's wall-clock `computedAt`, which an idempotent recompute can bump). A test proves an idempotent recomputation is never mistaken for an evidence change; the initial design that anchored on `computedAt` was corrected during development and the lesson is recorded here.
4. **Ownership contract is settled** — `assertLearningOwner` (fail-closed 503 / foreign-claimant 403 / guest-bearer), `guestIdSchema`, academic `canViewCourse` visibility, `no-store` on private payloads, `sameOrigin` + `rateLimited` on mutations, guestId-in-body for POSTs (the established learning-POST pattern). Decision: five minimum routes, all on that contract; zero new auth concepts.
5. **Lifecycle touchpoints are enumerated** — claim-guest stamping, privacy export, account deletion, guest purge (the twin added the 4th pattern). Decision: proofs join all four; export carries `learning.proofs` with hashes (raw verification codes are NEVER exported); deletion preview counts proofs in the learning category.
6. **Tokens: hash-at-rest is the repo rule** (sessions, invitations). Decision: the verification code is returned exactly once at share time; the issuer stores only its SHA-256; rotation kills the previous link.
7. **No invented capabilities**: v1's only kind is the existing STRONG band. Future kinds (diagnostic-verified, exam-scored abilities) are recorded as extension points, never claimed.

## 3. Truth and evidence rules (compliance)

- No LLM anywhere in the eligibility, claim, verification or sharing path; every authoritative value is computed server-side from real records.
- Reading/page views/AI conversations/generated content never contribute to eligibility — only submitted attempts over verified bank questions (via the existing engines).
- No progress scores, direction labels, predictions, credentials or equivalences are invented; the UI's honesty doctrine pins ban internal/availability/degraded/prediction language.
- `PROOF_SEMANTICS` (eligibility / verification / privacy / honesty) is rendered verbatim in the section's disclosure.

## 4. Files

| Area | Files |
|---|---|
| Pure engine | `src/lib/learning/proof.ts` (eligibility, claim + canonical JSON + hash, verification facts, artifact, learnerRef, review cadence, bounded tree walk) |
| DTOs + versions | `src/lib/learning/proof-dto.ts` (schema/algorithm/format versions, claim/record/artifact/verification DTOs, `PROOF_SEMANTICS`, `PROOF_RULE_V1`, offline recipe) |
| Service | `src/lib/learning/proof-service.ts` (list + eligibility, issue with supersede/identical-refusal/P2002 convergence, revoke, share/unshare, artifact, token verification — read-only) |
| Routes | `src/app/api/learning/proofs/route.ts` (GET list+eligibility, POST issue), `[id]/revoke`, `[id]/share`, `[id]/artifact`, `verify` (public-by-token) |
| UI | `src/components/bean/learning/learning-proofs.tsx` + mount in `src/components/bean/views/learning-view.tsx` below the twin |
| Client | `src/lib/api.ts` (learningProofs, issueLearningProof, revokeLearningProof, shareLearningProof, learningProofArtifact) |
| Schema | `prisma/schema.prisma` (model `LearningProof`) + `prisma/migrations/20261206090000_proof_of_mastery_and_ability_1/` |
| Lifecycle | claim-guest stamping, `learning.proofs` export section, both deletion flows |
| QA | `scripts/seed-learning-proof-qa.ts`, `scripts/verify-learning-proof-browser.sh`, `docs/screenshots/proof-of-mastery-and-ability-1/` (12 screenshots) |
| Tests | `tests/unit/learning-proof-{core,service,routes,a11y,migration}.test.*` + compat/pin updates |

## 5. Migration details

`20261206090000_proof_of_mastery_and_ability_1` — additive-only: one `CREATE TABLE IF NOT EXISTS "LearningProof"` (immutable `claimJson` + `contentHash`; lifecycle columns; `topicRefId` internal resolution aid) + the unique `LearningProof_activeKey_key` (nullable — one ACTIVE record per learner/node/kind, unlimited history) + three owner/token indexes. No existing table is touched. Validated on empty deploy, idempotent redeploy and existing-data preservation (tests prove rows byte-identical). Rollback story: proofs are derived statements — the table can be dropped and re-issued through the same deterministic rules; no curriculum or evidence data is affected.

## 6. Testing and evidence

- **5 focused suites**: `proof-core` (25: deterministic eligibility incl. the small-sample 4-of-4 refusal, canonical-JSON/hash determinism, refusal to fabricate, tamper detection, content-based staleness incl. idempotent-recompute-is-not-supersession, artifact privacy + offline reproducibility from the artifact alone, twin-consistent provenance), `proof-service` (10, real Prisma + SQLite: issue through the real engine, zero-write identical refusal, claim immutability through revocation, consent lifecycle with dead links + rotation, supersession after genuine evidence change, verification is read-only, owner isolation, lifecycle), `proof-routes` (16: validation, ownership 403/503, no-store, deterministic 422/409/404, one-time link semantics, minimal-facts verification, artifact headers + foreign 404), `proof-a11y` (14: mounted markup + source pins incl. banned-language scan), `proof-migration` (4: empty deploy, unique-activeKey race semantics, existing-data preservation).
- Lifecycle compat updated: claim/export/delete/purge counts, `learning.proofs` export assertions; ledger pin 42→43; migration-chain pin 33→34; phase3d preference stubs extended.
- `bun test --isolate` full suite green; lint + `tsc --noEmit` clean; production build green.
- **Genuine browser evidence** (12 screenshots, `docs/screenshots/proof-of-mastery-and-ability-1/`): isolated throwaway DB + the labelled QA fixture; desktop + mobile; a REAL second proof recorded through the UI; the REAL one-time verification link captured; the public verification endpoint verified end-to-end (`integrityVerified: true`, `no-store` header confirmed); the two-step revoke confirmation (not clicked); keyboard focus.

## 7. Security and privacy

- Ownership: every route validates `guestId` (schema) + `assertLearningOwner` (fail-closed); mutating routes add `sameOrigin` + per-learner rate limits; the verify route is rate-limited per presented code (hash prefix in memory).
- Privacy: proofs private by default; verification links are opt-in, one-time-disclosed, hash-at-rest, rotatable, killable; verification responses contain only claim facts + evidence numbers (tests pin the absence of guest/student ids, attempt records and answer keys); artifacts carry a pseudonymous learner ref.
- Integrity: canonical-JSON SHA-256 over the claim; server verification recomputes and detects alteration; the offline recipe is honest about what it can and cannot prove.

## 8. Known limitations and extension points

1. v1 supports exactly one capability kind (`TOPIC_MASTERY_STRONG`). Diagnostic-verified or exam-scored abilities are future kinds — the kind field, rule-version field and refusal path are ready for them without schema change.
2. Verification reads the persisted mastery state (kept fresh by the evidence hook on every attempt submission); it does not trigger recomputation by design (a verification link must never write to the learner's data).
3. The review cadence reuses the revision ladder's longest interval (60 days) — a documented reuse, not new policy; `reviewRecommended` is advisory only.
4. The artifact is `bean-proof-v1` JSON with offline INTEGRITY verification only; authenticity and current-state always require the issuer. No external standard (W3C VC, etc.) is claimed or implied.
5. Academic proofs work through the same engine and tables (domain-qualified node ids, `AcademicTopicMastery`, academic visibility); the QA fixture exercises the exam domain, and the service tests prove the domain separation at the table level.
