# PORTABLE LEARNING PASSPORT 1 — MANDATORY PRE-IMPLEMENTATION AUDIT

Milestone: `portable-learning-passport-1` (roadmap capability #10)
Base main SHA at audit time: `903163fdfe8e1000835fb60995cc8ea04b7d857c` (live `origin/main`, byte-exact via `git ls-remote`)
Committed on branch `feat/portable-learning-passport-1` BEFORE any application code (the BA-1 precedent: audit commit `14ab732` preceded implementation `d606e38`).

---

## 1. Source-level findings (exact paths, symbols, data ownership)

### 1.A Comprehensive account export — `bean-export-v2`

File: `src/app/api/auth/account/export/route.ts` (857 lines). Symbol `EXPORT_VERSION = 'bean-export-v2'` (L8). Guard: `requireStudent()` (L25) — **signed-in students only**, 401 otherwise. Response assembled from 44 parallel Prisma reads over the owning `student.id`; every sub-select is an explicit column allow-list.

What it already exports (verified at source):

| Area | Rows | Source select | Notes |
|---|---|---|---|
| Profile | 1 | `db.student.findUnique` (L32) | includes **email, displayName, ageBand, interests, preferences** |
| Goals / attempts | N | `db.studyGoal`, `db.attempt` (L47, L52) | attempt scores + counts, no answer payloads |
| Documents | N | `db.studyDocument` (L60) | **metadata only** — no file bytes, no server paths |
| Riishe tests + chat turns | N | `db.riisheTest`, `db.riisheChatTurn` (L69, L74) | **full private conversation content** |
| Topic mastery (exam) | N | `db.topicMastery` (L81) | engine output incl. status/accuracy/evidence |
| Academic mastery | N | `db.academicTopicMastery` (L108) | same semantics, academic catalogue |
| Twin snapshots | N | `db.learningTwinSnapshot` (L116) | full deterministic `state` + fingerprint chain |
| **Proof records** | N | `db.learningProof` (L124) | claimJson + contentHash + lifecycle; **`verifyTokenHash` is NOT selected — no verification material leaves** |
| Document mappings | N | `db.documentTopicMapping` (L132) | truth status, provenance, evidence digests |
| Simulation runs | N | `db.simulationRun` (L141) | recorded decisions + server outcomes |
| Studio activities | N | `db.riisheStudioActivity` (L149) | self-study history |
| Research | N | `db.researchSession`, `db.researchPyqCandidate` (L159, L167) | private research workspace |
| Teaching data | N | `db.teacherProfile`, `db.classSession`, bookings, reviews, complaints, appeals (L177–213) | one account can be student AND teacher |
| Memberships | N | `db.organizationMembership` (L214) | institution roles |
| **Career credentials** | N | `db.careerCredential` (L225) | id, name, description, issuerOrganizationId, issuedDate, expiryDate, **status** |
| Legal + consent | N | `db.legalAcceptance`, `db.consentRecord` (L228, L233) | consent evidence trail incl. withdrawal |
| OAuth identities | N | `db.oAuthIdentity` (L239) | **metadata only — no tokens exist** |
| Classroom Intelligence | N | teacher reports, class summaries, disputes (L246–288) | AI-evaluation data |
| TIS | N | plan items, snapshots, audit events (L290–302) | aggregate snapshots only |
| FuturePath | N | goals, requirements, trajectories, events (L307–326) | learner-stated + deterministic |

Explicit privacy exclusions (verified absent from every select): `passwordHash`, session tokens, OAuth tokens, verification-token raw values, file bytes, server-side paths, employer `employerNotes`. Headers: `Content-Disposition: attachment` + `Cache-Control: no-store` (L846–850).

**Conclusion:** the privacy export already contains topic mastery, academic mastery, twin snapshots, proof records, career credentials, consent records and revocation/supersession state. **Do not create a second comprehensive export system.** The passport is a deliberately curated, learner-owned *shareable learning record* — a different product with a strictly smaller, purpose-bound payload. `bean-export-v2` contains direct identifiers (email), private conversations, mistake content including `correctIndex`, teaching data and institution roles; **none of it may leak into a passport** (§8 classification).

### 1.B Proof-of-Mastery system — `bean-proof-v1` (reuse, never duplicate)

Engine: `src/lib/learning/proof.ts` (392 lines); DTOs: `src/lib/learning/proof-dto.ts` (273 lines); service: `src/lib/learning/proof-service.ts` (653 lines); routes: `src/app/api/learning/proofs/route.ts` (list+issue), `verify/route.ts`, `[id]/share/route.ts`, `[id]/revoke/route.ts`, `[id]/artifact/route.ts`. Doc: `docs/PROOF-OF-MASTERY-AND-ABILITY-1.md`. Tests: `tests/unit/learning-proof-{core,service,routes,migration,a11y}.test.ts(x)`.

Verified facts:

- **Immutable claim** (`ProofClaimDTO`, proof-dto L104): schema/eligibility versions, kind, domain, scope, node, `demonstratedBand: 'STRONG'`, frozen evidence numbers, pinned `masterySemantics`, twin context, `eligibilityRule` verbatim. **No wall-clock, no learner ids, no attempt ids** (L115–120).
- **Canonicalization**: `canonicalJson` (keys sorted at every level, no whitespace, UTF-8) — the exact twin recipe; `claimContentHash` = SHA-256 over canonical claim (proof.ts L177–183). Algorithm name: `'sha256-canonical-json-v1'`.
- **Eligibility** (`assessTopicEligibility` + `PROOF_RULE_V1`, proof-dto L57): `masteryStatus === 'STRONG'` && `distinctEvidence >= MIN_EVIDENCE_QUESTIONS` && `verifiedBank >= 1`, from the EXISTING engines (`recomputeTopicMastery` / `recomputeAcademicTopicMastery`); the layer invents **no thresholds and exactly one kind** (`TOPIC_MASTERY_STRONG`). `buildProofClaim` refuses non-STRONG deterministically (proof.ts L213).
- **Lifecycle**: `LearningProof.status` ACTIVE | REVOKED | SUPERSEDED; at most one ACTIVE per (learner, node, kind) via unique `activeKey` (`prisma/schema.prisma` L2996); issuance transaction supersedes the previous ACTIVE; identical recompute → `IDENTICAL_ACTIVE` zero-write (proof-service L368–372); P2002 race handled honestly (L412–427).
- **Ownership**: rows carry `guestId` + optional `studentId` (schema L2956–2958); every route passes `assertLearningOwner(guestId)` (scope.ts L190 — fail-closed 503 on session-resolution failure, 403 foreign claimant, guest-bearer when unclaimed); mutations add `sameOrigin` + `rateLimited`; all private responses `no-store`.
- **Sharing consent** (`setProofSharing`, proof-service L459): enable creates/rotates a 32-byte `base64url` code returned **exactly once**; only its SHA-256 hash (`verifyTokenHash`) is stored; disable nulls the hash — the link dies immediately.
- **Verification** (`verifyProofByToken`, L517): public-by-token, read-only, **never recomputes** mastery (never writes); returns integrity + lifecycle + honest current truth (`DEMONSTRATED`/`REGRESSED`/`INSUFFICIENT_EVIDENCE`/`NOT_ASSESSED`/`NOT_ASSESSABLE`/`UNRESOLVED` via the SAME twin classifier `classifyTopicState` — proof.ts L301–308) + content-based `evidenceSuperseded` (L315–333) + 60-day `reviewRecommended` (`PROOF_REVIEW_CADENCE_DAYS` = the revision ladder's longest interval). Route rate-limits per code hash prefix (30/5min) and is always no-store.
- **Artifact** (`buildProofArtifact`, proof.ts L351): `format: 'bean-proof-v1'`, `PROOF_FORMAT_VERSION = 1`, issuer block with honest `verificationModel`, pseudonymous `learnerRefFor(guestId)` (sha256 `guestId:bean-proof-learner-ref-v1`, truncated — L83–86), `onlineVerifyUrl` filled only when the learner consented (service L500–503), `PROOF_OFFLINE_RECIPE` scoped to **integrity only**, `issuerRequiredFor` names authenticity/revocation/linkage, `privacy` flags hard-coded false. Route serves `attachment; filename="bean-proof.json"` no-store, owner-only.
- **Proven privacy discipline**: claims/artifacts never contain attempts, answers, ids or identities; the export omits `verifyTokenHash`; verification exposes one proof's facts only — no directory, no profile.

### 1.C Institution-issued credentials

Routes: `src/app/api/career/credentials/issue/route.ts` (96 lines), `[credentialId]/route.ts` (PATCH portfolio-share only), `[credentialId]/revoke/route.ts` (87 lines), list `credentials/route.ts`. Libs: `src/lib/career.ts` (`CREDENTIAL_STATUS = { ISSUED, REVOKED }` L30–33, `CREDENTIAL_REF_MAX = 200` L94, `appendCareerAudit` L177), `career-dto.ts` (`toCredentialDTO` L128 — includes issuer org id/name/displayName/**verificationStatus**), `career-schema.ts` (`credentialShareSchema` L124, `credentialRevokeSchema` L134 — written reason 10–1000 chars). Model: `prisma/schema.prisma` L1296 (`CareerCredential`).

Verified facts:

- **Issuance authorization**: caller must hold an active OWNER/ADMIN/INSTRUCTOR membership in the issuing organization (`requireOrgRole(... ORG_CREDENTIAL_ROLES)`); org must be BEAN-verified operational (`isOperationalOrg`); **EMPLOYER orgs cannot issue educational credentials** (L40–42). Recipient is a real `student`. A learner **cannot self-issue** — the route has no learner-set issuer path at all.
- **Audit trail**: every issuance and revocation writes BOTH `OrganizationAuditEvent` and `CareerAuditEvent` inside one transaction (`CREDENTIAL_ISSUED` / `CREDENTIAL_REVOKED`), with `issuedByMembershipId` / `revokedByMembershipId` persisted on the row.
- **Lifecycle**: status starts `ISSUED`; revocation requires issuer-org staff, a written audited reason, is **permanent** (no un-revoke; 409 on already-revoked); `expiryDate` is stored but **no automatic EXPIRED status exists** — expiry must be derived honestly at read time (a credential past `expiryDate` is still stored `ISSUED`). Anything presenting credentials must therefore derive `ACTIVE` / `EXPIRED` / `REVOKED` as a current fact and never render a stored `ISSUED` past its expiry as active.
- **Student side**: list route returns issued AND revoked rows truthfully; `portfolioShared` is an owner-only PATCH toggle; its only consumer today is the employer application snapshot (`isValidApplicationSnapshot` / `buildApplicationSnapshot` — bounded, never silently rewritten).
- **No out-of-session verification**: every credential route requires a signed-in session (`requireStudent`). There is **no public credential verification endpoint**, **no issuer signature**, and no external verification surface. Authenticity today = "BEAN's own records + audit trail say the issuing org issued this", checkable only inside a BEAN session. `SKILL_VERIFICATION_LABELS` = SELF_DECLARED | INSTITUTION_ISSUED | BEAN_ASSESSMENT_VERIFIED, and `career-schema.ts` L82–86 pins that a student can only ever set `SELF_DECLARED`.
- **Schema**: no FK on organization deletion beyond the direct relation; `onDelete: Cascade` on the student relation (credential rows die with the account).

### 1.D Learner ownership, consent and account lifecycle

- `src/lib/auth.ts`: scrypt password hashing; sessions = 256-bit tokens, SHA-256-hashed at rest, httpOnly SameSite=Lax cookies, 30-day sliding TTL; `sameOrigin` CSRF-lite; `resolveOwnerScope`/`ownedBy` dual-ownership fragment.
- `src/lib/learning/scope.ts`: `guestIdSchema` (8–64), `assertLearningOwner` (L190) — fail-closed ownership; `claimedStudentIdFor(guestId)` resolves the claimant through attempts.
- `src/app/api/auth/claim-guest/route.ts`: transactional `updateMany` over 20 learner tables with `where: { guestId, studentId: null }` — **rows already owned by another student are never overwritten**; `guestId` is never rewritten (auth.ts L162–166), so claim is idempotent and ownership-preserving. `learningProof` joins the claim (L70).
- Deletion: `src/app/api/auth/account/delete/route.ts` — preview counts (proofs included, L54) then transactional deleteMany incl. `learningProof` (L175); sessions cascade; credentials cascade via the schema FK.
- Guest purge: `src/app/api/account/route.ts` (DELETE, guestId-confirmed) — purges everything the guest owns incl. `learningTwinSnapshot` (L51) and `learningProof` (L53).
- Consent: `ConsentRecord` (schema L1871) — per-purpose granted/withdrawn; live purposes are `INSTITUTION_LEARNING_EVIDENCE_SHARE` (II) and the TIS purpose. Proof sharing consent lives on the proof row (`sharedAt`/`verifyTokenHash`), passport sharing will follow the same row-level pattern.
- Safeguarding: `src/app/api/auth/register/route.ts` L101–109 — **UNDER_18 registration is refused** (DPDP §9 readiness: no verifiable parental consent mechanism exists, so no under-18 personal-data accounts are created and nothing about a child is stored); `ageBand` is stored as `ADULT_18_PLUS` for all real accounts (L151); guests store no account data. The privacy view (`privacy-view.tsx`) already documents the no-identity-document policy.

---

## 2. Existing account-export and proof-format capabilities (summary)

- Private full-account export: `bean-export-v2` — complete, privacy-conscious, signed-in-only. **Exists. Do not duplicate.**
- Single-proof portable artifact: `bean-proof-v1` — canonical integrity, pseudonymous ref, consent-gated online verification, honest issuer-required disclosures. **Exists. Reuse its semantics verbatim; reference its claims — never re-derive them.**
- Passport aggregation across both domains + credentials: **MISSING** (nothing named "passport" exists in `src/` — verified by search; only doc/privacy-policy prose uses the word).
- The gap is therefore NOT "another export" but: (1) a versioned aggregation of already-eligible records, (2) per-record lifecycle honesty at generation and verification time, (3) a learner-controlled share/verify path for the aggregated artifact, (4) an understandable UI.

---

## 3. Credential issuer and lifecycle analysis (what a passport may honestly claim)

| Question | Source-verified answer |
|---|---|
| Who may issue? | OWNER/ADMIN/INSTRUCTOR of a BEAN-verified, operational, non-EMPLOYER organization (`issue/route.ts` L36–42) |
| Who may revoke? | Same role set in the ISSUING organization; permanent, audited written reason (revoke route L36–60) |
| Is issuance cryptographically signed? | **No.** `CareerCredential` stores issuer org id + membership ids + audit events; there is no key, signature or verification material anywhere |
| Can anyone verify a credential outside a signed-in BEAN session? | **No** — all credential routes require `requireStudent()`; no public endpoint exists |
| Can a learner self-issue? | **No** — no learner-set issuer path exists; student-settable skill labels are pinned to `SELF_DECLARED` |
| Does the stored status reflect expiry? | **No** — expiry must be derived at read time (`expiryDate < now` ⇒ report EXPIRED as a derived current fact) |
| What may a passport say about issuer authenticity? | Only: "this credential is recorded in BEAN's issuer-audited store as issued by organization X (verificationStatus Y)"; authenticity is established by BEAN's online verification, never by the artifact itself |

---

## 4. Field-level inventory — what can safely enter a passport

**Proof records (from `bean-proof-v1`, referenced verbatim — never re-derived):** claim JSON (already identity-free), `contentHash`, `proofSchemaVersion`, `eligibilityAlgorithmVersion`, lifecycle status at generation, issuedAt/revokedAt/supersededByProofId, node/label/scope display facts. Eligibility re-verified at generation time by the existing engines' recomputed output (a stale SUPERSEDED/REVOKED row is never included as active).

**Credentials (display facts only):** credentialName, credentialDescription (bounded 1000), issuedDate, expiryDate, credentialReference (bounded 200), status ISSUED, issuer org display name + org `verificationStatus` (BEAN's own verification of the org — truthfully attributed to BEAN). `issuerOrganizationId` internal id: **excluded** (internal identifier; the display name and BEAN-verified status are what a verifier needs; pseudonymization/id-minimization per §7).

**Passport-level:** format `bean-passport-v1` + version, generated facts (record counts, per-domain summary), pseudonymous learner reference (`learnerRefFor` recipe with a passport-specific salt), integrity block (passport hash over canonical body, `sha256-canonical-json-v1`), disclosures (what is included/excluded, snapshot-vs-live, claw-back limit), verification block (offline recipe + issuer-required-for + share state without secrets).

**Explicitly excluded from any passport byte:** email/displayName/any learner identity, password/session/OAuth material, verification codes (raw or hashed), attempts, answers, correctIndex, Riishe conversations, documents (metadata or bytes), notes, teaching data, memberships, applications, employer notes, career profile/skills/projects preferences, research/studio history, twin state JSON (fingerprint context only, as inside proof claims), consent records, audit events, internal ids beyond what the claim itself already carries, any record that is not currently ACTIVE (proofs) / currently valid (credentials).

---

## 5. Private account export vs shareable passport — the hard boundary

| Dimension | `bean-export-v2` (private) | Passport (shareable, consent-gated) |
|---|---|---|
| Audience | The learner (privacy right) | A verifier the learner chooses |
| Identity | Full (email, profile) | Pseudonymous reference only |
| Breadth | Everything owned (44 reads) | Only currently-eligible proofs + currently-valid credentials |
| Private content | Included (chats, mistakes incl. correctIndex, teaching, memberships) | Structurally absent — not filtered out of a bigger payload, never selected |
| Revocation semantics | n/a | Consented share link dies on withdrawal; BEAN cannot claw back a copied file (disclosed) |
| Freshness | Point-in-time dump of everything | Deterministic re-assembly; verification compares a held snapshot against live truth |
| Access | Signed-in session | Owner (guest-bearer or session) for generation/download; token for online verification |

The passport endpoint must never import the export payload; it selects its own bounded columns from the same owned tables (ownership filters identical to `learningProof` service queries + credential `studentId` via the claimed identity).

---

## 6. Gap / risk matrix (34 rows)

| # | Area | Finding | Class |
|---|---|---|---|
| 1 | Format | No aggregated, versioned passport artifact exists | MISSING |
| 2 | Format | Canonical-JSON SHA-256 recipe exists and is proven (twin + proofs) — reuse verbatim | EXISTS |
| 3 | Assembly | Proofs are listed per scope only; no cross-scope/cross-domain eligible assembly | MISSING |
| 4 | Assembly | Eligibility is recomputable via existing engines; issuance-time eligibility must be re-checked at passport build (stale ACTIVE rows re-validated) | PARTIAL |
| 5 | Assembly | Guest passports: proofs only (credentials are account-native) — honest disclosure needed | PARTIAL |
| 6 | Assembly | Claimed learner: guestId→studentId resolution via `claimedStudentIdFor` exists | EXISTS |
| 7 | Credentials | Stored status has no EXPIRED value; expiry must be derived at read time | PARTIAL |
| 8 | Credentials | Passport must include only ISSUED + unexpired credentials | PARTIAL (derivable) |
| 9 | Credentials | Issuer display facts + org verificationStatus available in `toCredentialDTO` | EXISTS |
| 10 | Credentials | `issuerOrganizationId` is an internal id — exclude from artifact; display name suffices | NEEDS-HARDENING (selection discipline) |
| 11 | Integrity | Per-claim contentHash travels inside each proof claim | EXISTS |
| 12 | Integrity | Whole-passport integrity hash does not exist | MISSING |
| 13 | Integrity | Verification must recompute BOTH claim hashes and passport hash | MISSING |
| 14 | Authenticity | No issuer signatures anywhere; authenticity only via BEAN online verification | MISSING (honestly out of scope; disclose) |
| 15 | Authenticity | Artifact must never imply issuer authenticity offline | NEEDS-HARDENING (disclosure text) |
| 16 | Current truth | Proof verification already reports honest current truth incl. staleness | EXISTS |
| 17 | Current truth | Credential current-truth (REVOKED/expired-after-generation) reporting is new | MISSING |
| 18 | Lifecycle | Proof revoke/supersede lifecycle complete | EXISTS |
| 19 | Lifecycle | Credential revocation permanent + audited | EXISTS |
| 20 | Lifecycle | A proof revoked/superseded AFTER generation must be surfaced by verification, not hidden | PARTIAL |
| 21 | Sharing | Per-proof share consent + one-time code + hash-only storage proven | EXISTS |
| 22 | Sharing | Passport-level share consent + token storage does not exist | MISSING |
| 23 | Sharing | Share state must survive guest→account claim (guestId never rewritten — binding by guestId works) | PARTIAL |
| 24 | Sharing | Share persistence needs ONE additive table (no generic KV store exists) | MISSING (additive migration justified) |
| 25 | Verification | Public-by-token proof verify route proven (rate-limit, no-store, read-only) | EXISTS |
| 26 | Verification | Passport verify endpoint (current facts per record) | MISSING |
| 27 | Verification | "Downloaded snapshot ≠ live record" distinction must be explicit in UI + artifact | NEEDS-HARDENING |
| 28 | Privacy | Account export never leaks into passport (separate bounded selects) | NEEDS-HARDENING (test-pinned) |
| 29 | Privacy | No identity fields anywhere in the artifact | NEEDS-HARDENING (test-pinned) |
| 30 | Privacy | `learnerRefFor` pseudonymization recipe exists; passport-specific salt avoids cross-artifact correlation | PARTIAL |
| 31 | Deletion | Account delete + guest purge already remove proofs; passport share rows must join both lifecycles | PARTIAL |
| 32 | UI | Learning hub hosts twin + proofs; a passport section fits the established pattern | EXISTS (placement) |
| 33 | UI | Understandable three-questions explanation (integrity/authenticity/truth) already rendered for proofs | EXISTS |
| 34 | Standards | No external-standard compliance may be claimed (§11) — versioned BEAN format with honest limits | NEEDS-HARDENING (labeling) |

Classes: EXISTS 11 · PARTIAL 11 · MISSING 8 · NEEDS-HARDENING 4 · OUT-OF-SCOPE (explicitly, §11/§13) — issuer cryptography, external-standard compliance, public directory, employer-facing discovery.

---

## 7. Data-flow diagrams (generation → download → sharing → verification → revocation → deletion)

### 7.1 Generation + download (owner only)
```
learner UI (Learning hub › Passport)
  → GET /api/learning/passport?guestId=…            [assertLearningOwner; no-store]
      ├─ recompute mastery (existing engines) → re-derive eligibility
      ├─ proofs: LearningProof rows (guestId, ACTIVE) whose claim still satisfies
      │    the documented rule → include claim verbatim + lifecycle facts
      ├─ credentials (claimed learner): CareerCredential (studentId via claimant,
      │    status ISSUED, expiryDate null|future) → display facts only
      ├─ excluded-counts summary (revoked/superseded proofs, revoked/expired creds)
      ├─ canonicalJson(passportBody) → SHA-256 → passportIntegrity
      └─ bean-passport-v1 artifact + human-readable explanation
  → GET /api/learning/passport/download              [same assembly; attachment]
        NO share state is created by generation or download (private by default)
```

### 7.2 Sharing (explicit consent; one-time code)
```
POST /api/learning/passport/share {guestId, enable}   [sameOrigin; rate-limited]
  enable=true  → random 32B code (returned ONCE) → sha256 → LearningPassportShare.tokenHash
  enable=false → tokenHash=null, sharedAt=null → link dies immediately
```

### 7.3 Verification (public-by-token; read-only)
```
GET /api/learning/passport/verify?code=…              [rate-limited per code-hash; no-store]
  ├─ tokenHash lookup → one learner's passport share (nothing else)
  ├─ re-run the deterministic assembly (current truth)
  ├─ recompute every claim contentHash + passport hash
  └─ return per-record facts: proofs (status now, claimState, evidenceSuperseded,
     hash match), credentials (status now incl. derived EXPIRED, REVOKED)
  Verifier holding a downloaded artifact compares its hashes/statuses against this
  response — drift is visible; the artifact itself is never trusted for truth.
```

### 7.4 Revocation paths
```
proof revoke (owner)        → verification reports REVOKED; artifact row stale (visible)
proof supersede (re-issue)  → verification reports SUPERSEDED + supersededByProofId
credential revoke (issuer)  → verification reports REVOKED (+ reason visible to learner in career UI)
credential expiry passes    → verification reports EXPIRED (derived); generation excludes it
share withdraw (owner)      → verify endpoint 404s for that code immediately
```

### 7.5 Deletion (existing lifecycle contracts, extended additively)
```
account delete  → learningProof deleteMany (L175) + careerCredential cascade
                + LearningPassportShare deleteMany (new, additive)
guest purge     → learningProof deleteMany by guestId (L53)
                + LearningPassportShare deleteMany by guestId (new, additive)
claim           → proofs already join the claim; passport share row stays guestId-bound
                (guestId never rewritten → correct learner keeps the row; foreign
                 claimants are rejected by assertLearningOwner 403)
```

Invariant across all flows: **no write ever mutates a frozen claim or hash**; lifecycle only.

---

## 8. Privacy classification

**Safe to include (no consent beyond generating the passport for oneself):** pseudonymous learner reference; proof claims (already identity-free, evidence-number-only); proof lifecycle facts; credential display facts (name/description/reference/dates/issuer display name/BEAN org verification status); format + integrity + disclosure blocks; excluded-record counts (numbers only).

**Include only inside the learner's own downloaded artifact and only reach a verifier through the learner's explicit share action:** everything above — the artifact is private by default; the online verification link exists only after explicit consent; the code is shown once.

**Never include:** email, displayName, any direct identifier; password/session/OAuth material; raw or hashed verification codes; exam answer keys; attempt records; private answer payloads; correctIndex; Riishe conversations; documents (bytes or metadata beyond nothing — excluded entirely); learner notes; internal ids (`issuerOrganizationId`, student ids, attempt ids); teacher/institution audit notes; memberships; applications; employer data; career profile/skills/projects; research/studio/simulation history; consent records; twin state JSON (only fingerprint context inside proof claims); unverified or pending offline work; anything not currently ACTIVE/valid; any searchable public profile.

---

## 9. Threat analysis

| Threat | Existing protection | Passport design response |
|---|---|---|
| Artifact tampering | claim contentHash recomputation (proofs) | whole-passport hash over canonical body; verify recomputes both; tampered artifacts fail honestly |
| Forged issuer / fabricated credential | credentials only via audited issuer route; no learner self-issue | passport embeds only issuer-audited rows; artifact explicitly does NOT prove issuer authenticity offline — authenticity requires BEAN online verification |
| Leaked verification link | code shown once, hash-stored, rate-limited, revocable (proven on proofs) | same mechanism at passport level; rotation kills old links; withdrawal kills immediately |
| Link brute-force / enumeration | 30/5min per-code-hash limit; 128-bit entropy codes | identical limits; codes never logged |
| Replay of stale artifacts | proof verify reports current truth + content drift | verification returns per-record current facts + hashes so a held snapshot's drift is visible; UI labels "historical snapshot" vs "live verification" |
| Revocation silence | proof verification detects REVOKED/SUPERSEDED; credential revoke permanent | same detection; EXPIRED derived from expiryDate; revoked/expired never described as active anywhere |
| Identity substitution | claims carry no identity; learnerRef is sha256-pseudonymous | passport carries a passport-salted pseudonym; no identity fields; verifier learns nothing about who the learner is beyond the claims |
| Cross-account read | `assertLearningOwner` fail-closed; claim never overwrites foreign rows | passport assembly/query identical ownership filters; share rows guestId-bound; 403 foreign claimant; test-pinned cross-account rejection |
| Account switching after claim | guestId constant across claim; share lookup by guestId keeps rows with the correct learner | same; share rows carry guestId (+studentId stamp for lifecycle), never re-bindable to another account |
| Account-export leak | separate endpoint, separate selects | passport selects its own bounded columns; tests pin absence of export-only fields (email, chats, mistakes) in the artifact |
| Passport-as-dossier (over-collection) | — | purpose-bound fields only; excluded-counts honest; §8 never-list test-pinned |
| DB compromise | tokens hashed at rest; scrypt passwords | share codes hashed; claims already carry no secrets |

---

## 10. Cryptographic integrity / authenticity design review

- **Integrity (proven, reuse):** canonical JSON (keys sorted at every depth, no whitespace, UTF-8) + SHA-256. Used identically by twin fingerprints and proof claims; offline-verifiable via the embedded recipe. The passport adds ONE hash over the assembled body — same recipe, same algorithm label `sha256-canonical-json-v1`. No new cryptography.
- **Authenticity (not present; honestly separated):** there are no issuer signatures for proofs (issuer-held records + per-proof consent tokens) and none for credentials (audited issuer records). Offline hash checks prove **content integrity only**. Authenticity ("BEAN issued/held this") and current truth (revocation, expiry, regression) are established **only** by BEAN's online verification endpoints. This separation is already the documented `bean-proof-v1` model (`issuerRequiredFor`, `PROOF_SEMANTICS.verification`) and the passport inherits it verbatim.
- **Signing (explicitly out of scope):** introducing issuer signatures would require a signing-key lifecycle (generation, protection, rotation, revocation, restoration, ceremony) that PLP-1 cannot safely deliver or test, and would create exactly the home-grown scheme the kickoff forbids. Revisit only as a separately-specified milestone with well-reviewed libraries and hardened key management; the passport format versions its integrity block so a future signed variant can be added without breaking v1 readers (schema versioning, no retrofit).
- **No secrets in artifacts:** share codes are generated, returned once, stored only as SHA-256 hashes; artifacts carry the verify URL template, never a code.

---

## 11. External interoperability standards assessment

Candidates evaluated against their current primary specifications:

| Standard | Version / source | Proof mechanism | What BEAN can map | Why not adopted for PLP-1 |
|---|---|---|---|---|
| W3C Verifiable Credentials Data Model 2.0 | W3C Recommendation (15 May 2024, w3.org/TR/vc-data-model-2.0) | REQUIRED cryptographic proof (Data Integrity / JOSE-COSE) over the credential; issuer identified by URI/DID | Field shapes could be expressed | Compliance requires issuer signatures + key lifecycle + DID/URI issuer identity + status infrastructure (StatusList). None exists; claiming compliance would be false |
| 1EdTech Open Badges 3.0 | 1EdTech OB 3.0 (built on W3C VC 2.0; 1edtech.org) | Mandatory VC proof; issuer profile required | Badge-like mapping is conceivable | Inherits all VC 2.0 signing requirements; also prescribes issuer profiles BEAN does not run. Field-name resemblance ≠ compliance |
| 1EdTech Comprehensive Learner Record 2.0 | CLR 2.0 (VC-based) | VC signing | Partial record mapping | Same blocker; targeted at institutional registrars |
| ADL xAPI | xAPI 1.0.3 (ADL) / IEEE 9274.1.1-2023 | LRS statement store + auth | Statements could mirror attempts | Requires an LRS service + provider credentials; statements ≠ verified mastery claims; new infrastructure |
| IMS Caliper Analytics | Caliper 1.1/1.2 | Event payloads to an event sink | Event mapping possible | Telemetry-shaped; opposite privacy posture; no verified-claim semantics |
| Europass / European Digital Credentials for Learning | EDC-L (Europass, VC-based) | VC signing | No | EU administrative model + signing; out of scope |

**Decision:** adopt a documented, versioned BEAN passport format `bean-passport-v1` (proposed identifier; format version 1), explicitly stating in the artifact and UI: no W3C VC / Open Badges / xAPI compliance is claimed or implied; interoperability is limited to (a) humans reading the JSON, (b) offline integrity re-verification via the documented canonical-hash recipe, (c) online verification through BEAN's consent-gated endpoint while BEAN hosts it. The label follows the `bean-proof-v1` precedent (`PROOF_FORMAT_ID` — "no external-standards compliance claimed"). No accreditation, certificate or external recognition is invented.

---

## 12. Minor-safeguarding and consent analysis

- No under-18 personal-data accounts exist (registration refuses UNDER_18 pending verifiable parental consent — DPDP §9 fail-safe); guests store no account data. Therefore no passport can be created for an identifiable minor through any current flow, and the passport introduces **no** new identity collection.
- The passport adds no public surface: no profile, no directory, no search, no employer discovery. Online verification exists only behind a learner-issued, revocable, single-record-scope code — the same boundary minors' future accounts would inherit.
- Institution access boundaries unchanged: institution aggregates and evidence sharing remain governed by their own consent purposes (`INSTITUTION_LEARNING_EVIDENCE_SHARE`, TIS) — untouched by this milestone.
- Guest→account claims keep records with the correct learner (`where guestId, studentId: null`, guestId never rewritten); a passport share row bound to guestId cannot be inherited by a different account (claimant mismatch → 403).
- Sharing disclosures render the claw-back limitation honestly: BEAN can revoke hosted verification at any time, but cannot recall a file already downloaded or copied by someone else.

---

## 13. Selected vertical slice (one, complete, high-value)

**Learner Passport v1 — assemble, understand, download, share-gate, verify** in the existing Learning hub:

1. **Assemble** — `GET /api/learning/passport` (owner-scoped, no-store): deterministic `bean-passport-v1` assembly from (a) existing ACTIVE proofs whose frozen claims still satisfy the documented rule against freshly recomputed engine output, and (b) claimed learner's currently-valid credentials (stored ISSUED + expiryDate null/future). Includes per-record lifecycle facts, whole-passport integrity hash, excluded-counts summary, and an honest inclusions/exclusions explanation. Guests get proofs-only passports with a truthful note; credentials require an account.
2. **Download** — `GET /api/learning/passport/download`: the same artifact as a versioned attachment (`bean-passport-v1.json`), always available to the owner (a privacy right, like the account export), creating no share state.
3. **Share-gate** — `POST /api/learning/passport/share`: explicit learner consent; one-time code (returned once, SHA-256-hashed into ONE new additive table `LearningPassportShare`); withdrawal kills the link immediately. No link exists without this action.
4. **Verify** — `GET /api/learning/passport/verify?code=…`: public-by-token, read-only, no-store, rate-limited; returns current per-record facts (proof status/claimState/evidenceSuperseded/hash-match; credential status incl. derived EXPIRED/REVOKED) so a held artifact can be compared against live truth. Never exposes identity, attempts, answers or unrelated records.
5. **Understand** — `PassportSection` below `ProofsSection` in `learning-view.tsx`: what is included/not included and why, who issued each credential, active/revoked/superseded/expired/stale states, the three verification questions (integrity / authenticity / current truth), snapshot-vs-live distinction, what sharing exposes, what revocation can and cannot achieve.

Rejected directions (with reasons): a full re-implementation of VC/OB issuance (§10/§11 — unsafe crypto + false compliance); embedding twin state JSON (privacy + not a learning record for external presentation); employer-facing passport surfacing (career scope creep + discovery risk); a service-worker "offline passport" (no offline current-truth exists — misleading); reusing `bean-export-v2` as the payload (§5 boundary).

Schema impact: ONE additive table (`LearningPassportShare`) — additive-only migration, fresh-DB tested, existing rows untouched. Everything else reads existing tables with existing ownership filters.

---

## 14. Explicit non-goals (12)

1. No W3C Verifiable Credentials / Open Badges / CLR / xAPI / EDC compliance claims or field-name mimicry.
2. No issuer signatures, DIDs, key management or any new cryptographic primitive.
3. No second mastery engine, no new thresholds, no new proof kinds, no eligibility broadening.
4. No second comprehensive account export; no import of `bean-export-v2` payloads.
5. No learner identity, profile fields or contact details in the passport.
6. No public profile, searchable directory, or employer-facing discovery surface.
7. No representation of revoked, superseded, expired, pending or offline-unverified work as active/verified.
8. No editing or re-signing of issued claims; lifecycle changes only.
9. No career-system changes (applications, opportunities, eligibility, employer surfaces) — credentials are read display-facts-only.
10. No Education Research Intelligence (#11) or later roadmap work.
11. No new scheduled jobs, telemetry, paid services or third-party dependencies.
12. No migration beyond the single additive share table; no destructive schema change of any kind.
