// ─── Learning proofs — DB-backed service (PROOF-OF-MASTERY-AND-ABILITY-1) ─────
// Orchestrates the proof lifecycle on top of the EXISTING deterministic
// engines, with the same recompute-then-read contract as the graph/twin reads:
//
//   LIST/ISSUE (owner-triggered):
//     1. recompute mastery through the existing engines (fresh source truth),
//     2. build the existing graph map (zero catalogue logic of our own),
//     3. assess deterministic eligibility with the pure engine (./proof),
//     4. issue → freeze the claim + integrity hash; an identical recomputation
//        of an already-active claim writes NOTHING; a genuinely new claim
//        supersedes the previous ACTIVE record in one transaction so at most
//        one ACTIVE proof exists per (learner, node, kind).
//
//   VERIFY (token-triggered, read-only): resolves the topic through the
//     record's stored topicRefId and re-reads the CURRENT mastery state —
//     it never triggers recomputation (a verification link must never write
//     to the learner's data) — and reports integrity, lifecycle status and
//     the honest current truth (demonstrated / regressed / stale /
//     unassessed / unresolved).
//
// Exam and academic domains stay structurally separate. Everything private
// returns no-store at the route layer; verification never exposes attempts,
// answers or learner identities.

import { createHash, randomBytes } from 'crypto'
import { db } from '@/lib/db'
import { safeParse } from '@/lib/serialize'
import { recomputeTopicMastery } from './mastery'
import { recomputeAcademicTopicMastery } from './academic-mastery'
import { buildKnowledgeMap } from './graph-service'
import { parseAcademicNodeId, parseExamNodeId } from './graph'
import type {
  AcademicCourseSummaryDTO,
  AcademicKnowledgeMapDTO,
  DomainMapDTO,
  GraphExamSummaryDTO,
  GraphTreeNodeDTO,
  KnowledgeMapDTO,
} from './graph-dto'
import { TWIN_SCHEMA_VERSION } from './twin-dto'
import {
  assessTopicEligibility,
  buildProofArtifact,
  buildProofClaim,
  collectTopicStates,
  computeVerifyFacts,
  learnerRefFor,
  provenanceFromGraphState,
  reviewRecommendedAfterFrom,
} from './proof'
import type { ProofRecordLike, ProofTopicSnapshot } from './proof'
import type {
  LearningProofsResponseDTO,
  ProofClaimDTO,
  ProofEligibilityDTO,
  ProofKind,
  ProofRecordDTO,
  ProofStatus,
  ProofVerificationDTO,
} from './proof-dto'
import {
  PROOF_ELIGIBILITY_ALGORITHM_VERSION,
  PROOF_KIND_TOPIC_MASTERY_STRONG,
  PROOF_RULE_V1,
  PROOF_SCHEMA_VERSION,
} from './proof-dto'
import type { AcademicViewer } from '@/lib/academic-server'

/** Honest bound on the returned record list (history accumulates; never silent). */
export const MAX_PROOF_RECORDS = 500

export interface ProofListParams {
  domain: 'EXAM' | 'ACADEMIC'
  examSlug?: string | null
  courseSlug?: string | null
  tz?: string | null
}

export interface ProofServiceParams {
  domain: 'EXAM' | 'ACADEMIC'
  nodeId: string
  kind: ProofKind
  tz?: string | null
}

export type ProofRecordRow = {
  id: string
  guestId: string
  domain: string
  nodeId: string
  topicRefId: string
  nodeLabel: string
  scopeKey: string
  scopeLabel: string
  kind: string
  status: string
  proofSchemaVersion: number
  eligibilityAlgorithmVersion: number
  claimJson: string
  contentHash: string
  evidenceComputedAt: Date
  issuedAt: Date
  revokedAt: Date | null
  supersededByProofId: string | null
  sharedAt: Date | null
  verifyTokenHash: string | null
  reviewRecommendedAfter: Date | null
}

function parseStoredClaim(raw: string): ProofClaimDTO | null {
  const parsed = safeParse<ProofClaimDTO>(raw, null as unknown as ProofClaimDTO)
  if (!parsed || typeof parsed !== 'object') return null
  if (typeof parsed.nodeId !== 'string' || !parsed.evidence || !parsed.masterySemantics) return null
  return parsed
}

export function proofRecordToDTO(row: ProofRecordRow): ProofRecordDTO | null {
  const claim = parseStoredClaim(row.claimJson)
  // An unreadable stored claim is reported honestly (row skipped from the
  // owned list) rather than guessed at.
  if (!claim) return null
  return {
    proofId: row.id,
    kind: row.kind as ProofKind,
    domain: row.domain as 'EXAM' | 'ACADEMIC',
    scopeKey: row.scopeKey,
    scopeLabel: row.scopeLabel,
    nodeId: row.nodeId,
    nodeLabel: row.nodeLabel,
    status: row.status as ProofStatus,
    issuedAt: row.issuedAt.toISOString(),
    revokedAt: row.revokedAt ? row.revokedAt.toISOString() : null,
    supersededByProofId: row.supersededByProofId,
    sharedAt: row.sharedAt ? row.sharedAt.toISOString() : null,
    hasVerifyLink: row.verifyTokenHash !== null,
    contentHash: row.contentHash,
    proofSchemaVersion: row.proofSchemaVersion,
    eligibilityAlgorithmVersion: row.eligibilityAlgorithmVersion,
    claim,
  }
}

/** Resolve the scope key from a topic-level node id (no parsing logic of our own). */
export function scopeOfNode(
  domain: 'EXAM' | 'ACADEMIC',
  nodeId: string,
): { scopeKey: string } | null {
  if (domain === 'EXAM') {
    const parsed = parseExamNodeId(nodeId)
    if (!parsed || !parsed.topic) return null
    return { scopeKey: parsed.exam }
  }
  const parsed = parseAcademicNodeId(nodeId)
  if (!parsed || !parsed.topic) return null
  return { scopeKey: parsed.course }
}

function findTopicInTree(tree: GraphTreeNodeDTO | null, nodeId: string): ReturnType<typeof collectTopicStates>[number] | null {
  const topics = collectTopicStates(tree)
  return topics.find((t) => t.nodeId === nodeId) ?? null
}

function scopeLabelOf(map: DomainMapDTO, scopeKey: string): string {
  if (map.domain === 'EXAM') {
    const exam = (map as KnowledgeMapDTO).selectedExam
    if (exam && exam.slug === scopeKey) return exam.name
    const listed = (map as KnowledgeMapDTO).exams?.find((e) => e.slug === scopeKey)
    return listed ? listed.name : scopeKey
  }
  const course = (map as AcademicKnowledgeMapDTO).selectedCourse
  if (course && course.slug === scopeKey) return course.title
  const listed = (map as AcademicKnowledgeMapDTO).courses?.find((c) => c.slug === scopeKey)
  return listed ? listed.title : scopeKey
}

/** Load every ACTIVE proof of the learner once, keyed 'domain:nodeId:kind'. */
async function activeProofIndex(guestId: string): Promise<Map<string, ProofRecordRow>> {
  const rows = await db.learningProof.findMany({
    where: { guestId, status: 'ACTIVE' },
    orderBy: { issuedAt: 'desc' },
  })
  const index = new Map<string, ProofRecordRow>()
  for (const row of rows) index.set(`${row.domain}:${row.nodeId}:${row.kind}`, row as ProofRecordRow)
  return index
}

function eligibilityFromMap(
  map: DomainMapDTO,
  domain: 'EXAM' | 'ACADEMIC',
  activeIdx: Map<string, ProofRecordRow>,
): ProofEligibilityDTO[] {
  const tree = map.domain === 'EXAM' ? (map as KnowledgeMapDTO).tree : (map as AcademicKnowledgeMapDTO).tree
  const topics = collectTopicStates(tree)
  return topics.map((topic) => {
    const active = activeIdx.get(`${domain}:${topic.nodeId}:${PROOF_KIND_TOPIC_MASTERY_STRONG}`)
    return assessTopicEligibility(
      {
        nodeId: topic.nodeId,
        label: topic.label,
        verifiedBank: topic.state.verifiedBank,
        provenance: provenanceFromGraphState(topic.state),
      },
      {
        domain,
        activeProof: active
          ? { proofId: active.id, issuedAt: active.issuedAt.toISOString(), contentHash: active.contentHash }
          : null,
      },
    )
  })
}

async function buildScopeMap(
  guestId: string,
  params: ProofListParams,
  now: Date,
  academicViewer?: AcademicViewer,
): Promise<DomainMapDTO | null> {
  if (params.domain === 'ACADEMIC') {
    const map = (await buildKnowledgeMap(guestId, { domain: 'ACADEMIC', courseSlug: params.courseSlug, tz: params.tz }, now, academicViewer)) as AcademicKnowledgeMapDTO
    if (map.domain !== 'ACADEMIC') return null
    if (!map.selectedCourse) return null // unknown slug OR invisible course — honest 404 upstream
    return map
  }
  const map = (await buildKnowledgeMap(guestId, { domain: 'EXAM', examSlug: params.examSlug, tz: params.tz }, now)) as KnowledgeMapDTO
  if (map.domain !== 'EXAM') return null
  if (!map.selectedExam) return null
  return map
}

/**
 * The learner's proofs for one scope + fresh per-topic eligibility.
 * Returns null when the scope does not exist / is not visible (honest 404).
 */
export async function listLearningProofs(
  guestId: string,
  params: ProofListParams,
  now = new Date(),
  academicViewer?: AcademicViewer,
): Promise<LearningProofsResponseDTO | null> {
  if (params.domain === 'ACADEMIC') await recomputeAcademicTopicMastery(guestId)
  else await recomputeTopicMastery(guestId)

  const map = await buildScopeMap(guestId, params, now, academicViewer)
  if (!map) return null
  const scopeKey = map.domain === 'EXAM' ? (map as KnowledgeMapDTO).selectedExam!.slug : (map as AcademicKnowledgeMapDTO).selectedCourse!.slug

  const [activeIdx, rows] = await Promise.all([
    activeProofIndex(guestId),
    db.learningProof.findMany({
      where: { guestId, domain: params.domain, scopeKey },
      orderBy: [{ issuedAt: 'desc' }, { id: 'desc' }],
      take: MAX_PROOF_RECORDS,
    }),
  ])

  const records = rows
    .map((r) => proofRecordToDTO(r as ProofRecordRow))
    .filter((r): r is ProofRecordDTO => r !== null)

  const eligibility = eligibilityFromMap(map, params.domain, activeIdx)

  const exams =
    map.domain === 'EXAM'
      ? ((map as KnowledgeMapDTO).exams ?? []).map((e: GraphExamSummaryDTO) => ({ slug: e.slug, name: e.name }))
      : null
  const courses =
    map.domain === 'ACADEMIC'
      ? ((map as AcademicKnowledgeMapDTO).courses ?? []).map((c: AcademicCourseSummaryDTO) => ({ slug: c.slug, title: c.title }))
      : null

  return {
    domain: params.domain,
    scopeKey,
    scopeLabel: scopeLabelOf(map, scopeKey),
    proofs: records,
    eligibility,
    exams,
    courses,
    rule: PROOF_RULE_V1,
    proofsTruncated: rows.length >= MAX_PROOF_RECORDS,
  }
}

export type IssueProofResult =
  | { ok: true; proof: ProofRecordDTO }
  | { ok: false; code: 'SCOPE_NOT_FOUND' | 'NODE_NOT_FOUND' | 'NOT_ELIGIBLE' | 'IDENTICAL_ACTIVE'; missingRequirements?: string[]; activeProofId?: string }

/**
 * Issue (or re-issue) one proof. Deterministic refusals are explicit: unknown
 * node, not eligible (with the honest reasons), identical claim already
 * active. A genuinely new claim supersedes the previous ACTIVE record in one
 * transaction so at most one ACTIVE proof exists per (learner, node, kind).
 */
export async function issueLearningProof(
  guestId: string,
  params: ProofServiceParams,
  now = new Date(),
  academicViewer?: AcademicViewer,
): Promise<IssueProofResult> {
  if (params.kind !== PROOF_KIND_TOPIC_MASTERY_STRONG) {
    return { ok: false, code: 'NOT_ELIGIBLE', missingRequirements: ['This proof kind is not supported by the current rule version.'] }
  }
  const scope = scopeOfNode(params.domain, params.nodeId)
  if (!scope) return { ok: false, code: 'NODE_NOT_FOUND' }

  if (params.domain === 'ACADEMIC') await recomputeAcademicTopicMastery(guestId)
  else await recomputeTopicMastery(guestId)

  const map = await buildScopeMap(
    guestId,
    { domain: params.domain, examSlug: params.domain === 'EXAM' ? scope.scopeKey : null, courseSlug: params.domain === 'ACADEMIC' ? scope.scopeKey : null, tz: params.tz },
    now,
    academicViewer,
  )
  if (!map) return { ok: false, code: 'SCOPE_NOT_FOUND' }

  const topic = findTopicInTree(map.domain === 'EXAM' ? (map as KnowledgeMapDTO).tree : (map as AcademicKnowledgeMapDTO).tree, params.nodeId)
  if (!topic) return { ok: false, code: 'NODE_NOT_FOUND' }

  const activeIdx = await activeProofIndex(guestId)
  const active = activeIdx.get(`${params.domain}:${params.nodeId}:${params.kind}`) ?? null

  const assessment = assessTopicEligibility(
    {
      nodeId: topic.nodeId,
      label: topic.label,
      verifiedBank: topic.state.verifiedBank,
      provenance: provenanceFromGraphState(topic.state),
    },
    { domain: params.domain, activeProof: active ? { proofId: active.id, issuedAt: active.issuedAt.toISOString(), contentHash: active.contentHash } : null },
  )
  if (!assessment.eligible || !assessment.provenance) {
    return { ok: false, code: 'NOT_ELIGIBLE', missingRequirements: assessment.missingRequirements, activeProofId: active?.id }
  }

  // The evidence anchor: the mastery row's computedAt (the existing engine's
  // own timestamp for this evidence state).
  const masteryRow =
    params.domain === 'EXAM'
      ? await db.topicMastery.findUnique({ where: { guestId_topicId: { guestId, topicId: topic.refId } } })
      : await db.academicTopicMastery.findUnique({ where: { guestId_academicTopicId: { guestId, academicTopicId: topic.refId } } })
  if (!masteryRow) {
    return { ok: false, code: 'NOT_ELIGIBLE', missingRequirements: assessment.missingRequirements, activeProofId: active?.id }
  }

  // Honest twin context: the verified snapshot for this scope, when one exists.
  const twinSnapshot = await db.learningTwinSnapshot.findUnique({
    where: { guestId_domain_scopeKey: { guestId, domain: params.domain, scopeKey: scope.scopeKey } },
  })

  const { claim, contentHash, claimJson } = buildProofClaim({
    kind: params.kind,
    domain: params.domain,
    scopeKey: scope.scopeKey,
    scopeLabel: scopeLabelOf(map, scope.scopeKey),
    nodeId: params.nodeId,
    nodeLabel: topic.label,
    provenance: { ...assessment.provenance, accuracyPct: assessment.provenance.accuracyPct ?? 0 },
    lastActivityAt: masteryRow.lastActivityAt ? masteryRow.lastActivityAt.toISOString() : null,
    twinContext: {
      twinSchemaVersion: TWIN_SCHEMA_VERSION,
      version: twinSnapshot ? twinSnapshot.version : null,
      stateFingerprint: twinSnapshot ? twinSnapshot.stateFingerprint : null,
    },
  })

  if (active && active.contentHash === contentHash) {
    // Identical recomputation of an already-active claim: zero duplicate
    // versions — the existing proof stands (the twin's zero-write principle).
    return { ok: false, code: 'IDENTICAL_ACTIVE', activeProofId: active.id }
  }

  let created: ProofRecordRow | null = null
  try {
    created = (await db.$transaction(async (tx) => {
      if (active) {
        await tx.learningProof.update({
          where: { id: active.id },
          data: { status: 'SUPERSEDED', activeKey: null },
        })
      }
      const row = await tx.learningProof.create({
        data: {
          guestId,
          domain: params.domain,
          nodeId: params.nodeId,
          topicRefId: topic.refId,
          nodeLabel: topic.label,
          scopeKey: scope.scopeKey,
          scopeLabel: scopeLabelOf(map, scope.scopeKey),
          kind: params.kind,
          status: 'ACTIVE',
          proofSchemaVersion: PROOF_SCHEMA_VERSION,
          eligibilityAlgorithmVersion: PROOF_ELIGIBILITY_ALGORITHM_VERSION,
          claimJson,
          contentHash,
          evidenceComputedAt: masteryRow.computedAt,
          issuedAt: now,
          reviewRecommendedAfter: reviewRecommendedAfterFrom(now),
          activeKey: `${guestId}:${params.domain}:${params.nodeId}:${params.kind}`,
        },
      })
      if (active) {
        await tx.learningProof.update({
          where: { id: active.id },
          data: { supersededByProofId: row.id },
        })
      }
      return row as unknown as ProofRecordRow
    })) as ProofRecordRow
  } catch (err) {
    // Concurrency: two issuances raced for the same active slot. The unique
    // activeKey decides the winner; the loser re-reads and reports honestly.
    if ((err as { code?: string })?.code !== 'P2002') throw err
    const winner = await db.learningProof.findFirst({
      where: { guestId, domain: params.domain, nodeId: params.nodeId, kind: params.kind, status: 'ACTIVE' },
    })
    if (winner && winner.contentHash === contentHash) {
      return { ok: false, code: 'IDENTICAL_ACTIVE', activeProofId: winner.id }
    }
    return {
      ok: false,
      code: 'NOT_ELIGIBLE',
      missingRequirements: ['Another proof for this topic was just recorded concurrently. Reload and review it before issuing again.'],
    }
  }

  const dto = proofRecordToDTO(created)
  if (!dto) return { ok: false, code: 'NOT_ELIGIBLE', missingRequirements: ['The recorded proof could not be read back. Reload and try again.'] }
  return { ok: true, proof: dto }
}

export type ProofMutationResult =
  | { ok: true; proof: ProofRecordDTO; verificationUrl?: string }
  | { ok: false; code: 'NOT_FOUND' | 'NOT_ACTIVE'; message: string }

/** Learner revocation — lifecycle only; the claim and hash are never rewritten. */
export async function revokeLearningProof(guestId: string, proofId: string, now = new Date()): Promise<ProofMutationResult> {
  const row = await db.learningProof.findFirst({ where: { id: proofId, guestId } })
  if (!row) return { ok: false, code: 'NOT_FOUND', message: 'No such proof record.' }
  if (row.status !== 'ACTIVE') {
    return { ok: false, code: 'NOT_ACTIVE', message: 'Only an active proof can be revoked.' }
  }
  const updated = await db.learningProof.update({
    where: { id: row.id },
    data: { status: 'REVOKED', revokedAt: now, activeKey: null },
  })
  const dto = proofRecordToDTO(updated as ProofRecordRow)
  if (!dto) return { ok: false, code: 'NOT_ACTIVE', message: 'The updated record could not be read back.' }
  return { ok: true, proof: dto }
}

/**
 * Explicit sharing consent. Enabling creates/rotates the verification link
 * (the raw code is returned ONCE — only its SHA-256 hash is stored). Disabling
 * withdraws consent and immediately kills the link.
 */
export async function setProofSharing(guestId: string, proofId: string, enable: boolean, now = new Date()): Promise<ProofMutationResult> {
  const row = await db.learningProof.findFirst({ where: { id: proofId, guestId } })
  if (!row) return { ok: false, code: 'NOT_FOUND', message: 'No such proof record.' }
  if (!enable) {
    const updated = await db.learningProof.update({
      where: { id: row.id },
      data: { verifyTokenHash: null, sharedAt: null },
    })
    const dto = proofRecordToDTO(updated as ProofRecordRow)
    if (!dto) return { ok: false, code: 'NOT_ACTIVE', message: 'The updated record could not be read back.' }
    return { ok: true, proof: dto }
  }
  const raw = randomBytes(32).toString('base64url')
  const tokenHash = createHash('sha256').update(raw, 'utf8').digest('hex')
  const updated = await db.learningProof.update({
    where: { id: row.id },
    data: { verifyTokenHash: tokenHash, sharedAt: now },
  })
  const dto = proofRecordToDTO(updated as ProofRecordRow)
  if (!dto) return { ok: false, code: 'NOT_ACTIVE', message: 'The updated record could not be read back.' }
  return { ok: true, proof: dto, verificationUrl: `/api/learning/proofs/verify?code=${raw}` }
}

export type ArtifactResult =
  | { ok: true; artifact: ReturnType<typeof buildProofArtifact> }
  | { ok: false; code: 'NOT_FOUND' | 'UNREADABLE'; message: string }

/** The portable "bean-proof-v1" artifact for one owned proof. */
export async function buildProofArtifactFor(guestId: string, proofId: string): Promise<ArtifactResult> {
  const row = await db.learningProof.findFirst({ where: { id: proofId, guestId } })
  if (!row) return { ok: false, code: 'NOT_FOUND', message: 'No such proof record.' }
  const claim = parseStoredClaim(row.claimJson)
  if (!claim) return { ok: false, code: 'UNREADABLE', message: 'The stored claim could not be parsed.' }
  const artifact = buildProofArtifact({
    record: row as unknown as ProofRecordLike,
    claim,
    learnerRef: learnerRefFor(guestId),
  })
  // The online verification path is disclosed only when the learner consented
  // to sharing; the secret code itself lives with the learner (the issuer
  // stores only its hash), so the artifact carries the template honestly.
  artifact.verification.onlineVerifyUrl = row.verifyTokenHash
    ? '/api/learning/proofs/verify?code=<the verification code issued when sharing was enabled>'
    : null
  return { ok: true, artifact }
}

export type VerifyResult =
  | { ok: true; verification: ProofVerificationDTO }
  | { ok: false; code: 'NOT_FOUND'; message: string }

/**
 * Token-based verification (read-only, minimal facts). Resolves the topic via
 * the record's stored topicRefId and reads the CURRENT persisted mastery
 * state — kept fresh by the evidence hook on every attempt submission — never
 * triggering recomputation, so a verification link can never write to the
 * learner's data.
 */
export async function verifyProofByToken(code: string, now = new Date()): Promise<VerifyResult> {
  const tokenHash = createHash('sha256').update(code, 'utf8').digest('hex')
  const row = (await db.learningProof.findFirst({ where: { verifyTokenHash: tokenHash } })) as ProofRecordRow | null
  if (!row) return { ok: false, code: 'NOT_FOUND', message: 'No verification record found for this code.' }

  const claim = parseStoredClaim(row.claimJson)
  if (!claim) {
    // An unreadable stored claim is itself the verification answer: integrity
    // cannot be established — reported honestly, never guessed.
    const unreadableClaim = unreadableClaimFor(row)
    return {
      ok: true,
      verification: {
        integrityVerified: false,
        integrityAlgorithm: null,
        status: row.status as ProofStatus,
        claimState: 'UNRESOLVED',
        evidenceSuperseded: false,
        reviewRecommended: false,
        issuedAt: row.issuedAt.toISOString(),
        revokedAt: row.revokedAt ? row.revokedAt.toISOString() : null,
        supersededByProofId: row.supersededByProofId,
        claim: unreadableClaim,
        checkedAt: now.toISOString(),
        issuer: 'BEAN Education',
      },
    }
  }

  // Current truth, read-only: catalogue resolution + mastery row + verified bank.
  const domain = row.domain as 'EXAM' | 'ACADEMIC'
  let resolved = false
  let current: ProofTopicSnapshot | null = null

  if (domain === 'EXAM') {
    const topic = await db.topic.findUnique({ where: { id: row.topicRefId } })
    resolved = topic !== null
    if (topic) {
      const [masteryRow, verifiedBank] = await Promise.all([
        db.topicMastery.findUnique({ where: { guestId_topicId: { guestId: row.guestId, topicId: row.topicRefId } } }),
        db.question.count({ where: { topicId: row.topicRefId, verificationStatus: 'VERIFIED' } }),
      ])
      if (masteryRow) {
        current = {
          nodeId: row.nodeId,
          label: topic.name,
          verifiedBank,
          provenance: {
            masteryStatus: masteryRow.status as 'STRONG',
            accuracyPct: masteryRow.accuracy,
            distinctEvidence: masteryRow.evidenceQuestions,
            attemptCount: masteryRow.attemptCount,
            correctDistinct: masteryRow.correctDistinct,
            statusReason: masteryRow.statusReason,
            lastActivityAt: masteryRow.lastActivityAt ? masteryRow.lastActivityAt.toISOString() : null,
          },
        }
      }
    }
  } else {
    const topic = await db.academicTopic.findUnique({ where: { id: row.topicRefId } })
    resolved = topic !== null
    if (topic) {
      const [masteryRow, verifiedBank] = await Promise.all([
        db.academicTopicMastery.findUnique({ where: { guestId_academicTopicId: { guestId: row.guestId, academicTopicId: row.topicRefId } } }),
        db.academicQuestion.count({ where: { topicId: row.topicRefId, verificationStatus: 'VERIFIED' } }),
      ])
      if (masteryRow) {
        current = {
          nodeId: row.nodeId,
          label: topic.title,
          verifiedBank,
          provenance: {
            masteryStatus: masteryRow.status as 'STRONG',
            accuracyPct: masteryRow.accuracy,
            distinctEvidence: masteryRow.evidenceQuestions,
            attemptCount: masteryRow.attemptCount,
            correctDistinct: masteryRow.correctDistinct,
            statusReason: masteryRow.statusReason,
            lastActivityAt: masteryRow.lastActivityAt ? masteryRow.lastActivityAt.toISOString() : null,
          },
        }
      }
    }
  }

  const facts = computeVerifyFacts({
    record: row as unknown as ProofRecordLike,
    current,
    resolvedInCatalogue: resolved,
    now,
  })

  return {
    ok: true,
    verification: {
      integrityVerified: facts.integrityVerified,
      integrityAlgorithm: facts.integrityVerified ? 'sha256-canonical-json-v1' : null,
      status: row.status as ProofStatus,
      claimState: facts.claimState,
      evidenceSuperseded: facts.evidenceSuperseded,
      reviewRecommended: facts.reviewRecommended,
      issuedAt: row.issuedAt.toISOString(),
      revokedAt: row.revokedAt ? row.revokedAt.toISOString() : null,
      supersededByProofId: row.supersededByProofId,
      claim,
      checkedAt: now.toISOString(),
      issuer: 'BEAN Education',
    },
  }
}

/** Honest structural fallback claim for a stored record that cannot be parsed. */
function unreadableClaimFor(row: ProofRecordRow): ProofClaimDTO {
  return {
    proofSchemaVersion: PROOF_SCHEMA_VERSION,
    eligibilityAlgorithmVersion: PROOF_ELIGIBILITY_ALGORITHM_VERSION,
    kind: row.kind as ProofKind,
    domain: row.domain as 'EXAM' | 'ACADEMIC',
    scopeKey: row.scopeKey,
    scopeLabel: row.scopeLabel,
    nodeId: row.nodeId,
    nodeLabel: row.nodeLabel,
    demonstratedBand: 'STRONG',
    evidence: {
      correctDistinct: 0,
      evidenceQuestions: 0,
      attemptCount: 0,
      accuracyPct: 0,
      statusReason: null,
      lastActivityAt: null,
    },
    masterySemantics: { minEvidenceQuestions: 0, strongThreshold: 0, developingThreshold: 0 },
    twinContext: { twinSchemaVersion: TWIN_SCHEMA_VERSION, version: null, stateFingerprint: null },
    eligibilityRule: 'The stored claim could not be parsed; integrity cannot be established.',
  }
}
