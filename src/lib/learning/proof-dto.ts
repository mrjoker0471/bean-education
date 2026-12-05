// ─── Learning proof DTOs (PROOF-OF-MASTERY-AND-ABILITY-1) ─────────────────────
// A proof is a learner-controlled, evidence-backed statement of what they have
// genuinely demonstrated on a specific curriculum node. It NEVER re-derives
// mastery and NEVER invents credentials, scores, capabilities or achievements:
// eligibility is a deterministic, documented rule over the EXISTING mastery
// engines' output (the same output the Learning Digital Twin classifies), and
// the claim content is frozen at issuance (canonical JSON + SHA-256 integrity
// hash) while verification re-reads the CURRENT state honestly.
//
// Versioning contract (mirrors the twin):
//   • PROOF_SCHEMA_VERSION — shape of a proof record / claim. Bump on
//     incompatible change.
//   • PROOF_ELIGIBILITY_ALGORITHM_VERSION — the eligibility rule semantics.
//     Bump when the rule changes; every claim embeds it.
//   • PROOF_FORMAT_VERSION — the portable export format ("bean-proof-v1").
//
// Integrity contract: `contentHash` = SHA-256 over the canonical JSON of the
// claim (same canonicalization recipe as the twin: keys sorted at every level).
// The claim never contains wall-clock issuance time, learner identities or
// attempt identifiers — identity linkage is the issuer's (server's)
// responsibility, and verification separates authenticity (issuer check)
// from integrity (hash check) from the truth of the underlying assessment
// (current mastery state re-read at verification time).

import type { GraphDomain } from './graph-dto'
import type { MasteryStatus } from './dto'
import type { TwinProvenanceDTO, TwinTopicCategory } from './twin-dto'

/** Shape of the immutable proof claim. */
export const PROOF_SCHEMA_VERSION = 1

/** Semantics of the deterministic eligibility rule. */
export const PROOF_ELIGIBILITY_ALGORITHM_VERSION = 1

/** Portable export format identifier (no external-standards compliance claimed). */
export const PROOF_FORMAT_ID = 'bean-proof-v1'
export const PROOF_FORMAT_VERSION = 1

/**
 * The v1 capability kind. There is exactly ONE kind in this version because
 * it is the only capability the current evidence system can genuinely
 * establish: the existing STRONG mastery band over a verified bank topic
 * (>= 5 distinct answered questions, >= 80% accuracy — the pinned
 * mastery-semantics constants, reused verbatim). Future kinds (e.g.
 * diagnostic-verified or exam-scored abilities) are extension points, never
 * claimed to exist.
 */
export type ProofKind = 'TOPIC_MASTERY_STRONG'
export const PROOF_KIND_TOPIC_MASTERY_STRONG: ProofKind = 'TOPIC_MASTERY_STRONG'

/**
 * The documented, deterministic eligibility rule for v1 — embedded verbatim
 * in every claim so any verifier can see exactly what was proven. The
 * thresholds are the SAME pinned constants the mastery engine uses
 * (mastery-semantics.ts) — the proof layer invents no thresholds of its own.
 */
export const PROOF_RULE_V1 =
  'kind TOPIC_MASTERY_STRONG is eligible iff the existing deterministic mastery engine holds status STRONG for this topic (>= minEvidenceQuestions distinct answered questions at >= strongThreshold% accuracy over distinct questions), the topic is assessable (at least one verified bank question), and the node resolves in the current catalogue. No language model, reading activity, page view or AI conversation can ever contribute to eligibility.'

export type ProofDomain = GraphDomain

/** Lifecycle status of a proof record. Records are never deleted (lifecycle purge aside). */
export type ProofStatus = 'ACTIVE' | 'REVOKED' | 'SUPERSEDED'

/**
 * The current truth of the underlying assessment, re-read from the existing
 * mastery tables at verification time — mapped with the SAME classifier the
 * twin uses (classifyTopicState), plus the honest unresolved case.
 */
export type ProofClaimState =
  | 'DEMONSTRATED'
  | 'REGRESSED'
  | 'INSUFFICIENT_EVIDENCE'
  | 'NOT_ASSESSED'
  | 'NOT_ASSESSABLE'
  | 'UNRESOLVED' // mastery evidence references a topic the current catalogue no longer contains

/** Result of the deterministic eligibility assessment for one topic. */
export interface ProofEligibilityDTO {
  domain: ProofDomain
  nodeId: string
  nodeLabel: string
  /** The twin category of this topic right now (same classifier as the twin). */
  category: TwinTopicCategory
  assessable: boolean
  currentStatus: MasteryStatus | 'NOT_ASSESSED'
  /** True iff the documented v1 rule is satisfied right now. */
  eligible: boolean
  /** The existing ACTIVE proof for this node, if any (re-issuance supersedes it). */
  activeProof: { proofId: string; issuedAt: string; contentHash: string } | null
  /** Honest, specific reasons when not eligible (never vague, never discouraging). */
  missingRequirements: string[]
  /** Evidence numbers behind the assessment; null when no evidence row exists. */
  provenance: TwinProvenanceDTO | null
}

/**
 * The immutable proof claim — the exact content whose canonical JSON is
 * hashed into `contentHash`. Deliberately excludes: learner ids, issuance
 * wall-clock time, attempt identifiers, answers. Includes: what was
 * demonstrated, against which documented rule and semantics, and which
 * evidence numbers support it.
 */
export interface ProofClaimDTO {
  proofSchemaVersion: number
  eligibilityAlgorithmVersion: number
  kind: ProofKind
  domain: ProofDomain
  /** exam slug (EXAM) or course slug (ACADEMIC). */
  scopeKey: string
  scopeLabel: string
  nodeId: string
  nodeLabel: string
  demonstratedBand: 'STRONG'
  /** Evidence numbers at issuance (from the mastery row — immutable Attempt evidence).
   *  The anchor is CONTENT ONLY: every field here is derived deterministically
   *  from the learner's attempts, so identical evidence always reproduces the
   *  identical claim and hash. No wall-clock time enters the claim — volatile
   *  timestamps (issuance, row computation) live in record columns outside
   *  the integrity hash, exactly like the twin's volatile metadata. */
  evidence: {
    correctDistinct: number
    evidenceQuestions: number
    attemptCount: number
    accuracyPct: number
    statusReason: string | null
    /** When the learner last practised this topic (content-derived, not wall-clock). */
    lastActivityAt: string | null
  }
  /** The pinned mastery semantics the claim is built on (documented constants). */
  masterySemantics: {
    minEvidenceQuestions: number
    strongThreshold: number
    developingThreshold: number
  }
  /** Honest twin context: the verified twin snapshot this state belonged to, when one exists. */
  twinContext: {
    twinSchemaVersion: number
    version: number | null
    stateFingerprint: string | null
  }
  /** The documented rule string (PROOF_RULE_V1) — verbatim. */
  eligibilityRule: string
}

/** Integrity block of a proof record / artifact. */
export interface ProofIntegrityDTO {
  /** sha256 over the canonical JSON of the claim. */
  contentHash: string
  algorithm: 'sha256-canonical-json-v1'
}

/**
 * What the learner-facing proof list returns for one record: the frozen
 * identity facts + lifecycle state. Claim/evidence details come from the
 * claim JSON (parsed server-side).
 */
export interface ProofRecordDTO {
  proofId: string
  kind: ProofKind
  domain: ProofDomain
  scopeKey: string
  scopeLabel: string
  nodeId: string
  nodeLabel: string
  status: ProofStatus
  issuedAt: string
  revokedAt: string | null
  supersededByProofId: string | null
  /** Explicit sharing consent + verification link availability. */
  sharedAt: string | null
  hasVerifyLink: boolean
  contentHash: string
  proofSchemaVersion: number
  eligibilityAlgorithmVersion: number
  /** The parsed immutable claim. */
  claim: ProofClaimDTO
}

/** A learner's proofs for one scope + the fresh eligibility assessment. */
export interface LearningProofsResponseDTO {
  domain: ProofDomain
  scopeKey: string
  scopeLabel: string
  proofs: ProofRecordDTO[]
  /** Per-topic eligibility over the scope, computed fresh from the existing engines. */
  eligibility: ProofEligibilityDTO[]
  exams: { slug: string; name: string }[] | null
  courses: { slug: string; title: string }[] | null
  /** The documented rule, rendered verbatim in the UI. */
  rule: string
  /** Honest truncation flag when the record bound was hit. */
  proofsTruncated: boolean
}

/** Public verification result — minimal facts, never attempts, answers or ids. */
export interface ProofVerificationDTO {
  /** True when the presented content hash matches the recomputed hash of the stored claim. */
  integrityVerified: boolean
  integrityAlgorithm: 'sha256-canonical-json-v1' | null
  /** Lifecycle status at verification time (revocation/supersession are detected here). */
  status: ProofStatus
  /** The honest current truth of the underlying assessment (re-read now). */
  claimState: ProofClaimState
  /**
   * True when the current persisted evidence no longer matches the claim's
   * frozen content anchor (the claim is intact but the evidence moved on).
   * Computed by CONTENT comparison — deterministic, never by wall-clock
   * timestamps (an idempotent mastery recomputation must never look like an
   * evidence change).
   */
  evidenceSuperseded: boolean
  /** True when the evidence is older than the documented review cadence (reused revision-ladder maximum). */
  reviewRecommended: boolean
  /** Issuance facts (frozen at issuance). */
  issuedAt: string
  revokedAt: string | null
  supersededByProofId: string | null
  /** The claim content the verification covers (identical to the artifact's claim). */
  claim: ProofClaimDTO
  checkedAt: string
  issuer: string
}

/** The portable export artifact ("bean-proof-v1"). */
export interface ProofArtifactDTO {
  format: 'bean-proof-v1'
  proofFormatVersion: number
  proofSchemaVersion: number
  issuer: { name: string; verificationModel: string }
  claim: ProofClaimDTO
  integrity: ProofIntegrityDTO
  /**
   * Pseudonymous learner reference (sha256-derived, not reversible to the
   * internal identity; the issuer holds the linkage privately).
   */
  learnerRef: string
  verification: {
    /** Server verification endpoint path (relative). Present only when shared. */
    onlineVerifyUrl: string | null
    /** Documented offline integrity recipe — integrity only, honestly scoped. */
    offlineRecipe: string
    /** What ONLY the issuer (server) can attest: authenticity + current state. */
    issuerRequiredFor: string[]
  }
  privacy: {
    /** False until the learner explicitly consents to sharing. */
    shared: boolean
    attemptsExposed: false
    answersExposed: false
    learnerIdentityExposed: false
  }
}

/** Honest disclosure strings — rendered verbatim in the UI and artifact. */
export const PROOF_SEMANTICS = {
  eligibility:
    'A proof can only be issued when the existing deterministic mastery engine genuinely holds the demonstrated band: at least five distinct answered questions at eighty percent accuracy over distinct questions, on a topic with verified bank questions. Nothing else — no language model, no reading activity, no page views, no AI conversations — can create, inflate or restore eligibility.',
  verification:
    'Verification separates three questions: integrity (does the presented content hash match the claim \u2014 checkable offline), authenticity (does the issuer hold this exact record \u2014 needs the issuer), and truth (what does the current evidence actually show \u2014 re-read from the mastery tables at verification time). A proof never expires silently: its verification honestly reports revoked, superseded, regressed, stale-evidence or unassessed states.',
  privacy:
    'Proofs are private by default. Sharing requires explicit learner consent and creates a single verification link that reveals only claim facts and evidence numbers \u2014 never attempts, never answers, never the internal learner identity. Consent can be withdrawn at any time, which immediately disables the link.',
  honesty:
    'A proof states what was demonstrated against the documented rule \u2014 nothing more. It never predicts ability or potential, never invents credentials or equivalences, and never claims compliance with external standards it does not implement.',
} as const

/**
 * Offline verification recipe embedded in every artifact — honestly scoped to
 * integrity only (the same canonical-JSON SHA-256 recipe as the twin).
 */
export const PROOF_OFFLINE_RECIPE =
  'Offline integrity check: serialize the "claim" object to canonical JSON (every object\u2019s keys sorted lexicographically at every depth, arrays unchanged, no whitespace, UTF-8), compute its SHA-256 hex digest, and compare it byte-for-byte with integrity.contentHash. This proves the claim content is unaltered. Authenticity (that the issuer issued it) and current state (revocation, supersession, regression) require the issuer\u2019s verification endpoint.'
