// ─── Learning proofs — pure deterministic engine (PROOF-OF-MASTERY-AND-ABILITY-1) ─
// DB-free, time-free, LLM-free. Every function here is a deterministic
// documented rule over data that already exists: the mastery rows produced by
// the existing engines (recomputeTopicMastery / recomputeAcademicTopicMastery),
// the graph catalogue, and the twin classifier (classifyTopicState). The proof
// layer introduces NO thresholds of its own — it reuses the pinned
// mastery-semantics constants verbatim — and never derives eligibility from
// anything but real submitted attempts over verified bank questions.
//
// Canonicalization: the exact same recipe as the twin (canonicalJson — keys
// sorted at every level), so a proof's contentHash is reproducible across
// processes and verifiable offline with the embedded recipe.

import { createHash } from 'crypto'
import { canonicalJson, classifyTopicState } from './twin'
import type { GraphTreeNodeDTO, GraphTopicNodeDTO } from './graph-dto'
import type { TwinProvenanceDTO } from './twin-dto'
import { MIN_EVIDENCE_QUESTIONS, STRONG_THRESHOLD, DEVELOPING_THRESHOLD } from './mastery-semantics'
import type {
  ProofArtifactDTO,
  ProofClaimDTO,
  ProofClaimState,
  ProofDomain,
  ProofEligibilityDTO,
  ProofIntegrityDTO,
  ProofKind,
} from './proof-dto'
import {
  PROOF_ELIGIBILITY_ALGORITHM_VERSION,
  PROOF_FORMAT_VERSION,
  PROOF_KIND_TOPIC_MASTERY_STRONG,
  PROOF_OFFLINE_RECIPE,
  PROOF_RULE_V1,
  PROOF_SCHEMA_VERSION,
} from './proof-dto'

/** Maximum catalogue nodes walked when collecting topic states (honest bound, mirrors the twin). */
export const PROOF_MAX_NODES = 2000

/** The documented review cadence reuses the existing revision ladder's longest interval. */
export const PROOF_REVIEW_CADENCE_DAYS = 60

export interface ProofTopicSnapshot {
  nodeId: string
  label: string
  verifiedBank: number
  provenance: TwinProvenanceDTO | null
}

/**
 * Twin-consistent provenance extraction from a graph topic state: a mastery
 * row exists iff the engine holds a banded/transition status — honest absence
 * (NOT_ASSESSED / NOT_ASSESSABLE) carries no fabricated numbers.
 */
export function provenanceFromGraphState(state: {
  masteryStatus: string
  accuracyPct: number | null
  distinctEvidence: number
  attemptCount: number
  correctDistinct: number
  statusReason: string | null
  lastActivityAt: string | null
}): TwinProvenanceDTO | null {
  const hasRow =
    state.masteryStatus === 'INSUFFICIENT_EVIDENCE' ||
    state.masteryStatus === 'LEARNING' ||
    state.masteryStatus === 'DEVELOPING' ||
    state.masteryStatus === 'STRONG' ||
    state.masteryStatus === 'NEEDS_REVISION'
  if (!hasRow) return null
  return {
    masteryStatus: state.masteryStatus as TwinProvenanceDTO['masteryStatus'],
    accuracyPct: state.accuracyPct,
    distinctEvidence: state.distinctEvidence,
    attemptCount: state.attemptCount,
    correctDistinct: state.correctDistinct,
    statusReason: state.statusReason,
    lastActivityAt: state.lastActivityAt,
  }
}

/** Deterministic pseudonymous learner reference — not reversible, not the raw id. */
export function learnerRefFor(guestId: string): string {
  const digest = createHash('sha256').update(`${guestId}:bean-proof-learner-ref-v1`, 'utf8').digest('hex')
  return `bpr_${digest.slice(0, 32)}`
}

/**
 * Bounded deterministic walk over a graph tree collecting topic nodes (same
 * shape the twin's assembly consumes). Row/child order never leaks: consumers
 * sort by nodeId before any canonical serialization.
 */
export function collectTopicStates(tree: GraphTreeNodeDTO | null): GraphTopicNodeDTO[] {
  const topics: GraphTopicNodeDTO[] = []
  let visited = 0
  const walk = (node: GraphTreeNodeDTO | null): void => {
    if (!node || visited >= PROOF_MAX_NODES) return
    visited++
    if (node.nodeType === 'TOPIC') {
      topics.push(node)
      return
    }
    for (const child of node.children ?? []) walk(child)
  }
  walk(tree)
  return topics
}

function missingRequirementsFor(topic: {
  verifiedBank: number
  provenance: TwinProvenanceDTO | null
}): string[] {
  const missing: string[] = []
  const p = topic.provenance
  if (!topic.verifiedBank || topic.verifiedBank < 1) {
    missing.push('No verified bank questions exist for this topic, so the current instruments cannot assess it.')
  }
  if (!p) {
    missing.push(`No evidence gathered yet — answer at least ${MIN_EVIDENCE_QUESTIONS} distinct questions to be assessed.`)
    return missing
  }
  if (p.distinctEvidence < MIN_EVIDENCE_QUESTIONS) {
    missing.push(
      `Needs at least ${MIN_EVIDENCE_QUESTIONS} distinct answered questions (currently ${p.distinctEvidence}).`,
    )
  }
  if ((p.accuracyPct ?? 0) < STRONG_THRESHOLD) {
    missing.push(`Needs at least ${STRONG_THRESHOLD}% accuracy over distinct questions (currently ${p.accuracyPct ?? 0}%).`)
  }
  if (p.masteryStatus === 'NEEDS_REVISION') {
    missing.push('The latest attempt fell below the developing threshold — the mastery engine records this topic as needing revision.')
  }
  if (p.masteryStatus === 'LEARNING' || p.masteryStatus === 'DEVELOPING') {
    missing.push(
      `The mastery engine holds ${p.masteryStatus}, not STRONG — keep answering verified questions until the engine records the strong band.`,
    )
  }
  return missing
}

/**
 * Deterministic eligibility assessment for one topic (the documented v1 rule).
 * Pure: same input ⇒ same output, forever.
 */
export function assessTopicEligibility(
  topic: ProofTopicSnapshot,
  opts: { domain: ProofDomain; activeProof: { proofId: string; issuedAt: string; contentHash: string } | null },
): ProofEligibilityDTO {
  const p = topic.provenance
  const currentStatus = (p?.masteryStatus ?? 'NOT_ASSESSED') as ProofEligibilityDTO['currentStatus']
  const missingRequirements = missingRequirementsFor(topic)
  const eligible =
    missingRequirements.length === 0 &&
    p !== null &&
    p.masteryStatus === 'STRONG' &&
    p.distinctEvidence >= MIN_EVIDENCE_QUESTIONS &&
    topic.verifiedBank >= 1

  return {
    domain: opts.domain,
    nodeId: topic.nodeId,
    nodeLabel: topic.label,
    category: classifyTopicState({
      masteryStatus: p?.masteryStatus ?? 'NOT_ASSESSED',
      verifiedBank: topic.verifiedBank,
    }).category,
    assessable: topic.verifiedBank >= 1,
    currentStatus,
    eligible,
    activeProof: opts.activeProof,
    missingRequirements,
    provenance: p,
  }
}

/** Canonical claim JSON + its integrity hash (the exact bytes a verifier reproduces). */
export function canonicalClaimJson(claim: ProofClaimDTO): string {
  return canonicalJson(claim)
}

export function claimContentHash(claim: ProofClaimDTO): string {
  return createHash('sha256').update(canonicalClaimJson(claim), 'utf8').digest('hex')
}

export interface BuildProofClaimInput {
  kind: ProofKind
  domain: ProofDomain
  scopeKey: string
  scopeLabel: string
  nodeId: string
  nodeLabel: string
  /** Evidence numbers from the current mastery row (computed by the existing engine). */
  provenance: TwinProvenanceDTO & { accuracyPct: number }
  /** Content-derived last-activity anchor (from the mastery row — not wall-clock). */
  lastActivityAt: string | null
  /** Honest twin context from the verified snapshot for this scope, when one exists. */
  twinContext: { twinSchemaVersion: number; version: number | null; stateFingerprint: string | null }
}

/**
 * Assemble the immutable claim and freeze it. Deterministic: the same inputs
 * (including the same content-derived evidence anchor) always produce the same
 * contentHash — an identical re-issuance is detectable and refused.
 */
export function buildProofClaim(input: BuildProofClaimInput): {
  claim: ProofClaimDTO
  contentHash: string
  claimJson: string
} {
  if (input.kind !== PROOF_KIND_TOPIC_MASTERY_STRONG) {
    throw new Error(`Unsupported proof kind: ${input.kind}`)
  }
  if (input.provenance.masteryStatus !== 'STRONG') {
    throw new Error('A TOPIC_MASTERY_STRONG claim requires the existing engine to hold STRONG — refusal is deterministic.')
  }
  const claim: ProofClaimDTO = {
    proofSchemaVersion: PROOF_SCHEMA_VERSION,
    eligibilityAlgorithmVersion: PROOF_ELIGIBILITY_ALGORITHM_VERSION,
    kind: input.kind,
    domain: input.domain,
    scopeKey: input.scopeKey,
    scopeLabel: input.scopeLabel,
    nodeId: input.nodeId,
    nodeLabel: input.nodeLabel,
    demonstratedBand: 'STRONG',
    evidence: {
      correctDistinct: input.provenance.correctDistinct,
      evidenceQuestions: input.provenance.distinctEvidence,
      attemptCount: input.provenance.attemptCount,
      accuracyPct: input.provenance.accuracyPct,
      statusReason: input.provenance.statusReason,
      lastActivityAt: input.lastActivityAt,
    },
    masterySemantics: {
      minEvidenceQuestions: MIN_EVIDENCE_QUESTIONS,
      strongThreshold: STRONG_THRESHOLD,
      developingThreshold: DEVELOPING_THRESHOLD,
    },
    twinContext: input.twinContext,
    eligibilityRule: PROOF_RULE_V1,
  }
  const claimJson = canonicalClaimJson(claim)
  const contentHash = createHash('sha256').update(claimJson, 'utf8').digest('hex')
  return { claim, contentHash, claimJson }
}

export interface ProofRecordLike {
  proofId: string
  status: 'ACTIVE' | 'REVOKED' | 'SUPERSEDED'
  contentHash: string
  claimJson: string
  issuedAt: Date
  revokedAt: Date | null
  supersededByProofId: string | null
  sharedAt: Date | null
  verifyTokenHash: string | null
  reviewRecommendedAfter: Date | null
}

export interface VerifyFactsInput {
  record: ProofRecordLike
  /** The current topic snapshot re-read from the existing mastery tables (null = no row). */
  current: ProofTopicSnapshot | null
  /** False when the node no longer resolves in the current catalogue (honest UNRESOLVED). */
  resolvedInCatalogue: boolean
  now: Date
}

export interface VerifyFactsResult {
  integrityVerified: boolean
  claimState: ProofClaimState
  evidenceSuperseded: boolean
  reviewRecommended: boolean
}

/**
 * Pure verification facts. Integrity = SHA-256 recomputation over the stored
 * canonical claim (detects alteration of the record itself). Truth = the
 * CURRENT state of the topic, classified with the SAME twin classifier — a
 * proof never claims a state the current evidence does not support.
 * Staleness = CONTENT comparison between the current evidence and the claim's
 * frozen anchor: an idempotent recomputation (same content, newer row
 * timestamp) is never mistaken for an evidence change.
 */
export function computeVerifyFacts(input: VerifyFactsInput): VerifyFactsResult {
  let parsed: ProofClaimDTO | null = null
  try {
    parsed = JSON.parse(input.record.claimJson) as ProofClaimDTO
  } catch {
    parsed = null
  }
  const integrityVerified =
    parsed !== null && claimContentHash(parsed) === input.record.contentHash

  let claimState: ProofClaimState
  if (!input.resolvedInCatalogue) {
    claimState = 'UNRESOLVED'
  } else if (!input.current || !input.current.provenance) {
    claimState = input.current && input.current.verifiedBank < 1 ? 'NOT_ASSESSABLE' : 'NOT_ASSESSED'
  } else {
    const classified = classifyTopicState({
      masteryStatus: input.current.provenance.masteryStatus,
      verifiedBank: input.current.verifiedBank,
    })
    claimState = classified.category === 'DEMONSTRATED' && input.current.provenance.masteryStatus === 'STRONG'
      ? 'DEMONSTRATED'
      : classified.category
  }

  // Content-based staleness: the claim is superseded when the current
  // persisted evidence differs from what the claim froze. No row ⇒ the
  // evidence is gone (honestly superseded). A catalogue-resolved topic whose
  // row still carries identical content is NOT superseded — an idempotent
  // recompute must never fake an evidence change.
  let evidenceSuperseded: boolean
  if (!input.resolvedInCatalogue) {
    evidenceSuperseded = false // state already reported honestly as UNRESOLVED
  } else {
    const p = input.current?.provenance ?? null
    if (!p) {
      evidenceSuperseded = true
    } else {
      const e = parsed?.evidence
      evidenceSuperseded =
        !e ||
        e.correctDistinct !== p.correctDistinct ||
        e.evidenceQuestions !== p.distinctEvidence ||
        e.attemptCount !== p.attemptCount ||
        e.accuracyPct !== p.accuracyPct ||
        (e.statusReason ?? null) !== p.statusReason ||
        (e.lastActivityAt ?? null) !== p.lastActivityAt
    }
  }

  return {
    integrityVerified,
    claimState,
    evidenceSuperseded,
    reviewRecommended:
      input.record.reviewRecommendedAfter !== null && input.now.getTime() > input.record.reviewRecommendedAfter.getTime(),
  }
}

export interface BuildArtifactInput {
  record: ProofRecordLike
  claim: ProofClaimDTO
  learnerRef: string
}

/** Assemble the portable "bean-proof-v1" artifact (no ids, no attempts, no answers). */
export function buildProofArtifact(input: BuildArtifactInput): ProofArtifactDTO {
  const integrity: ProofIntegrityDTO = {
    contentHash: input.record.contentHash,
    algorithm: 'sha256-canonical-json-v1',
  }
  return {
    format: 'bean-proof-v1',
    proofFormatVersion: PROOF_FORMAT_VERSION,
    proofSchemaVersion: PROOF_SCHEMA_VERSION,
    issuer: {
      name: 'BEAN Education',
      verificationModel: 'issuer-held records; per-proof opt-in verification tokens; canonical-JSON SHA-256 integrity',
    },
    claim: input.claim,
    integrity,
    learnerRef: input.learnerRef,
    verification: {
      onlineVerifyUrl: null, // the service fills this ONLY when the learner has consented to sharing
      offlineRecipe: PROOF_OFFLINE_RECIPE,
      issuerRequiredFor: [
        'authenticity — that this record exists in the issuer\u2019s store and was issued by it',
        'revocation, supersession and regression status at verification time',
        'the linkage between the pseudonymous learnerRef and the actual learner',
      ],
    },
    privacy: {
      shared: input.record.sharedAt !== null,
      attemptsExposed: false,
      answersExposed: false,
      learnerIdentityExposed: false,
    },
  }
}

/**
 * The honest staleness horizon: the existing revision ladder's longest
 * interval. Reusing a documented cadence — not inventing a new policy.
 */
export function reviewRecommendedAfterFrom(issuedAt: Date): Date {
  return new Date(issuedAt.getTime() + PROOF_REVIEW_CADENCE_DAYS * 24 * 60 * 60 * 1000)
}
