import { describe, it, expect } from 'bun:test'
import { createHash } from 'crypto'

// ─── Learning proofs — pure deterministic engine (PROOF-OF-MASTERY-AND-ABILITY-1) ──
// Proves, with no database at all:
//   1. deterministic eligibility over the documented v1 rule (STRONG band,
//      >= 5 distinct questions, verified bank) and the honest specific
//      missing-requirements for every non-eligible state,
//   2. small-sample limitation honesty: 4 distinct correct answers are NEVER
//      eligible (the 5-question threshold holds even at 100% accuracy),
//   3. claim canonicalization + integrity: same inputs ⇒ same canonical JSON
//      ⇒ same SHA-256 content hash, independent of key insertion order,
//   4. refusal to build a claim the engine does not hold (never fabricate),
//   5. tamper detection: any claim mutation breaks the recomputed hash,
//   6. verification facts: integrity recompute, twin-consistent claim state
//      classification (demonstrated/regressed/insufficient/unassessed/
//      unassessable/unresolved), evidence supersession and review cadence,
//   7. the portable artifact: versioned format, pseudonymous learner ref
//      (stable + not the raw id), privacy flags, offline recipe — no attempt
//      ids, no answers, no learner identity anywhere,
//   8. provenance extraction mirrors the twin exactly (honest absence).

import {
  assessTopicEligibility,
  buildProofArtifact,
  buildProofClaim,
  canonicalClaimJson,
  claimContentHash,
  collectTopicStates,
  computeVerifyFacts,
  learnerRefFor,
  provenanceFromGraphState,
  reviewRecommendedAfterFrom,
} from '@/lib/learning/proof'
import type { ProofClaimDTO, ProofRecordLike } from '@/lib/learning/proof'
import { PROOF_ELIGIBILITY_ALGORITHM_VERSION, PROOF_KIND_TOPIC_MASTERY_STRONG, PROOF_RULE_V1, PROOF_SCHEMA_VERSION } from '@/lib/learning/proof-dto'
import { MIN_EVIDENCE_QUESTIONS, STRONG_THRESHOLD } from '@/lib/learning/mastery-semantics'

const DOMAIN = 'EXAM' as const
const NODE = 'exam:demo:main:physics:mechanics:strong-topic'

function snap(overrides: Partial<{ nodeId: string; label: string; verifiedBank: number; status: string; accuracyPct: number | null; distinctEvidence: number; attemptCount: number; correctDistinct: number; statusReason: string | null; lastActivityAt: string | null }> = {}) {
  const status = overrides.status ?? 'STRONG'
  return {
    nodeId: overrides.nodeId ?? NODE,
    label: overrides.label ?? 'Strong topic',
    verifiedBank: overrides.verifiedBank ?? 6,
    provenance: provenanceFromGraphState({
      masteryStatus: status,
      accuracyPct: overrides.accuracyPct ?? 85,
      distinctEvidence: overrides.distinctEvidence ?? 6,
      attemptCount: overrides.attemptCount ?? 2,
      correctDistinct: overrides.correctDistinct ?? 5,
      statusReason: overrides.statusReason ?? null,
      lastActivityAt: overrides.lastActivityAt ?? '2026-12-01T06:00:00.000Z',
    }),
  }
}

const NO_ACTIVE = { domain: DOMAIN, activeProof: null }

describe('learning proofs — deterministic eligibility (documented v1 rule)', () => {
  it('is eligible exactly when the engine holds STRONG with enough distinct evidence and a verified bank', () => {
    const a = assessTopicEligibility(snap(), NO_ACTIVE)
    expect(a.eligible).toBe(true)
    expect(a.category).toBe('DEMONSTRATED')
    expect(a.missingRequirements).toEqual([])
    expect(a.currentStatus).toBe('STRONG')
  })

  it('refuses 4-of-4 distinct correct answers (the 5-question small-sample threshold)', () => {
    const a = assessTopicEligibility(
      snap({ status: 'INSUFFICIENT_EVIDENCE', distinctEvidence: 4, accuracyPct: 100, correctDistinct: 4 }),
      NO_ACTIVE,
    )
    expect(a.eligible).toBe(false)
    expect(a.category).toBe('INSUFFICIENT_EVIDENCE')
    expect(a.missingRequirements.some((m) => m.includes('distinct answered questions') && m.includes('currently 4'))).toBe(true)
  })

  it('refuses banded-but-not-strong states with the honest reason', () => {
    const a = assessTopicEligibility(snap({ status: 'DEVELOPING', accuracyPct: 70 }), NO_ACTIVE)
    expect(a.eligible).toBe(false)
    expect(a.missingRequirements.some((m) => m.includes('DEVELOPING, not STRONG'))).toBe(true)
  })

  it('refuses regressed states (NEEDS_REVISION) and says what happened', () => {
    const a = assessTopicEligibility(snap({ status: 'NEEDS_REVISION', accuracyPct: 50 }), NO_ACTIVE)
    expect(a.eligible).toBe(false)
    expect(a.category).toBe('REGRESSED')
    expect(a.missingRequirements.some((m) => m.includes('needing revision'))).toBe(true)
  })

  it('refuses topics without verified bank questions (no instrument — honest, not zero ability)', () => {
    const a = assessTopicEligibility(snap({ verifiedBank: 0 }), NO_ACTIVE)
    expect(a.eligible).toBe(false)
    expect(a.assessable).toBe(false)
    // Category stays twin-consistent (same classifier); the refusal is what matters.
    expect(a.missingRequirements.some((m) => m.includes('No verified bank questions'))).toBe(true)
  })

  it('refuses topics with no evidence at all — absence is stated, never zeroed', () => {
    const a = assessTopicEligibility(
      { nodeId: NODE, label: 'Empty topic', verifiedBank: 6, provenance: null },
      NO_ACTIVE,
    )
    expect(a.eligible).toBe(false)
    expect(a.category).toBe('NOT_ASSESSED')
    expect(a.currentStatus).toBe('NOT_ASSESSED')
    expect(a.provenance).toBeNull()
    expect(a.missingRequirements.some((m) => m.includes('No evidence gathered yet'))).toBe(true)
  })

  it('uses the pinned mastery-semantics constants verbatim (no new thresholds)', () => {
    const a = assessTopicEligibility(
      snap({ status: 'INSUFFICIENT_EVIDENCE', distinctEvidence: MIN_EVIDENCE_QUESTIONS - 1 }),
      NO_ACTIVE,
    )
    expect(a.missingRequirements.join(' ')).toContain(`at least ${MIN_EVIDENCE_QUESTIONS} distinct answered questions`)
    const b = assessTopicEligibility(snap({ status: 'DEVELOPING', accuracyPct: STRONG_THRESHOLD - 5 }), NO_ACTIVE)
    expect(b.missingRequirements.join(' ')).toContain(`${STRONG_THRESHOLD}% accuracy`)
  })
})

function claimFixture(): ProofClaimDTO {
  return {
    proofSchemaVersion: PROOF_SCHEMA_VERSION,
    eligibilityAlgorithmVersion: PROOF_ELIGIBILITY_ALGORITHM_VERSION,
    kind: PROOF_KIND_TOPIC_MASTERY_STRONG,
    domain: 'EXAM',
    scopeKey: 'demo',
    scopeLabel: 'Demo Exam',
    nodeId: NODE,
    nodeLabel: 'Strong topic',
    demonstratedBand: 'STRONG',
    evidence: {
      correctDistinct: 5,
      evidenceQuestions: 6,
      attemptCount: 2,
      accuracyPct: 85,
      statusReason: null,
      lastActivityAt: '2026-12-01T06:00:00.000Z',
    },
    masterySemantics: { minEvidenceQuestions: 5, strongThreshold: 80, developingThreshold: 60 },
    twinContext: { twinSchemaVersion: 1, version: 3, stateFingerprint: 'a'.repeat(64) },
    eligibilityRule: PROOF_RULE_V1,
  }
}

describe('learning proofs — canonical claim + integrity', () => {
  it('produces a stable canonical JSON and hash independent of construction order', () => {
    const { claim, contentHash, claimJson } = buildProofClaim({
      kind: PROOF_KIND_TOPIC_MASTERY_STRONG,
      domain: DOMAIN,
      scopeKey: 'demo',
      scopeLabel: 'Demo Exam',
      nodeId: NODE,
      nodeLabel: 'Strong topic',
      provenance: { masteryStatus: 'STRONG', accuracyPct: 85, distinctEvidence: 6, attemptCount: 2, correctDistinct: 5, statusReason: null, lastActivityAt: '2026-12-01T06:00:00.000Z' },
      lastActivityAt: '2026-12-01T06:00:00.000Z',
      twinContext: { twinSchemaVersion: 1, version: 3, stateFingerprint: 'a'.repeat(64) },
    })
    expect(claimJson).toBe(canonicalClaimJson(claimFixture()))
    expect(contentHash).toBe(claimContentHash(claimFixture()))
    // Rebuilding from identical inputs is byte-identical (deterministic).
    const again = buildProofClaim({
      kind: PROOF_KIND_TOPIC_MASTERY_STRONG,
      domain: DOMAIN,
      scopeKey: 'demo',
      scopeLabel: 'Demo Exam',
      nodeId: NODE,
      nodeLabel: 'Strong topic',
      provenance: { masteryStatus: 'STRONG', accuracyPct: 85, distinctEvidence: 6, attemptCount: 2, correctDistinct: 5, statusReason: null, lastActivityAt: '2026-12-01T06:00:00.000Z' },
      lastActivityAt: '2026-12-01T06:00:00.000Z',
      twinContext: { twinSchemaVersion: 1, version: 3, stateFingerprint: 'a'.repeat(64) },
    })
    expect(again.claimJson).toBe(claimJson)
    expect(again.contentHash).toBe(contentHash)
    expect(contentHash).toMatch(/^[0-9a-f]{64}$/)
  })

  it('changes the hash when any evidence fact genuinely changes', () => {
    const base = claimFixture()
    const changed = { ...base, evidence: { ...base.evidence, accuracyPct: 90 } }
    expect(claimContentHash(changed)).not.toBe(claimContentHash(base))
  })

  it('refuses to build a claim the engine does not hold (never fabricates)', () => {
    expect(() =>
      buildProofClaim({
        kind: PROOF_KIND_TOPIC_MASTERY_STRONG,
        domain: DOMAIN,
        scopeKey: 'demo',
        scopeLabel: 'Demo Exam',
        nodeId: NODE,
        nodeLabel: 'Thin topic',
        provenance: { masteryStatus: 'INSUFFICIENT_EVIDENCE' as never, accuracyPct: 50, distinctEvidence: 2, attemptCount: 1, correctDistinct: 1, statusReason: null, lastActivityAt: null },
        lastActivityAt: null,
        twinContext: { twinSchemaVersion: 1, version: null, stateFingerprint: null },
      }),
    ).toThrow(/STRONG/)
  })

  it('refuses unsupported kinds — no invented capabilities', () => {
    expect(() =>
      buildProofClaim({
        kind: 'EXAM_CHAMPION' as never,
        domain: DOMAIN,
        scopeKey: 'demo',
        scopeLabel: 'Demo Exam',
        nodeId: NODE,
        nodeLabel: 'Strong topic',
        provenance: { masteryStatus: 'STRONG', accuracyPct: 85, distinctEvidence: 6, attemptCount: 2, correctDistinct: 5, statusReason: null, lastActivityAt: null },
        lastActivityAt: null,
        twinContext: { twinSchemaVersion: 1, version: null, stateFingerprint: null },
      }),
    ).toThrow(/Unsupported proof kind/)
  })

  it('embeds the documented rule verbatim in every claim', () => {
    expect(claimFixture().eligibilityRule).toBe(PROOF_RULE_V1)
  })
})

function recordFixture(claim: ProofClaimDTO, overrides: Partial<ProofRecordLike> = {}): ProofRecordLike {
  return {
    proofId: 'proof-1',
    status: 'ACTIVE',
    contentHash: claimContentHash(claim),
    claimJson: canonicalClaimJson(claim),
    issuedAt: new Date('2026-12-01T07:00:00.000Z'),
    revokedAt: null,
    supersededByProofId: null,
    sharedAt: null,
    verifyTokenHash: null,
    reviewRecommendedAfter: new Date('2027-01-30T07:00:00.000Z'),
    ...overrides,
  }
}

describe('learning proofs — verification facts (integrity, truth, staleness)', () => {
  const claim = claimFixture()

  it('verifies integrity of an intact record and re-reads the current state honestly', () => {
    const facts = computeVerifyFacts({
      record: recordFixture(claim),
      current: snap(),
      resolvedInCatalogue: true,
      now: new Date('2026-12-02T00:00:00.000Z'),
    })
    expect(facts.integrityVerified).toBe(true)
    expect(facts.claimState).toBe('DEMONSTRATED')
    expect(facts.evidenceSuperseded).toBe(false)
    expect(facts.reviewRecommended).toBe(false)
  })

  it('detects tampering: any claim mutation breaks the recomputed hash', () => {
    const tampered = recordFixture(claim, { claimJson: canonicalClaimJson({ ...claim, evidence: { ...claim.evidence, accuracyPct: 99 } }) })
    const facts = computeVerifyFacts({
      record: tampered,
      current: snap(),
      resolvedInCatalogue: true,
      now: new Date('2026-12-02T00:00:00.000Z'),
    })
    expect(facts.integrityVerified).toBe(false)
  })

  it('reports the honest current state after regression (proof intact, truth changed)', () => {
    const facts = computeVerifyFacts({
      record: recordFixture(claim),
      current: snap({ status: 'NEEDS_REVISION', accuracyPct: 45 }),
      resolvedInCatalogue: true,
      now: new Date('2026-12-02T00:00:00.000Z'),
    })
    expect(facts.integrityVerified).toBe(true)
    expect(facts.claimState).toBe('REGRESSED')
    expect(facts.evidenceSuperseded).toBe(true)
  })

  it('reports insufficient evidence / unassessed / unassessable current states without inventing numbers', () => {
    const insufficient = computeVerifyFacts({
      record: recordFixture(claim),
      current: snap({ status: 'INSUFFICIENT_EVIDENCE', distinctEvidence: 2 }),
      resolvedInCatalogue: true,
      now: new Date('2026-12-02T00:00:00.000Z'),
    })
    expect(insufficient.claimState).toBe('INSUFFICIENT_EVIDENCE')
    expect(insufficient.evidenceSuperseded).toBe(true)

    const unassessed = computeVerifyFacts({
      record: recordFixture(claim),
      current: null,
      resolvedInCatalogue: true,
      now: new Date('2026-12-02T00:00:00.000Z'),
    })
    expect(unassessed.claimState).toBe('NOT_ASSESSED')
    expect(unassessed.evidenceSuperseded).toBe(true) // the evidence is gone — honest staleness

    const unassessable = computeVerifyFacts({
      record: recordFixture(claim),
      current: { nodeId: NODE, label: 'No-bank topic', verifiedBank: 0, provenance: null },
      resolvedInCatalogue: true,
      now: new Date('2026-12-02T00:00:00.000Z'),
    })
    expect(unassessable.claimState).toBe('NOT_ASSESSABLE')
  })

  it('never mistakes an idempotent recomputation for an evidence change (content-based staleness)', () => {
    // Identical content with a newer row timestamp: the claim still matches
    // what the evidence shows — NOT superseded.
    const facts = computeVerifyFacts({
      record: recordFixture(claim),
      current: snap({ status: 'STRONG', accuracyPct: 85, distinctEvidence: 6, attemptCount: 2, correctDistinct: 5, statusReason: null, lastActivityAt: '2026-12-01T06:00:00.000Z' }),
      resolvedInCatalogue: true,
      now: new Date('2027-03-01T00:00:00.000Z'),
    })
    expect(facts.evidenceSuperseded).toBe(false)
    // Any genuine content change (even only last-activity) IS supersession.
    const moved = computeVerifyFacts({
      record: recordFixture(claim),
      current: snap({ status: 'STRONG', accuracyPct: 85, distinctEvidence: 6, attemptCount: 2, correctDistinct: 5, statusReason: null, lastActivityAt: '2026-12-02T06:00:00.000Z' }),
      resolvedInCatalogue: true,
      now: new Date('2027-03-01T00:00:00.000Z'),
    })
    expect(moved.evidenceSuperseded).toBe(true)
  })

  it('reports UNRESOLVED when the catalogue no longer contains the node', () => {
    const facts = computeVerifyFacts({
      record: recordFixture(claim),
      current: null,
      resolvedInCatalogue: false,
      now: new Date('2026-12-02T00:00:00.000Z'),
    })
    expect(facts.claimState).toBe('UNRESOLVED')
    expect(facts.integrityVerified).toBe(true)
    expect(facts.evidenceSuperseded).toBe(false) // cannot compare — UNRESOLVED says it
  })

  it('flags the review recommendation only after the documented cadence (60 days)', () => {
    const before = computeVerifyFacts({
      record: recordFixture(claim),
      current: snap(),
      resolvedInCatalogue: true,
      now: new Date('2026-12-30T00:00:00.000Z'),
    })
    expect(before.reviewRecommended).toBe(false)
    const after = computeVerifyFacts({
      record: recordFixture(claim),
      current: snap(),
      resolvedInCatalogue: true,
      now: new Date('2027-02-01T00:00:00.000Z'),
    })
    expect(after.reviewRecommended).toBe(true)
    expect(reviewRecommendedAfterFrom(new Date('2026-12-01T07:00:00.000Z')).toISOString()).toBe('2027-01-30T07:00:00.000Z')
  })
})

describe('learning proofs — portable artifact (bean-proof-v1)', () => {
  const claim = claimFixture()

  it('carries the frozen claim, integrity block, honest privacy flags and the offline recipe', () => {
    const artifact = buildProofArtifact({
      record: recordFixture(claim),
      claim,
      learnerRef: learnerRefFor('g-artifact-owner'),
    })
    expect(artifact.format).toBe('bean-proof-v1')
    expect(artifact.proofFormatVersion).toBe(1)
    expect(artifact.proofSchemaVersion).toBe(PROOF_SCHEMA_VERSION)
    expect(artifact.issuer.name).toBe('BEAN Education')
    expect(artifact.integrity.contentHash).toBe(claimContentHash(claim))
    expect(artifact.integrity.algorithm).toBe('sha256-canonical-json-v1')
    expect(artifact.privacy).toEqual({ shared: false, attemptsExposed: false, answersExposed: false, learnerIdentityExposed: false })
    expect(artifact.verification.offlineRecipe).toContain('SHA-256')
    expect(artifact.verification.issuerRequiredFor.length).toBe(3)
    expect(artifact.verification.onlineVerifyUrl).toBeNull()
  })

  it('never contains attempt ids, answers or learner identities', () => {
    const artifact = buildProofArtifact({ record: recordFixture(claim), claim, learnerRef: 'bpr_abc' })
    const text = JSON.stringify(artifact)
    expect(text).not.toContain('attemptId')
    expect(text).not.toContain('guestId')
    expect(text).not.toContain('studentId')
    expect(text).not.toContain('answersJson')
    expect(text).not.toContain('correctIndex')
  })

  it('derives a stable pseudonymous learner reference that is not the raw id and differs per learner', () => {
    const ref = learnerRefFor('g-artifact-owner')
    expect(ref).toMatch(/^bpr_[0-9a-f]{32}$/)
    expect(ref).not.toContain('g-artifact-owner')
    expect(learnerRefFor('g-artifact-owner')).toBe(ref)
    expect(learnerRefFor('g-artifact-other')).not.toBe(ref)
  })

  it('offline integrity check is actually reproducible from the artifact alone', () => {
    const artifact = buildProofArtifact({ record: recordFixture(claim), claim, learnerRef: 'bpr_abc' })
    // Recompute exactly what the recipe says: canonical JSON of the claim → sha256.
    const recomputed = createHash('sha256').update(canonicalClaimJson(artifact.claim), 'utf8').digest('hex')
    expect(recomputed).toBe(artifact.integrity.contentHash)
  })
})

describe('learning proofs — provenance mirrors the twin exactly', () => {
  it('extracts provenance for every banded/transition status and honest absence otherwise', () => {
    for (const status of ['INSUFFICIENT_EVIDENCE', 'LEARNING', 'DEVELOPING', 'STRONG', 'NEEDS_REVISION'] as const) {
      const p = provenanceFromGraphState({ masteryStatus: status, accuracyPct: 80, distinctEvidence: 6, attemptCount: 1, correctDistinct: 5, statusReason: null, lastActivityAt: null })
      expect(p).not.toBeNull()
      expect(p!.masteryStatus).toBe(status)
    }
    expect(provenanceFromGraphState({ masteryStatus: 'NOT_ASSESSED', accuracyPct: null, distinctEvidence: 0, attemptCount: 0, correctDistinct: 0, statusReason: null, lastActivityAt: null })).toBeNull()
  })
})

describe('learning proofs — bounded topic collection', () => {
  it('collects topic nodes from a graph tree deterministically (deep nesting)', () => {
    const leaf = (nodeId: string, label: string, status: string) => ({
      nodeType: 'TOPIC' as const,
      nodeId,
      kind: 'TOPIC' as const,
      refId: nodeId,
      label,
      state: { nodeId, refId: nodeId, label, masteryStatus: status, accuracyPct: null, distinctEvidence: 0, attemptCount: 0, correctDistinct: 0, statusReason: null, lastActivityAt: null, revision: null, openMistakes: 0, repeatGapMistakes: 0, verifiedBank: 6, evidenceLevel: 'NO_EVIDENCE' as const },
    })
    const branch = (nodeId: string, children: Parameters<typeof collectTopicStates>[0][]): Parameters<typeof collectTopicStates>[0] => ({
      nodeType: 'BRANCH' as const,
      nodeId,
      kind: 'EXAM' as const,
      refId: nodeId,
      label: nodeId,
      curriculumHref: null,
      coverage: { totalTopics: 0, assessedTopics: 0, demonstratedTopics: 0, weightedCorrect: 0, weightedEvidence: 0, weightedAccuracyPct: null, strongTopics: 0, developingTopics: 0, learningTopics: 0, needsRevisionTopics: 0, insufficientEvidenceTopics: 0, notAssessedTopics: 0, notAssessableTopics: 0 },
      children,
    })
    const tree = branch('exam:demo', [branch('exam:demo:main', [leaf('exam:demo:main:physics:mechanics:a', 'A', 'STRONG'), leaf('exam:demo:main:physics:mechanics:b', 'B', 'NOT_ASSESSED')]), leaf('exam:demo:main:chemistry:x', 'X', 'STRONG')])
    const topics = collectTopicStates(tree)
    expect(topics.map((t) => t.nodeId)).toEqual([
      'exam:demo:main:physics:mechanics:a',
      'exam:demo:main:physics:mechanics:b',
      'exam:demo:main:chemistry:x',
    ])
  })
})
