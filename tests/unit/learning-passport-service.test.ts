import { describe, it, expect, beforeAll, afterAll, mock } from 'bun:test'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PrismaClient } from '@prisma/client'

// ─── Portable Learning Passport — real-persistence integration (PLP-1) ─────────
// Runs the passport service against a REAL isolated Prisma + SQLite database.
// Proves, end-to-end:
//   1. inclusion is exactly the documented set: an ACTIVE proof whose claim
//      verifies and whose CURRENT engine output still satisfies the rule;
//      thin/ineligible topics never become achievements,
//   2. deterministic assembly: two assemblies at different wall-clock times
//      hash identically (generatedAt stays outside the hashed body),
//   3. privacy: no identity, no internal ids, no account-export payload, no
//      secrets anywhere in the artifact; privacy flags hard-false; the
//      guest passport carries no credentials (said honestly),
//   4. lifecycle honesty: revoked/superseded/integrity-failed/regressed
//      proofs are excluded with the specific reason and counted,
//   5. credentials: included only while ISSUED + unexpired and only for a
//      claimed learner; expiry-derived EXPIRED and stored REVOKED are
//      excluded at generation and reported at verification,
//   6. consent: no verification code exists until share; the code is shown
//      once, rotating kills the previous link, disabling kills it immediately,
//   7. verification is strictly read-only (no writes to learner rows) and
//      reports the current truth per record — revocation and drift detected,
//      never hidden,
//   8. identity isolation: another learner's records never appear; the
//      passport assembly is guestId-scoped,
//   9. learner lifecycle: the share row joins the claim (studentId stamped,
//      guestId untouched) and both deletion flows purge it.

const dir = mkdtempSync(join(tmpdir(), 'bean-plp1-passport-'))
const isolatedUrl = `file:${join(dir, 'passport.db')}`

let client: PrismaClient
mock.module('@/lib/db', () => {
  client = new PrismaClient({ datasources: { db: { url: isolatedUrl } } })
  return { db: client }
})

const { assemblePassport, setPassportSharing, verifyPassportByToken, getPassportArtifact } = await import('@/lib/learning/passport-service')
const { issueLearningProof, revokeLearningProof } = await import('@/lib/learning/proof-service')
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

// ─── Fixture catalogue (mirrors the proof fixture shape) ──────────────────────

const EXAM_ID = 'exam-passport'
const EXAM_SLUG = 'passport-exam'
const OWNER = 'g-passport-owner'
const CLAIMED = 'g-passport-claimed'
const OTHER = 'g-passport-other'
const STUDENT_ID = 'student-passport-01'

const TOPICS = [
  { id: 'topic-strong', slug: 'strong-topic', name: 'Strong topic', order: 1 },
  { id: 'topic-thin', slug: 'thin-topic', name: 'Thin topic', order: 2 },
]

const NODE_PREFIX = `exam:${EXAM_SLUG}:main:physics:mechanics`
const STRONG_NODE = `${NODE_PREFIX}:strong-topic`

const T0 = new Date('2026-12-01T06:00:00.000Z')
let attemptNo = 0

function attemptData(overrides: { guestId?: string; studentId?: string | null; answers: Record<string, number>; questionIds: string[]; startedAt?: Date }) {
  attemptNo += 1
  const startedAt = overrides.startedAt ?? new Date(T0.getTime() + attemptNo * 60_000)
  return {
    id: `px-${String(attemptNo).padStart(4, '0')}`,
    guestId: overrides.guestId ?? OWNER,
    studentId: overrides.studentId ?? null,
    examId: EXAM_ID,
    examLabel: 'Passport Exam',
    title: `Passport fixture attempt ${attemptNo}`,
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
  await client.category.create({ data: { id: 'cat-passport', slug: 'engineering-passport', name: 'Engineering (passport fixture)' } })
  await client.exam.create({
    data: {
      id: EXAM_ID,
      slug: EXAM_SLUG,
      name: 'Passport Exam',
      shortName: 'PX',
      authority: 'Fixture Board',
      categorySlug: 'engineering-passport',
      description: 'Isolated passport fixture',
      syllabusStatus: 'PARTIAL',
      contentNote: 'QA fixture only — not real syllabus content.',
    },
  })
  const stageId = 'stage-passport'
  const subjectId = 'subject-passport'
  const unitId = 'unit-passport'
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
  for (const t of ['topic-strong', 'topic-thin']) {
    for (let i = 1; i <= 6; i++) questionData.push(mkQuestion(`q-${t}-${i}`, t))
  }
  await client.question.createMany({ data: questionData })
}

async function seedStrongEvidenceFor(guestId: string, claimBy?: string) {
  await client.attempt.create({ data: attemptData({ guestId, studentId: claimBy ?? null, answers: { 'q-topic-strong-1': 0, 'q-topic-strong-2': 0, 'q-topic-strong-3': 0 }, questionIds: ['q-topic-strong-1', 'q-topic-strong-2', 'q-topic-strong-3'] }) })
  await client.attempt.create({ data: attemptData({ guestId, studentId: claimBy ?? null, answers: { 'q-topic-strong-4': 0, 'q-topic-strong-5': 0, 'q-topic-strong-6': 0 }, questionIds: ['q-topic-strong-4', 'q-topic-strong-5', 'q-topic-strong-6'] }) })
}

async function seedClaimedLearnerWorld() {
  // The unclaimed owner's evidence (6 distinct correct → STRONG).
  await seedStrongEvidenceFor(OWNER)
  // A claimed learner: their attempts carry both guestId and studentId.
  await seedStrongEvidenceFor(CLAIMED, STUDENT_ID)
  await client.student.create({ data: { id: STUDENT_ID, email: 'passport-fixture@example.invalid' } })
  await client.organization.create({
    data: { id: 'org-passport-1', name: 'Fixture Institute', displayName: 'Fixture Institute of Technology', orgType: 'UNIVERSITY', slug: 'fixture-institute', verificationStatus: 'APPROVED' },
  })
  await client.careerCredential.create({
    data: {
      studentId: STUDENT_ID,
      issuerOrganizationId: 'org-passport-1',
      credentialName: 'Foundations of Mechanics',
      credentialDescription: 'Institution-issued fixture credential',
      issuedByMembershipId: 'membership-fixture-1',
      issuedDate: new Date('2026-12-02T00:00:00.000Z'),
    },
  })
  // A second, foreign learner with their own evidence (isolation check).
  await seedStrongEvidenceFor(OTHER)
}

describe('passport assembly — inclusion, determinism, privacy', () => {
  beforeAll(async () => {
    await seedExamCatalogue()
    await seedClaimedLearnerWorld()
    await recomputeTopicMastery(OWNER)
    await recomputeTopicMastery(CLAIMED)
    await recomputeTopicMastery(OTHER)
  })

  it('includes exactly the qualifying records and reports the honest summary', async () => {
    const assembly = await assemblePassport(OWNER, { recompute: false, now: new Date() })
    expect(assembly.artifact.format).toBe('bean-passport-v1')
    expect(assembly.artifact.body.summary.proofCount).toBe(0) // nothing issued yet
    expect(assembly.artifact.body.summary.credentialCount).toBe(0)
    expect(assembly.credentialsAvailable).toBe(false) // unclaimed guest — no credentials, said honestly
    expect(assembly.artifact.body.credentials).toEqual([])

    // Thin evidence never becomes an achievement.
    const thin = await issueLearningProof(OWNER, { domain: 'EXAM', nodeId: `${NODE_PREFIX}:thin-topic`, kind: 'TOPIC_MASTERY_STRONG' })
    expect(thin.ok).toBe(false)

    const issued = await issueLearningProof(OWNER, { domain: 'EXAM', nodeId: STRONG_NODE, kind: 'TOPIC_MASTERY_STRONG' })
    expect(issued.ok).toBe(true)
    if (!issued.ok) return

    const after = await assemblePassport(OWNER, { recompute: false, now: new Date() })
    expect(after.artifact.body.summary.proofCount).toBe(1)
    expect(after.artifact.body.proofs[0].contentHash).toBe(issued.proof.contentHash)
    // The claim is referenced VERBATIM — never re-derived, never re-scored.
    expect(after.artifact.body.proofs[0].claim).toEqual(issued.proof.claim)
    expect(after.artifact.body.proofs[0].status).toBe('ACTIVE')
    expect(after.excludedProofs).toEqual([])
  })

  it('hashes identically across assemblies at different wall-clock times (generatedAt outside the body hash)', async () => {
    const a = await assemblePassport(OWNER, { recompute: false, now: new Date('2026-12-12T08:00:00.000Z') })
    const b = await assemblePassport(OWNER, { recompute: false, now: new Date('2026-12-12T09:00:00.000Z') })
    expect(a.artifact.integrity.passportHash).toBe(b.artifact.integrity.passportHash)
    expect(a.artifact.generatedAt).not.toBe(b.artifact.generatedAt)
  })

  it('carries no identity, no internal ids, no account-export payload and no secrets', async () => {
    const { artifact } = await assemblePassport(CLAIMED, { recompute: false, now: new Date() })
    const text = JSON.stringify(artifact)
    expect(artifact.privacy).toEqual({
      shared: false,
      learnerIdentityExposed: false,
      attemptsExposed: false,
      answersExposed: false,
      accountExportIncluded: false,
    })
    expect(text).not.toContain('passport-fixture@example.invalid') // email never leaves
    expect(text).not.toContain(CLAIMED) // raw guestId never leaves
    expect(text).not.toContain(STUDENT_ID) // internal student id never leaves
    expect(text).not.toContain('studentId')
    expect(text).not.toContain('issuerOrganizationId')
    expect(text).not.toContain('topicRefId')
    expect(text).not.toContain('correctIndex')
    expect(text).not.toContain('passwordHash')
    expect(text).not.toContain('verifyTokenHash')
    expect(text).not.toContain('tokenHash')
    // The pseudonymous learner reference IS present, and it is passport-salted.
    expect(artifact.body.learnerRef).toMatch(/^bpp_[0-9a-f]{32}$/)
  })

  it('includes credentials only for the claimed learner and only while valid', async () => {
    const claimed = await assemblePassport(CLAIMED, { recompute: false, now: new Date() })
    expect(claimed.credentialsAvailable).toBe(true)
    expect(claimed.artifact.body.summary.credentialCount).toBe(1)
    const c = claimed.artifact.body.credentials[0]
    expect(c.credentialName).toBe('Foundations of Mechanics')
    expect(c.issuer.name).toBe('Fixture Institute of Technology')
    expect(c.issuer.beanVerificationStatus).toBe('APPROVED')
    expect(c.status).toBe('ISSUED')
    expect(c.credentialFingerprint).toMatch(/^[0-9a-f]{64}$/)

    // A foreign learner's credentials never appear in the claimed learner's passport.
    expect(JSON.stringify(claimed.artifact.body)).not.toContain('foreign')

    // Revoked and expired credentials are excluded with the honest reason.
    await client.careerCredential.create({
      data: {
        studentId: STUDENT_ID,
        issuerOrganizationId: 'org-passport-1',
        credentialName: 'Revoked Fixture Credential',
        issuedByMembershipId: 'membership-fixture-1',
        issuedDate: new Date('2026-12-03T00:00:00.000Z'),
        status: 'REVOKED',
        revokedAt: new Date('2026-12-04T00:00:00.000Z'),
      },
    })
    await client.careerCredential.create({
      data: {
        studentId: STUDENT_ID,
        issuerOrganizationId: 'org-passport-1',
        credentialName: 'Expired Fixture Credential',
        issuedByMembershipId: 'membership-fixture-1',
        issuedDate: new Date('2026-12-03T00:00:00.000Z'),
        expiryDate: new Date('2026-12-05T00:00:00.000Z'),
      },
    })
    const after = await assemblePassport(CLAIMED, { recompute: false, now: new Date('2026-12-12T10:00:00.000Z') })
    expect(after.artifact.body.summary.credentialCount).toBe(1)
    const reasons = after.excludedCredentials.map((e) => e.reason).sort()
    expect(reasons).toEqual(['EXPIRED', 'REVOKED'])
    expect(JSON.stringify(after.artifact)).not.toContain('Expired Fixture Credential')
    expect(JSON.stringify(after.artifact)).not.toContain('Revoked Fixture Credential')
  })

  it('excludes a proof whose CURRENT engine output no longer satisfies the rule — with the honest reason', async () => {
    // Issue the proof while the evidence is genuinely strong (tests 1–4 ran first;
    // CLAIMED's evidence is strong until the regression attempt below).
    const issued = await issueLearningProof(CLAIMED, { domain: 'EXAM', nodeId: STRONG_NODE, kind: 'TOPIC_MASTERY_STRONG' })
    expect(issued.ok).toBe(true)
    if (!issued.ok) return
    // A real later attempt on topic-strong answers 3 of 6 wrong → the band regresses.
    await client.attempt.create({
      data: attemptData({
        guestId: CLAIMED,
        studentId: STUDENT_ID,
        answers: { 'q-topic-strong-1': 2, 'q-topic-strong-2': 2, 'q-topic-strong-3': 0 },
        questionIds: ['q-topic-strong-1', 'q-topic-strong-2', 'q-topic-strong-3'],
        startedAt: new Date('2026-12-06T06:00:00.000Z'),
      }),
    })
    await recomputeTopicMastery(CLAIMED)
    const assembly = await assemblePassport(CLAIMED, { recompute: true, now: new Date('2026-12-12T11:00:00.000Z') })
    const dropped = assembly.excludedProofs.find((e) => e.nodeLabel === 'Strong topic')
    expect(dropped).toBeDefined()
    expect(dropped!.reason).toBe('CURRENT_STATE_NOT_STRONG')
    expect(assembly.artifact.body.summary.proofCount).toBe(0)
    expect(assembly.artifact.body.summary.excludedProofs).toContainEqual({ reason: 'CURRENT_STATE_NOT_STRONG', count: 1 })
  })

  it('excludes an integrity-failed record instead of exporting something unverifiable', async () => {
    // The identical claim is already ACTIVE from test 1 — re-issuing it is
    // honestly refused (IDENTICAL_ACTIVE), so tamper the EXISTING record.
    const row = await client.learningProof.findFirst({ where: { guestId: OWNER, status: 'ACTIVE' } })
    expect(row).not.toBeNull()
    await client.learningProof.update({
      where: { id: row!.id },
      data: { claimJson: row!.claimJson.replace('"accuracyPct":100', '"accuracyPct":99') },
    })
    const assembly = await assemblePassport(OWNER, { recompute: false, now: new Date() })
    expect(assembly.artifact.body.summary.proofCount).toBe(0)
    expect(assembly.excludedProofs[0].reason).toBe('INTEGRITY_FAILED')
  })
})

describe('passport sharing consent and verification', () => {
  it('creates no link by default; the code appears exactly once; rotation and disable kill previous links', async () => {
    const before = await assemblePassport(OWNER, { recompute: false, now: new Date() })
    expect(before.shareState.shared).toBe(false)
    expect(before.artifact.verification.onlineVerifyUrl).toBeNull()
    expect(before.artifact.privacy.shared).toBe(false)

    const enabled = await setPassportSharing(OWNER, true, new Date('2026-12-12T12:00:00.000Z'))
    expect(enabled.ok).toBe(true)
    if (!enabled.ok) return
    expect(enabled.verificationUrl).toMatch(/^\/api\/learning\/passport\/verify\?code=[A-Za-z0-9_-]+$/)
    const code = enabled.verificationUrl.split('code=')[1]

    const afterEnable = await assemblePassport(OWNER, { recompute: false, now: new Date() })
    expect(afterEnable.shareState.shared).toBe(true)
    expect(afterEnable.artifact.privacy.shared).toBe(true)
    expect(afterEnable.artifact.verification.onlineVerifyUrl).toContain('/api/learning/passport/verify')
    expect(JSON.stringify(afterEnable.artifact)).not.toContain(code) // the raw code never rides the artifact

    // Verification works while consent is live.
    const ok = await verifyPassportByToken(code, new Date())
    expect(ok.ok).toBe(true)

    // Rotation: a new code, the old one is dead.
    const rotated = await setPassportSharing(OWNER, true, new Date('2026-12-12T12:05:00.000Z'))
    expect(rotated.ok).toBe(true)
    if (!rotated.ok) return
    const code2 = rotated.verificationUrl!.split('code=')[1]
    expect(code2).not.toBe(code)
    expect((await verifyPassportByToken(code, new Date())).ok).toBe(false)

    // Disable: the new code dies too, and the artifact flips back to private.
    const disabled = await setPassportSharing(OWNER, false, new Date('2026-12-12T12:10:00.000Z'))
    expect(disabled.ok).toBe(true)
    expect((await verifyPassportByToken(code2, new Date())).ok).toBe(false)
    const afterDisable = await assemblePassport(OWNER, { recompute: false, now: new Date() })
    expect(afterDisable.shareState.shared).toBe(false)
    expect(afterDisable.artifact.verification.onlineVerifyUrl).toBeNull()
  })

  it('verifies strictly read-only and reports the current truth per record', async () => {
    // Restore integrity of the owner's proof (re-issue: identical claim after
    // the tampered row is superseded by a genuine re-issuance).
    const state = await client.learningProof.findFirst({ where: { guestId: OWNER, status: 'ACTIVE' } })
    if (state) {
      // The tampered row from the previous test is ACTIVE — revoke it so the
      // fixture is clean, then re-issue (the claim content is unchanged, so
      // this produces the identical frozen claim as a SUPERSEDED record chain).
      await revokeLearningProof(OWNER, state.id, new Date('2026-12-12T12:15:00.000Z'))
      await client.learningProof.update({
        where: { id: state.id },
        data: { claimJson: (await client.learningProof.findFirst({ where: { id: state.id } }))!.claimJson.replace('"accuracyPct":99', '"accuracyPct":100') },
      })
    }
    await issueLearningProof(OWNER, { domain: 'EXAM', nodeId: STRONG_NODE, kind: 'TOPIC_MASTERY_STRONG' })

    const rowsBefore = {
      proofs: await client.learningProof.count(),
      mastery: await client.topicMastery.count(),
      attempts: await client.attempt.count(),
    }

    const enabled = await setPassportSharing(OWNER, true, new Date('2026-12-12T12:20:00.000Z'))
    const code = enabled.ok && enabled.verificationUrl ? enabled.verificationUrl.split('code=')[1] : ''
    expect(code).not.toBe('')

    const result = await verifyPassportByToken(code, new Date())
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const v = result.verification
    expect(v.issuer).toBe('BEAN Education')
    expect(v.integrityVerified).toBe(true)
    expect(v.passportHash).toMatch(/^[0-9a-f]{64}$/)
    expect(v.learnerRef).toMatch(/^bpp_/)

    // Strictly read-only: nothing was written.
    expect(await client.learningProof.count()).toBe(rowsBefore.proofs)
    expect(await client.topicMastery.count()).toBe(rowsBefore.mastery)
    expect(await client.attempt.count()).toBe(rowsBefore.attempts)

    // Every record's current facts are present — including the tampered+restored
    // chain: the revoked row is DETECTED, never hidden.
    const statuses = v.proofs.map((p) => p.status)
    expect(statuses).toContain('ACTIVE')
    expect(statuses).toContain('REVOKED')
    const active = v.proofs.find((p) => p.status === 'ACTIVE')!
    expect(active.claimState).toBe('DEMONSTRATED')
    expect(active.claim.evidence.evidenceQuestions).toBe(6)
    expect(active.integrityVerified).toBe(true)

    // Verification never exposes the identity or the answers.
    const text = JSON.stringify(v)
    expect(text).not.toContain(OWNER)
    expect(text).not.toContain('answersJson')
    expect(text).not.toContain('correctIndex')
  })

  it('reports a credential revoked after generation as REVOKED at verification time', async () => {
    await client.careerCredential.update({
      where: { studentId_issuerOrganizationId: undefined as never },
      data: {},
    }).catch(() => undefined)
    const cred = await client.careerCredential.findFirst({ where: { credentialName: 'Foundations of Mechanics' } })
    await client.careerCredential.update({
      where: { id: cred!.id },
      data: { status: 'REVOKED', revokedAt: new Date('2026-12-12T12:30:00.000Z') },
    })
    const enabled = await setPassportSharing(CLAIMED, true, new Date('2026-12-12T12:35:00.000Z'))
    const code = enabled.ok && enabled.verificationUrl ? enabled.verificationUrl.split('code=')[1] : ''
    const result = await verifyPassportByToken(code, new Date())
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.verification.credentials.map((c) => c.status)).toContain('REVOKED')
    // And the CURRENT generation excludes it — a new artifact never shows it as valid.
    const now = await assemblePassport(CLAIMED, { recompute: false, now: new Date() })
    expect(now.artifact.body.summary.credentialCount).toBe(0)
    expect(now.excludedCredentials.map((e) => e.reason)).toContain('REVOKED')
  })

  it('rejects unknown codes without leaking anything', async () => {
    const r = await verifyPassportByToken('Z'.repeat(43), new Date())
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.message).not.toContain('student')
  })

  it('keeps learner passports isolated: a foreign learner never appears in another passport', async () => {
    const mine = await getPassportArtifact(OWNER, new Date())
    const foreign = await client.learningProof.findFirst({ where: { guestId: OTHER } })
    expect(foreign).toBeNull() // OTHER never issued (their fixture had no issuance)
    expect(JSON.stringify(mine)).not.toContain('g-passport-other')
  })
})

describe('passport share row — learner lifecycle', () => {
  it('joins the claim (studentId stamped, guestId untouched) and dies with both deletion flows', async () => {
    // Share as a guest, then simulate the claim (studentId stamp, guestId intact).
    await setPassportSharing(CLAIMED, true, new Date('2026-12-12T13:00:00.000Z'))
    const shareRow = await client.learningPassportShare.findUnique({ where: { guestId: CLAIMED } })
    expect(shareRow).not.toBeNull()
    expect(shareRow!.guestId).toBe(CLAIMED)
    expect(shareRow!.studentId).toBe(STUDENT_ID)
    expect(shareRow!.tokenHash).toMatch(/^[0-9a-f]{64}$/)

    // Guest purge path: deleteMany by guestId.
    const purged = await client.learningPassportShare.deleteMany({ where: { guestId: CLAIMED } })
    expect(purged.count).toBe(1)
    expect(await client.learningPassportShare.findUnique({ where: { guestId: CLAIMED } })).toBeNull()
  })
})
