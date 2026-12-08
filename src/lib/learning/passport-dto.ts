// ─── Portable Learning Passport DTOs (PORTABLE-LEARNING-PASSPORT-1) ────────────
// The passport is the learner-owned export of ALREADY-EXISTING verified
// learning records: proof claims issued by the existing bean-proof-v1 system
// (referenced verbatim — never re-derived, never re-scored) and display facts
// of currently-valid institution-issued credentials. It is a deliberately
// curated, versioned, integrity-verified artifact — NOT a copy of the private
// account export (bean-export-v2) and NOT a new proof engine.
//
// Versioning contract (mirrors proof/twin):
//   • PASSPORT_SCHEMA_VERSION — shape of the passport body. Bump on
//     incompatible change.
//   • PASSPORT_FORMAT_VERSION — the portable export format ("bean-passport-v1").
//
// Integrity contract: `passportHash` = SHA-256 over the canonical JSON of the
// passport BODY (same recipe as the twin and the proofs: keys sorted at every
// level, arrays unchanged, no whitespace, UTF-8). Wall-clock generation time,
// format headers and privacy flags live OUTSIDE the hashed body (the same
// separation the proof record uses for its volatile columns).
//
// Interoperability honesty (audit §11): this format claims NO compliance with
// W3C Verifiable Credentials, Open Badges, CLR, xAPI or any external standard.
// A hash proves content integrity, nothing more. Issuer authenticity and
// current truth (revocation, supersession, expiry, regression) are established
// ONLY by BEAN's consent-gated online verification.

import type { ProofClaimDTO } from './proof-dto'

/** Shape of the passport body (the hashed content). */
export const PASSPORT_SCHEMA_VERSION = 1

/** Portable export format identifier (no external-standards compliance claimed). */
export const PASSPORT_FORMAT_ID = 'bean-passport-v1'
export const PASSPORT_FORMAT_VERSION = 1

/** Integrity algorithm — the SAME canonicalization recipe the twin and proofs use. */
export const PASSPORT_INTEGRITY_ALGORITHM = 'sha256-canonical-json-v1'

/**
 * Current credential truth as reported at generation and verification time.
 * Derived from the stored ISSUED/REVOKED status plus the expiry date — the
 * career system stores no EXPIRED status of its own, so expiry is always a
 * derived current fact, never a stored rewrite.
 */
export type PassportCredentialState = 'ACTIVE' | 'EXPIRED' | 'REVOKED'

/** One proof record inside the passport (the bean-proof-v1 claim, verbatim). */
export interface PassportProofEntryDTO {
  /** The immutable claim, referenced verbatim from the proof system. */
  claim: ProofClaimDTO
  /** sha256 over the canonical claim JSON (the proof system's own integrity value). */
  contentHash: string
  /** Lifecycle status at generation time — only ACTIVE proofs are included. */
  status: 'ACTIVE'
  issuedAt: string
  /** Honest review guidance reusing the documented proof cadence (60 days). */
  reviewRecommendedAfter: string | null
}

/**
 * One credential inside the passport — display facts only. No internal ids
 * (`issuerOrganizationId`, credential ids): identity-minimized to what a
 * verifier needs, with the issuer's BEAN verification status truthfully
 * attributed to BEAN's own organization verification.
 */
export interface PassportCredentialEntryDTO {
  credentialName: string
  credentialDescription: string | null
  issuedDate: string
  expiryDate: string | null
  credentialReference: string | null
  /** Deterministic content fingerprint over the display facts — the id-free stable key verifiers match on. */
  credentialFingerprint: string
  issuer: {
    /** Issuer organization display name (as rendered inside BEAN). */
    name: string
    /** BEAN's verification status of the ISSUER ORGANIZATION — honestly attributed to BEAN. */
    beanVerificationStatus: string
  }
  /** Status at generation time — only currently-valid credentials are included. */
  status: 'ISSUED'
}

/** Aggregate summary of what is in and what was honestly left out. */
export interface PassportSummaryDTO {
  proofCount: number
  credentialCount: number
  domainsCovered: ('EXAM' | 'ACADEMIC')[]
  /** Excluded ACTIVE-but-no-longer-eligible proofs, with reasons (numbers only). */
  excludedProofs: { reason: string; count: number }[]
  /** Excluded credentials (revoked / expired), with reasons. */
  excludedCredentials: { reason: string; count: number }[]
}

/**
 * The hashed passport body — the exact content whose canonical JSON is hashed
 * into passportHash. Deliberately excludes: generation wall-clock, learner
 * identity, internal ids, share state, verification codes.
 */
export interface PassportBodyDTO {
  passportSchemaVersion: number
  /** Pseudonymous learner reference (passport-specific salt — not the proof learnerRef). */
  learnerRef: string
  proofs: PassportProofEntryDTO[]
  credentials: PassportCredentialEntryDTO[]
  summary: PassportSummaryDTO
  disclosures: string[]
}

/** Integrity block of the passport artifact. */
export interface PassportIntegrityDTO {
  algorithm: typeof PASSPORT_INTEGRITY_ALGORITHM
  passportHash: string
}

/**
 * The portable export artifact ("bean-passport-v1").
 * A HISTORICAL SNAPSHOT: it never updates by itself and never proves issuer
 * authenticity or current truth on its own — verification (§ verification
 * block) is the only path to live facts.
 */
export interface PassportArtifactDTO {
  format: typeof PASSPORT_FORMAT_ID
  passportFormatVersion: number
  generatedAt: string
  issuer: {
    name: string
    /** Honest verification-model disclosure (mirrors bean-proof-v1's issuer block). */
    verificationModel: string
  }
  body: PassportBodyDTO
  integrity: PassportIntegrityDTO
  verification: {
    /** Present only when the learner consented to sharing — template, never a code. */
    onlineVerifyUrl: string | null
    /** Documented offline integrity recipe — integrity only, honestly scoped. */
    offlineRecipe: string
    /** What ONLY the issuer (server) can attest: authenticity + current state. */
    issuerRequiredFor: string[]
  }
  privacy: {
    /** False until the learner explicitly consents to passport sharing. */
    shared: boolean
    learnerIdentityExposed: false
    attemptsExposed: false
    answersExposed: false
    accountExportIncluded: false
  }
}

/** Why an ACTIVE proof did not enter the passport (honest, specific). */
export interface PassportExcludedProofDTO {
  reason: 'REVOKED_OR_SUPERSEDED' | 'INTEGRITY_FAILED' | 'NODE_UNRESOLVED' | 'CURRENT_STATE_NOT_STRONG' | 'CURRENT_EVIDENCE_INSUFFICIENT'
  nodeLabel: string
  domain: 'EXAM' | 'ACADEMIC'
  detail: string
}

/** Why a credential did not enter the passport. */
export interface PassportExcludedCredentialDTO {
  reason: 'REVOKED' | 'EXPIRED'
  credentialName: string
  detail: string
}

/** What the owner's passport view returns: the artifact + the full explanation. */
export interface PassportOwnerViewDTO {
  artifact: PassportArtifactDTO
  /** LIVE lifecycle facts for each included proof (may differ from the frozen artifact snapshot). */
  includedProofs: {
    contentHash: string
    nodeLabel: string
    domain: 'EXAM' | 'ACADEMIC'
    claimState: string
    evidenceSuperseded: boolean
    reviewRecommended: boolean
  }[]
  excludedProofs: PassportExcludedProofDTO[]
  excludedCredentials: PassportExcludedCredentialDTO[]
  /** Guest passports cannot carry credentials — said honestly, never silently. */
  credentialsAvailable: boolean
  shareState: {
    shared: boolean
    sharedAt: string | null
    /** True when a link EXISTS but this response intentionally never carries the code. */
    hasActiveLink: boolean
  }
  explainer: {
    included: string[]
    notIncluded: string[]
    verification: string
    sharing: string
    snapshotVsLive: string
  }
}

/** Per-proof current facts returned by online verification. */
export interface PassportVerificationProofDTO {
  contentHash: string
  nodeLabel: string
  domain: 'EXAM' | 'ACADEMIC'
  /** Lifecycle status NOW (revocation/supersession detected here, not hidden). */
  status: 'ACTIVE' | 'REVOKED' | 'SUPERSEDED'
  /** The honest current truth of the underlying assessment (re-read now). */
  claimState: string
  evidenceSuperseded: boolean
  reviewRecommended: boolean
  integrityVerified: boolean
  issuedAt: string
  revokedAt: string | null
  /** The claim the verification covers (identity-free; lets the verifier compare content). */
  claim: ProofClaimDTO
}

/** Per-credential current facts returned by online verification. */
export interface PassportVerificationCredentialDTO {
  credentialFingerprint: string
  credentialName: string
  issuerName: string
  /** Derived current truth: ISSUED+unexpired = ACTIVE, past expiry = EXPIRED, stored REVOKED = REVOKED. */
  status: PassportCredentialState
  issuedDate: string
  expiryDate: string | null
  revokedAt: string | null
}

/** The online verification result — current facts only, never the artifact itself. */
export interface PassportVerificationDTO {
  /** True when every included proof's claim hash recomputes against its record. */
  integrityVerified: boolean
  integrityAlgorithm: typeof PASSPORT_INTEGRITY_ALGORITHM | null
  /** The CURRENT passport hash (what the same deterministic assembly hashes to now). */
  passportHash: string
  learnerRef: string
  checkedAt: string
  issuer: string
  proofs: PassportVerificationProofDTO[]
  credentials: PassportVerificationCredentialDTO[]
  summary: PassportSummaryDTO
}

/** Honest disclosure strings — rendered verbatim in the UI and artifact. */
export const PASSPORT_SEMANTICS = {
  included:
    'The passport collects only records that genuinely qualify right now: proof claims the existing deterministic mastery system issued while the demonstrated band still holds against current evidence, and institution-issued credentials that are still valid (not revoked, not past their expiry date). Everything else is left out — and the summary says exactly what was left out and why.',
  notIncluded:
    'The passport never contains: your identity or contact details, attempts or answers, conversations, documents, notes, account-export content, internal database identifiers, revoked or superseded proofs, revoked or expired credentials, pending or offline-unverified work, or anything the underlying evidence cannot establish.',
  verification:
    'Verification separates three questions: integrity (is this file unaltered — checkable offline by recomputing the documented hash), authenticity (does BEAN actually hold and stand behind these records — needs BEAN), and current truth (are the records still active, still demonstrated, not expired or revoked — needs BEAN). An unaltered file is not automatically a truthful one: integrity, authenticity and current truth are different answers, and only the online check can give the last two.',
  sharing:
    'The passport is private by default. Downloading it never creates a link. Online verification through BEAN exists only after you explicitly enable sharing — the verification code is shown exactly once, BEAN stores only its hash, and you can withdraw consent at any time, which immediately disables the code. BEAN cannot recall a file you (or someone you shared it with) already downloaded or copied.',
  snapshotVsLive:
    'A downloaded passport is a historical snapshot. It does not update when your mastery, proof lifecycle or credential status changes. Only the online verification — while you keep sharing enabled — reports the current truth, and it compares your held snapshot against what BEAN can verify today.',
  issuer:
    'Proof claims are issued by BEAN Education\u2019s deterministic mastery system; credentials are issued by institutions through BEAN\u2019s audited issuer workflow. No cryptographic issuer signature exists anywhere in this artifact: a hash proves the content is unaltered, not who created it. Authenticity is established only by BEAN\u2019s online verification.',
} as const

/**
 * Offline verification recipe embedded in every artifact — honestly scoped to
 * integrity only (the same canonical-JSON SHA-256 recipe as the twin and proofs).
 */
export const PASSPORT_OFFLINE_RECIPE =
  'Offline integrity check: serialize the "body" object of this passport to canonical JSON (every object\u2019s keys sorted lexicographically at every depth, arrays unchanged, no whitespace, UTF-8), compute its SHA-256 hex digest, and compare it byte-for-byte with integrity.passportHash. This proves the passport body is unaltered. It does NOT prove who issued it or whether the records are still active: authenticity and current state (revocation, supersession, expiry, regression) require BEAN\u2019s online verification endpoint, which only works while the learner keeps sharing enabled.'

/** What only the issuer can attest — verbatim inside every artifact. */
export const PASSPORT_ISSUER_REQUIRED_FOR = [
  'authenticity — that BEAN actually issued and stands behind these records',
  'current lifecycle — revocation, supersession, expiry and regression status at verification time',
  'the linkage between the pseudonymous learnerRef and the actual learner',
] as const

/**
 * Disclosures carried INSIDE the hashed body — every verifier of the content
 * also receives these statements (they are part of what the hash covers, so
 * a tampered artifact cannot silently drop its own honesty rules).
 */
export const PASSPORT_BODY_DISCLOSURES = [
  'This passport is a historical snapshot of the records listed here; it does not update when mastery or lifecycle state changes.',
  'Integrity (this file being unaltered) is checkable offline; authenticity and current truth require BEAN\u2019s online verification while the learner keeps sharing enabled.',
  'No cryptographic issuer signature exists in this artifact; a hash proves content integrity, not who issued it.',
  'Revoked, superseded, expired, pending or offline-unverified work is never included as an achievement.',
  'This artifact claims no compliance with W3C Verifiable Credentials, Open Badges, CLR, xAPI or any external standard.',
  'BEAN can disable online verification at any time at the learner\u2019s request, but cannot recall a file already downloaded or copied by someone else.',
  'No learner identity, attempts, answers, or account-export content is included.',
] as const
