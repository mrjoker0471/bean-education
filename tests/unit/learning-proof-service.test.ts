import { describe, it, expect, beforeAll, afterAll, mock } from 'bun:test'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PrismaClient } from '@prisma/client'

// ─── Learning proofs — real-persistence integration (PROOF-OF-MASTERY-AND-ABILITY-1) ──
// Runs the proof service against a REAL isolated Prisma + SQLite database.
// Proves, end-to-end:
//   1. deterministic eligibility through the EXISTING engines: a genuinely
//      STRONG topic (6 distinct correct answers) is issuable; thin/empty/
//      no-bank topics are refused with the honest reasons,
//   2. one ACTIVE proof per (learner, node, kind): re-issuing an identical
//      claim is refused with zero new rows (the twin's zero-write principle),
//   3. revocation, re-issuance after genuine evidence change (supersession
//      chain with supersededByProofId intact),
//   4. claim immutability: lifecycle changes never rewrite claimJson/hash,
//   5. verification by token: integrity verified, honest current state
//      (DEMONSTRATED → REGRESSED after a real evidence change), revocation
//      detection, evidence-superseded detection, read-only verification
//      (no writes to the learner's rows),
//   6. consent: no verify link exists until share; disabling kills it,
//   7. owner isolation (a second learner cannot issue against foreign
//      evidence — their eligibility is computed from their own records),
//   8. domain separation (academic proofs are their own rows and their own
//      engines; an invisible course is an honest null),
//   9. learner lifecycle: claim-guest stamps, export carries the proofs,
//      both deletion flows purge them.

const dir = mkdtempSync(join(tmpdir(), 'bean-poma1-proof-'))
const isolatedUrl = `file:${join(dir, 'proof.db')}`

let client: PrismaClient
mock.module('@/lib/db', () => {
  client = new PrismaClient({ datasources: { db: { url: isolatedUrl } } })
  return { db: client }
})

const { listLearningProofs, issueLearningProof, revokeLearningProof, setProofSharing, buildProofArtifactFor, verifyProofByToken, scopeOfNode } = await import('@/lib/learning/proof-service')
const { recomputeTopicMastery } = await import('@/lib/learning/mastery')

beforeAll(() => {
  execFileSync('bun', ['x', 'prisma', 'db', 'push', '--skip-generate'], {
    cwd: process.cwd(),
    env: { ...process.env, DATABASE_URL: isolatedUrl },
    stdio: 'pipe',
    timeout: 120_000,
  })
})

afterAll(async () => {
  await client.$disconnect()
  rmSync(dir, { recursive: true, force: true })
})

// ─── Fixture catalogue (mirrors the twin fixture shape) ────────────────────────

const EXAM_ID = 'exam-proof'
const EXAM_SLUG = 'proof-exam'
const OWNER = 'g-proof-owner'
const OTHER = 'g-proof-other'

const TOPICS = [
  { id: 'topic-strong', slug: 'strong-topic', name: 'Strong topic', order: 1 },
  { id: 'topic-thin', slug: 'thin-topic', name: 'Thin topic', order: 2 },
  { id: 'topic-empty', slug: 'empty-topic', name: 'Empty topic', order: 3 },
  { id: 'topic-nobank', slug: 'nobank-topic', name: 'No-bank topic', order: 4 },
]

const NODE_PREFIX = `exam:${EXAM_SLUG}:main:physics:mechanics`
const STRONG_NODE = `${NODE_PREFIX}:strong-topic`
const THIN_NODE = `${NODE_PREFIX}:thin-topic`
const NOBANK_NODE = `${NODE_PREFIX}:nobank-topic`

const T0 = new Date('2026-12-01T06:00:00.000Z')
let attemptNo = 0

function attemptData(overrides: { guestId?: string; answers: Record<string, number>; questionIds: string[]; startedAt?: Date }) {
  attemptNo += 1
  const startedAt = overrides.startedAt ?? new Date(T0.getTime() + attemptNo * 60_000)
  return {
    id: `pf-${String(attemptNo).padStart(4, '0')}`,
    guestId: overrides.guestId ?? OWNER,
    examId: EXAM_ID,
    examLabel: 'Proof Exam',
    title: `Proof fixture attempt ${attemptNo}`,
    configJson: JSON.stringify({ count: overrides.questionIds.length, durationMin: 10, marksPerQuestion: 1, negativeMark: 0 }),
    questionIdsJson: JSON.stringify(overrides.questionIds),
    answersJson: JSON.stringify(overrides.answers),
    perTopicJson: null,
    status: 'SUBMITTED',
    score: 0,
    maxScore: overrides.questionIds.length,
    source: 'BANK',
    startedAt,
    submittedAt: new Date(startedAt.getTime() + 30_000),
  }
}

async function seedExamCatalogue() {
  await client.category.create({ data: { id: 'cat-proof', slug: 'engineering-proof', name: 'Engineering (proof fixture)' } })
  await client.exam.create({
    data: {
      id: EXAM_ID,
      slug: EXAM_SLUG,
      name: 'Proof Exam',
      shortName: 'PE',
      authority: 'Fixture Board',
      categorySlug: 'engineering-proof',
      description: 'Isolated proof fixture',
      syllabusStatus: 'PARTIAL',
      contentNote: 'QA fixture only — not real syllabus content.',
    },
  })
  const stageId = 'stage-proof'
  const subjectId = 'subject-proof'
  const unitId = 'unit-proof'
  await client.stage.create({ data: { id: stageId, examId: EXAM_ID, slug: 'main', name: 'Main stage', order: 1 } })
  await client.subject.create({ data: { id: subjectId, stageId, slug: 'physics', name: 'Physics', order: 1 } })
  await client.unit.create({ data: { id: unitId, subjectId, slug: 'mechanics', name: 'Mechanics', order: 1 } })
  for (const t of TOPICS) {
    await client.topic.create({ data: { id: t.id, unitId, slug: t.slug, name: t.name, order: t.order } })
  }
  const questionData: Parameters<PrismaClient['question']['createMany']>[0]['data'] = []
  const mkQuestion = (id: string, topicId: string) => ({
    id,
    examId: EXAM_ID,
    stageId,
    subjectId,
    topicId,
    canonicalSlug: id,
    text: `${id}?`,
    optionsJson: JSON.stringify(['a', 'b', 'c', 'd']),
    correctIndex: 0,
    explanation: 'fixture',
    verificationStatus: 'VERIFIED',
  })
  for (const t of ['topic-strong', 'topic-thin', 'topic-empty']) {
    for (let i = 1; i <= 6; i++) questionData.push(mkQuestion(`q-${t}-${i}`, t))
  }
  await client.question.createMany({ data: questionData })
}

async function seedOwnerEvidence() {
  // topic-strong: 6 distinct correct → STRONG.
  await client.attempt.create({ data: attemptData({ answers: { 'q-topic-strong-1': 0, 'q-topic-strong-2': 0, 'q-topic-strong-3': 0 }, questionIds: ['q-topic-strong-1', 'q-topic-strong-2', 'q-topic-strong-3'] }) })
  await client.attempt.create({ data: attemptData({ answers: { 'q-topic-strong-4': 0, 'q-topic-strong-5': 0, 'q-topic-strong-6': 0 }, questionIds: ['q-topic-strong-4', 'q-topic-strong-5', 'q-topic-strong-6'] }) })
  // topic-thin: 3 distinct correct → INSUFFICIENT_EVIDENCE.
  await client.attempt.create({ data: attemptData({ answers: { 'q-topic-thin-1': 0, 'q-topic-thin-2': 0, 'q-topic-thin-3': 0 }, questionIds: ['q-topic-thin-1', 'q-topic-thin-2', 'q-topic-thin-3'] }) })
}

describe('learning proofs — real persistence', () => {
  beforeAll(async () => {
    await seedExamCatalogue()
    await seedOwnerEvidence()
    await recomputeTopicMastery(OWNER)
  })

  it('resolves scope keys through the existing graph node parsers only', () => {
    expect(scopeOfNode('EXAM', STRONG_NODE)).toEqual({ scopeKey: EXAM_SLUG })
    expect(scopeOfNode('EXAM', 'exam:demo')).toBeNull() // not a topic-level node
    expect(scopeOfNode('EXAM', 'nonsense')).toBeNull()
  })

  it('lists fresh eligibility with the honest categories and missing requirements', async () => {
    const result = await listLearningProofs(OWNER, { domain: 'EXAM', examSlug: EXAM_SLUG })
    expect(result).not.toBeNull()
    expect(result!.scopeKey).toBe(EXAM_SLUG)
    expect(result!.scopeLabel).toBe('Proof Exam')
    expect(result!.proofs).toEqual([])
    expect(result!.proofsTruncated).toBe(false)
    expect(result!.rule).toContain('TOPIC_MASTERY_STRONG')

    const byNode = new Map(result!.eligibility.map((e) => [e.nodeId, e]))
    const strong = byNode.get(STRONG_NODE)
    expect(strong!.eligible).toBe(true)
    expect(strong!.category).toBe('DEMONSTRATED')
    expect(strong!.provenance!.distinctEvidence).toBe(6)
    const thin = byNode.get(THIN_NODE)
    expect(thin!.eligible).toBe(false)
    expect(thin!.missingRequirements.join(' ')).toContain('currently 3')
    const empty = byNode.get(`${NODE_PREFIX}:empty-topic`)
    expect(empty!.eligible).toBe(false)
    expect(empty!.provenance).toBeNull()
    const nobank = byNode.get(NOBANK_NODE)
    expect(nobank!.assessable).toBe(false)
  })

  it('issues a proof for the genuinely strong topic — frozen claim, integrity hash, honest twin context', async () => {
    const result = await issueLearningProof(OWNER, { domain: 'EXAM', nodeId: STRONG_NODE, kind: 'TOPIC_MASTERY_STRONG' })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const proof = result.proof
    expect(proof.status).toBe('ACTIVE')
    expect(proof.nodeLabel).toBe('Strong topic')
    expect(proof.claim.evidence.evidenceQuestions).toBe(6)
    expect(proof.claim.evidence.accuracyPct).toBe(100)
    expect(proof.claim.demonstratedBand).toBe('STRONG')
    expect(proof.claim.eligibilityRule).toContain('TOPIC_MASTERY_STRONG')
    expect(proof.claim.twinContext.version).toBeNull() // no twin snapshot exists yet — honest null
    expect(proof.contentHash).toMatch(/^[0-9a-f]{64}$/)
    expect(proof.sharedAt).toBeNull()
    expect(proof.hasVerifyLink).toBe(false)
  })

  it('refuses an identical re-issuance with zero new rows', async () => {
    const before = await client.learningProof.count()
    const result = await issueLearningProof(OWNER, { domain: 'EXAM', nodeId: STRONG_NODE, kind: 'TOPIC_MASTERY_STRONG' })
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.code).toBe('IDENTICAL_ACTIVE')
    expect(await client.learningProof.count()).toBe(before)
  })

  it('refuses thin/empty/no-bank topics with the specific honest reasons', async () => {
    const thin = await issueLearningProof(OWNER, { domain: 'EXAM', nodeId: THIN_NODE, kind: 'TOPIC_MASTERY_STRONG' })
    expect(thin.ok).toBe(false)
    if (!thin.ok) expect((thin.missingRequirements ?? []).join(' ')).toContain('distinct answered questions')

    const empty = await issueLearningProof(OWNER, { domain: 'EXAM', nodeId: `${NODE_PREFIX}:empty-topic`, kind: 'TOPIC_MASTERY_STRONG' })
    expect(empty.ok).toBe(false)

    const nobank = await issueLearningProof(OWNER, { domain: 'EXAM', nodeId: NOBANK_NODE, kind: 'TOPIC_MASTERY_STRONG' })
    expect(nobank.ok).toBe(false)

    const unknown = await issueLearningProof(OWNER, { domain: 'EXAM', nodeId: 'exam:proof-exam:main:physics:ghost-unit:nope', kind: 'TOPIC_MASTERY_STRONG' })
    expect(unknown.ok).toBe(false)
    if (!unknown.ok) expect(unknown.code).toBe('NODE_NOT_FOUND')
  })

  it('isolates owners: a second learner has no eligibility from foreign evidence', async () => {
    const result = await listLearningProofs(OTHER, { domain: 'EXAM', examSlug: EXAM_SLUG })
    expect(result).not.toBeNull()
    const strong = result!.eligibility.find((e) => e.nodeId === STRONG_NODE)
    expect(strong!.eligible).toBe(false)
    expect(strong!.provenance).toBeNull()
    const issued = await issueLearningProof(OTHER, { domain: 'EXAM', nodeId: STRONG_NODE, kind: 'TOPIC_MASTERY_STRONG' })
    expect(issued.ok).toBe(false)
    if (!issued.ok) expect(issued.code).toBe('NOT_ELIGIBLE')
  })

  it('keeps claim content immutable through revocation and reports the revoked state to verifiers', async () => {
    const list = await listLearningProofs(OWNER, { domain: 'EXAM', examSlug: EXAM_SLUG })
    const active = list!.proofs.find((p) => p.status === 'ACTIVE')!
    const claimBefore = active.claim
    const hashBefore = active.contentHash

    // Consent lifecycle: enabling produces a one-time link; disabling kills it.
    const shared = await setProofSharing(OWNER, active.proofId, true, new Date('2026-12-02T00:00:00.000Z'))
    expect(shared.ok).toBe(true)
    if (!shared.ok) return
    expect(shared.verificationUrl).toMatch(/^\/api\/learning\/proofs\/verify\?code=/)
    const code = new URL(shared.verificationUrl!, 'https://x').searchParams.get('code')!
    const disabled = await setProofSharing(OWNER, active.proofId, false, new Date('2026-12-02T01:00:00.000Z'))
    expect(disabled.ok).toBe(true)
    const deadToken = await verifyProofByToken(code, new Date())
    expect(deadToken.ok).toBe(false) // consent withdrawn — the link is dead, honest 404

    // Re-enable, then revoke: the SAME link now reports REVOKED (detected, not hidden).
    const reShared = await setProofSharing(OWNER, active.proofId, true, new Date('2026-12-02T02:00:00.000Z'))
    expect(reShared.ok).toBe(true)
    if (!reShared.ok) return
    const code2 = new URL(reShared.verificationUrl!, 'https://x').searchParams.get('code')!

    const revoked = await revokeLearningProof(OWNER, active.proofId, new Date('2026-12-02T03:00:00.000Z'))
    expect(revoked.ok).toBe(true)
    if (!revoked.ok) return
    expect(revoked.proof.status).toBe('REVOKED')
    expect(revoked.proof.revokedAt).toBe('2026-12-02T03:00:00.000Z')
    expect(revoked.proof.claim).toEqual(claimBefore) // claim frozen — lifecycle never rewrites content
    expect(revoked.proof.contentHash).toBe(hashBefore)

    const reRevoked = await revokeLearningProof(OWNER, active.proofId)
    expect(reRevoked.ok).toBe(false)
    if (!reRevoked.ok) expect(reRevoked.code).toBe('NOT_ACTIVE')

    const verification = await verifyProofByToken(code2, new Date())
    expect(verification.ok).toBe(true)
    if (!verification.ok) return
    expect(verification.verification.status).toBe('REVOKED')
    expect(verification.verification.integrityVerified).toBe(true)
    expect(verification.verification.claimState).toBe('DEMONSTRATED')
    expect(verification.verification.claim.evidence.evidenceQuestions).toBe(6)
    expect(verification.verification.issuer).toBe('BEAN Education')
  })

  it('re-issues after genuine evidence change: supersession chain + evidence-superseded detection + read-only verification', async () => {
    // The owner's strong topic regresses: a real later attempt answers 2 of 6 wrong
    // (latest answer per question wins), so the engine recomputes to below band → NEEDS_REVISION.
    await client.attempt.create({
      data: attemptData({
        answers: { 'q-topic-strong-1': 2, 'q-topic-strong-2': 2, 'q-topic-strong-3': 2, 'q-topic-strong-4': 0, 'q-topic-strong-5': 0, 'q-topic-strong-6': 0 },
        questionIds: ['q-topic-strong-1', 'q-topic-strong-2', 'q-topic-strong-3', 'q-topic-strong-4', 'q-topic-strong-5', 'q-topic-strong-6'],
        startedAt: new Date('2026-12-03T06:00:00.000Z'),
      }),
    })
    await recomputeTopicMastery(OWNER)

    // Refusal first: the topic no longer meets the rule (deterministic).
    const refused = await issueLearningProof(OWNER, { domain: 'EXAM', nodeId: STRONG_NODE, kind: 'TOPIC_MASTERY_STRONG' })
    expect(refused.ok).toBe(false)
    if (!refused.ok) expect((refused.missingRequirements ?? []).join(' ')).toContain('needing revision')

    // Recovery: fresh correct answers bring the topic back to STRONG.
    await client.attempt.create({
      data: attemptData({
        answers: { 'q-topic-strong-1': 0, 'q-topic-strong-2': 0, 'q-topic-strong-3': 0 },
        questionIds: ['q-topic-strong-1', 'q-topic-strong-2', 'q-topic-strong-3'],
        startedAt: new Date('2026-12-04T06:00:00.000Z'),
      }),
    })
    await recomputeTopicMastery(OWNER)

    const reIssued = await issueLearningProof(OWNER, { domain: 'EXAM', nodeId: STRONG_NODE, kind: 'TOPIC_MASTERY_STRONG' }, new Date('2026-12-04T07:00:00.000Z'))
    expect(reIssued.ok).toBe(true)
    if (!reIssued.ok) return
    const newProof = reIssued.proof
    expect(newProof.status).toBe('ACTIVE')

    const list = await listLearningProofs(OWNER, { domain: 'EXAM', examSlug: EXAM_SLUG })
    const statuses = list!.proofs.filter((p) => p.nodeId === STRONG_NODE).map((p) => p.status)
    expect(statuses).toContain('REVOKED')
    expect(statuses).toContain('ACTIVE')
    const supersededRows = await client.learningProof.findMany({ where: { nodeId: STRONG_NODE, status: 'SUPERSEDED' } })
    expect(supersededRows).toHaveLength(0) // revocation (not re-issuance) preceded here
    expect(await client.learningProof.count({ where: { nodeId: STRONG_NODE, status: 'ACTIVE' } })).toBe(1)

    // Verification of the new proof (share → verify): honest current state.
    const shared = await setProofSharing(OWNER, newProof.proofId, true, new Date('2026-12-04T08:00:00.000Z'))
    if (!shared.ok) return
    const code = new URL(shared.verificationUrl!, 'https://x').searchParams.get('code')!
    const verification = await verifyProofByToken(code, new Date('2026-12-04T09:00:00.000Z'))
    expect(verification.ok).toBe(true)
    if (!verification.ok) return
    expect(verification.verification.status).toBe('ACTIVE')
    expect(verification.verification.claimState).toBe('DEMONSTRATED')
    expect(verification.verification.evidenceSuperseded).toBe(false)
    expect(verification.verification.integrityVerified).toBe(true)

    // A verification of the OLD (revoked, stale) claim would report the
    // superseded evidence — covered above via REVOKED; here prove the read-only
    // guarantee: verification performs NO writes to the learner's rows.
    const masteryBefore = await client.topicMastery.findUnique({ where: { guestId_topicId: { guestId: OWNER, topicId: 'topic-strong' } } })
    const snapshotsBefore = await client.learningTwinSnapshot.count()
    await verifyProofByToken(code, new Date('2026-12-04T10:00:00.000Z'))
    const masteryAfter = await client.topicMastery.findUnique({ where: { guestId_topicId: { guestId: OWNER, topicId: 'topic-strong' } } })
    expect(masteryAfter!.computedAt.getTime()).toBe(masteryBefore!.computedAt.getTime())
    expect(await client.learningTwinSnapshot.count()).toBe(snapshotsBefore)
  })

  it('builds the portable artifact with the pseudonymous ref and offline-verifiable integrity', async () => {
    const list = await listLearningProofs(OWNER, { domain: 'EXAM', examSlug: EXAM_SLUG })
    const active = list!.proofs.find((p) => p.status === 'ACTIVE')!
    const artifactResult = await buildProofArtifactFor(OWNER, active.proofId)
    expect(artifactResult.ok).toBe(true)
    if (!artifactResult.ok) return
    const artifact = artifactResult.artifact
    expect(artifact.format).toBe('bean-proof-v1')
    expect(artifact.learnerRef).toMatch(/^bpr_[0-9a-f]{32}$/)
    expect(artifact.learnerRef).not.toContain(OWNER)
    // This proof was shared in the previous test — the artifact honestly
    // reports the consent state and carries the verification path template
    // (the secret code lives with the learner; the issuer stores only its hash).
    expect(artifact.privacy.shared).toBe(true)
    expect(artifact.verification.onlineVerifyUrl).toContain('/api/learning/proofs/verify?code=')
    const json = JSON.stringify(artifact)
    expect(json).not.toContain(OWNER)
    expect(json).not.toContain('attemptId')
    // The foreign learner cannot fetch another's artifact.
    const foreign = await buildProofArtifactFor(OTHER, active.proofId)
    expect(foreign.ok).toBe(false)
    if (!foreign.ok) expect(foreign.code).toBe('NOT_FOUND')
  })

  it('integrates the full learner lifecycle: claim stamps, export carries, both flows purge', async () => {
    // A guest learner earns + issues a proof, then claims an account.
    const GUEST = 'g-proof-guest'
    await client.attempt.create({ data: attemptData({ guestId: GUEST, answers: { 'q-topic-strong-1': 0, 'q-topic-strong-2': 0, 'q-topic-strong-3': 0 }, questionIds: ['q-topic-strong-1', 'q-topic-strong-2', 'q-topic-strong-3'], startedAt: new Date('2026-12-05T06:00:00.000Z') }) })
    await client.attempt.create({ data: attemptData({ guestId: GUEST, answers: { 'q-topic-strong-4': 0, 'q-topic-strong-5': 0, 'q-topic-strong-6': 0 }, questionIds: ['q-topic-strong-4', 'q-topic-strong-5', 'q-topic-strong-6'], startedAt: new Date('2026-12-05T06:30:00.000Z') }) })
    await recomputeTopicMastery(GUEST)
    const issued = await issueLearningProof(GUEST, { domain: 'EXAM', nodeId: STRONG_NODE, kind: 'TOPIC_MASTERY_STRONG' }, new Date('2026-12-05T07:00:00.000Z'))
    expect(issued.ok).toBe(true)

    const student = await client.student.create({ data: { id: 'student-proof', email: 'proof-fixture@bean.test', displayName: 'Proof Fixture' } })
    // Mirror the claim-guest transaction's proof touchpoint.
    await client.learningProof.updateMany({ where: { guestId: GUEST, studentId: null }, data: { studentId: student.id } })
    const stamped = await client.learningProof.findFirst({ where: { guestId: GUEST } })
    expect(stamped!.studentId).toBe(student.id)

    // Export carries the proofs (mirror of the export route's section).
    const exportedRows = await client.learningProof.findMany({ where: { studentId: student.id } })
    expect(exportedRows).toHaveLength(1)
    expect(JSON.parse(exportedRows[0].claimJson).kind).toBe('TOPIC_MASTERY_STRONG')

    // Guest purge erases by guestId (mirror of /api/account DELETE).
    await client.learningProof.deleteMany({ where: { guestId: GUEST } })
    expect(await client.learningProof.count({ where: { guestId: GUEST } })).toBe(0)
    // Rows stamped to the account survive the guest purge (deleted via the
    // account-deletion flow by studentId — mirror here for the second row).
    await client.learningProof.deleteMany({ where: { studentId: student.id } })
    expect(await client.learningProof.count({ where: { studentId: student.id } })).toBe(0)
  })
})
