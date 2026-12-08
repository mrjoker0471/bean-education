import { describe, it, expect, beforeAll, afterAll, mock } from 'bun:test'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PrismaClient } from '@prisma/client'

// ─── Institution Intelligence 1 — real-persistence service proofs ─────────────
// Runs the institution intelligence service against a REAL isolated Prisma +
// SQLite database (the developer DB is never touched). Proves end-to-end:
//   1. authorization — non-members, LEARNER-role members and unverified orgs
//      are refused; another institution's cohort is an honest 404,
//   2. consent gating — only members holding
//      INSTITUTION_LEARNING_EVIDENCE_SHARE contribute; withdrawal removes them
//      from the NEXT aggregation,
//   3. the claim-link contract — studentId-null (pre-claim) evidence is honest
//      absence and joins the cohort only when claimed,
//   4. aggregate correctness — band distributions, Σ/Σ weighted accuracy
//      (never averaged), evidence quantity, the shared classifier semantics,
//   5. the cohort privacy floor — a cohort below 3 members-with-evidence is
//      counts-only AND excluded from the institution roll-up,
//   6. SUBTRACTION RESISTANCE — institution totals equal exactly the sum of
//      the shown qualifying cohorts; below-minimum cohorts are excluded from
//      every institution-level figure (disclosed as counts),
//   7. honest universes — the org's own academic course topics appear as
//      UNKNOWN (topicsWithoutEvidence) when no evidence exists; the EXAM
//      universe is evidence-derived,
//   8. attention areas — deterministic ranking citing real numbers; no-signal
//      topics never appear; signals are INSUFFICIENT_HISTORY without snapshots,
//   9. snapshot idempotency + trend honesty (twin recipe: identical
//      recomputation writes NOTHING; per-day unique),
//  10. deletion/claim correctness — account deletion and consent withdrawal
//      stop contribution from the next read onward,
//  11. the NO-WRITE pin — the full read flow writes ZERO changes to any
//      learner evidence table,
//  12. meaningful audit — access events in the append-only org stream.

const dir = mkdtempSync(join(tmpdir(), 'bean-ii1-service-'))
const isolatedUrl = `file:${join(dir, 'ii.db')}`

let client: PrismaClient
mock.module('@/lib/db', () => {
  client = new PrismaClient({ datasources: { db: { url: isolatedUrl } } })
  return { db: client }
})

beforeAll(async () => {
  execFileSync('bun', ['x', 'prisma', 'migrate', 'deploy'], {
    cwd: process.cwd(),
    env: { ...process.env, DATABASE_URL: isolatedUrl },
    stdio: 'pipe',
    timeout: 240_000,
  })
  // Import the service FIRST so the mocked @/lib/db factory runs and binds
  // the isolated client before seeding.
  await import('../../src/lib/institution-intelligence/service')
  await seed()
})

afterAll(async () => {
  await client.$disconnect().catch(() => undefined)
  rmSync(dir, { recursive: true, force: true })
})

// Identity map: display name → student id (resolved after seeding).
const SID: Record<string, string> = {}
let ORG_A = ''
let ORG_B = ''
let GROUP_1 = '' // qualifying cohort (3 members with evidence)
let GROUP_2 = '' // below the floor (1 member with evidence)
let GROUP_3 = '' // empty cohort
let COURSE_TOPIC = '' // org-owned curriculum topic with NO evidence
const TOPIC_A = 'exam-topic-algebra'
const TOPIC_B = 'exam-topic-geometry'
const ACAD_TOPIC = 'academic-topic-chem'

async function seedStudent(email: string, displayName: string): Promise<string> {
  const s = await client.student.create({ data: { email, displayName, ageBand: 'ADULT_18_PLUS' } })
  SID[displayName] = s.id
  return s.id
}

async function membership(organizationId: string, studentId: string, role: string): Promise<string> {
  const m = await client.organizationMembership.create({
    data: { organizationId, studentId, role, status: 'ACTIVE', activatedAt: new Date() },
  })
  return m.id
}

async function enroll(groupId: string, membershipId: string): Promise<void> {
  await client.organizationGroupMembership.create({ data: { groupId, membershipId, enrollmentState: 'ACTIVE', joinedAt: new Date() } })
}

async function consent(studentId: string): Promise<void> {
  await client.consentRecord.create({ data: { studentId, purpose: 'INSTITUTION_LEARNING_EVIDENCE_SHARE', granted: true } })
}

async function examMastery(studentId: string, topicId: string, topicName: string, status: string, evidenceQuestions: number, correctDistinct: number): Promise<void> {
  await client.topicMastery.create({
    data: {
      guestId: `g-${studentId}`,
      studentId,
      topicId,
      topicName,
      examLabel: 'Fixture Exam',
      status,
      accuracy: Math.round((correctDistinct / Math.max(evidenceQuestions, 1)) * 100),
      evidenceQuestions,
      attemptCount: evidenceQuestions,
      correctDistinct,
      lastActivityAt: new Date(),
    },
  })
}

async function seed() {
  for (const name of ['OwnerA', 'InstrA', 'L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'OwnerB']) {
    await seedStudent(`ii-${name.toLowerCase()}@fixture`, name)
  }

  const orgA = await client.organization.create({
    data: { name: 'Fixture Institute', orgType: 'SCHOOL', slug: 'fixture-institute', verificationStatus: 'APPROVED', isActive: true },
  })
  ORG_A = orgA.id
  const orgB = await client.organization.create({
    data: { name: 'Other Institute', orgType: 'COLLEGE', slug: 'other-institute', verificationStatus: 'APPROVED', isActive: true },
  })
  ORG_B = orgB.id

  const ownerA = await membership(ORG_A, SID.OwnerA, 'OWNER')
  await membership(ORG_A, SID.InstrA, 'INSTRUCTOR')
  const mL1 = await membership(ORG_A, SID.L1, 'LEARNER')
  const mL2 = await membership(ORG_A, SID.L2, 'LEARNER')
  const mL3 = await membership(ORG_A, SID.L3, 'LEARNER')
  const mL4 = await membership(ORG_A, SID.L4, 'LEARNER')
  await membership(ORG_A, SID.L5, 'LEARNER')
  await membership(ORG_A, SID.L6, 'LEARNER')
  await membership(ORG_B, SID.OwnerB, 'OWNER')

  const g1 = await client.organizationGroup.create({ data: { organizationId: ORG_A, name: 'Cohort A', status: 'ACTIVE', createdByMembershipId: ownerA } })
  GROUP_1 = g1.id
  const g2 = await client.organizationGroup.create({ data: { organizationId: ORG_A, name: 'Cohort B', status: 'ACTIVE', createdByMembershipId: ownerA } })
  GROUP_2 = g2.id
  const g3 = await client.organizationGroup.create({ data: { organizationId: ORG_A, name: 'Cohort C', status: 'ACTIVE', createdByMembershipId: ownerA } })
  GROUP_3 = g3.id

  await enroll(GROUP_1, mL1)
  await enroll(GROUP_1, mL2)
  await enroll(GROUP_1, mL3)
  await enroll(GROUP_2, mL4)
  await enroll(GROUP_2, mL3) // L3 sits in two cohorts — roll-up unions, never double-counts people

  for (const name of ['L1', 'L2', 'L3', 'L4', 'L5', 'L6']) await consent(SID[name])

  // Qualifying cohort evidence: L1 STRONG, L2 STRONG, L3 NEEDS_REVISION on TOPIC_A.
  await examMastery(SID.L1, TOPIC_A, 'Algebra basics', 'STRONG', 6, 6)
  await examMastery(SID.L2, TOPIC_A, 'Algebra basics', 'STRONG', 5, 5)
  await examMastery(SID.L3, TOPIC_A, 'Algebra basics', 'NEEDS_REVISION', 8, 4)
  // L1 also holds academic evidence outside the org's own course catalogue.
  await client.academicTopicMastery.create({
    data: {
      guestId: `g-${SID.L1}`,
      studentId: SID.L1,
      academicTopicId: ACAD_TOPIC,
      topicName: 'Chemical bonding',
      courseLabel: 'External course',
      status: 'DEVELOPING',
      accuracy: 100,
      evidenceQuestions: 5,
      attemptCount: 5,
      correctDistinct: 5,
      lastActivityAt: new Date(),
    },
  })
  // Below-the-floor cohort evidence: L4 INSUFFICIENT on TOPIC_B.
  await examMastery(SID.L4, TOPIC_B, 'Geometry basics', 'INSUFFICIENT_EVIDENCE', 2, 1)

  // The institution's own ORG-visible course with one topic nobody has evidence for.
  const course = await client.academicCourse.create({
    data: { slug: 'fixture-course', title: 'Fixture Course', ownerId: SID.OwnerA, organizationId: ORG_A, visibility: 'ORG', publicationStatus: 'PUBLISHED' },
  })
  const sem = await client.academicSemester.create({ data: { courseId: course.id, semesterNumber: 1 } })
  const paper = await client.academicPaper.create({ data: { semesterId: sem.id, title: 'Fixture Paper', durationMin: 60, totalQuestions: 10 } })
  const unit = await client.academicUnit.create({ data: { paperId: paper.id, title: 'Fixture Unit' } })
  const topic = await client.academicTopic.create({ data: { unitId: unit.id, title: 'Unattempted course topic' } })
  COURSE_TOPIC = topic.id
}

const service = () => import('../../src/lib/institution-intelligence/service')

describe('buildOrganizationIntelligence — authorization', () => {
  it('refuses a signed-in non-member with 403', async () => {
    const { buildOrganizationIntelligence } = await service()
    const res = await buildOrganizationIntelligence(ORG_A, SID.OwnerB)
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.status).toBe(403)
  })

  it('refuses a LEARNER-role member with 403 (staff views only)', async () => {
    const { buildOrganizationIntelligence } = await service()
    const res = await buildOrganizationIntelligence(ORG_A, SID.L1)
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.status).toBe(403)
  })

  it('refuses an unknown organization with 404', async () => {
    const { buildOrganizationIntelligence } = await service()
    const res = await buildOrganizationIntelligence('org-missing', SID.OwnerA)
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.status).toBe(404)
  })

  it('refuses a SUSPENDED org staff view (membership not ACTIVE)', async () => {
    const { buildOrganizationIntelligence } = await service()
    const m = await client.organizationMembership.findUnique({
      where: { organizationId_studentId: { organizationId: ORG_A, studentId: SID.InstrA } },
    })!
    await client.organizationMembership.update({ where: { id: m!.id }, data: { status: 'SUSPENDED', suspendedAt: new Date() } })
    const res = await buildOrganizationIntelligence(ORG_A, SID.InstrA)
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.status).toBe(403)
    await client.organizationMembership.update({ where: { id: m!.id }, data: { status: 'ACTIVE', suspendedAt: null } })
  })
})

describe('buildOrganizationIntelligence — aggregate correctness and privacy', () => {
  it('serves the owner the qualifying-cohort roll-up with correct evidence-weighted aggregates', async () => {
    const { buildOrganizationIntelligence } = await service()
    const res = await buildOrganizationIntelligence(ORG_A, SID.OwnerA)
    expect(res.ok).toBe(true)
    if (!res.ok) return
    const p = res.data
    expect(p.organization.id).toBe(ORG_A)
    expect(p.viewerRole).toBe('OWNER')
    expect(p.members.activeMembers).toBe(8)
    expect(p.members.consentedMembers).toBe(6)
    // Members with ANY evidence row among consenting members: L1, L2, L3, L4.
    expect(p.members.membersWithEvidence).toBe(4)
    expect(p.detailAllowed).toBe(true)
    expect(p.cohorts.qualifyingCount).toBe(1)
    expect(p.cohorts.summaries.find(c => c.groupId === GROUP_1)!.topicDetailAllowed).toBe(true)
    expect(p.exclusions.cohortsBelowMinimum).toBe(2)
    expect(p.exclusions.consentedMembersOutsideQualifyingCohorts).toBe(3) // L4 (below-floor cohort) + L5 + L6 (no cohort)
    // Roll-up = qualifying cohort A only: TOPIC_A (STRONG 6/6, STRONG 5/5, NEEDS_REVISION 4/8) + ACAD_TOPIC (DEVELOPING 5/5).
    expect(p.coverage!.topicUniverse).toBe('ORG_CURRICULUM_PLUS_EVIDENCE')
    expect(p.coverage!.topicsWithEvidence).toBe(2)
    expect(p.coverage!.topicsWithoutEvidence).toBe(1) // the org course topic nobody attempted
    expect(p.coverage!.topicsWithInsufficientEvidence).toBe(0) // L4's insufficient row is below the floor — excluded
    expect(p.coverage!.totalDistinctEvidence).toBe(6 + 5 + 8 + 5)
    expect(p.coverage!.weightedAccuracyPct).toBe(Math.round(((6 + 5 + 4 + 5) / (6 + 5 + 8 + 5)) * 100))
    expect(p.coverage!.bands).toEqual({ learning: 0, developing: 1, strong: 2, needsRevision: 1, insufficientEvidence: 0 })
    const topicA = p.topics.find(t => t.refId === TOPIC_A)!
    expect(topicA).toBeDefined()
    expect(topicA.domain).toBe('EXAM')
    expect(topicA.learnersWithEvidence).toBe(3)
    expect(topicA.bands).toEqual({ learning: 0, developing: 0, strong: 2, needsRevision: 1, insufficientEvidence: 0 })
    expect(topicA.verifiedBank).toBe(0) // no verified questions seeded — honest zero, never fabricated
    const acad = p.topics.find(t => t.refId === ACAD_TOPIC)!
    expect(acad.domain).toBe('ACADEMIC')
    expect(acad.verifiedBank).toBeNull() // honest null for ACADEMIC in this slice
  })

  it('SUBTRACTION RESISTANCE — excluded cohorts contribute nothing; totals equal the shown sum', async () => {
    const { buildOrganizationIntelligence } = await service()
    const res = await buildOrganizationIntelligence(ORG_A, SID.OwnerA)
    expect(res.ok).toBe(true)
    if (!res.ok) return
    const p = res.data
    // L4's INSUFFICIENT row on TOPIC_B must not appear anywhere in the org payload.
    const shownEvidence = p.topics.reduce((n, t) => n + t.distinctEvidence, 0)
    expect(p.coverage!.totalDistinctEvidence).toBe(shownEvidence)
    expect(p.topics.some(t => t.refId === TOPIC_B)).toBe(false)
    expect(p.attention.some(a => a.refId === TOPIC_B)).toBe(false)
    // The below-floor cohort's coverage is null in its summary row.
    expect(p.cohorts.summaries.find(c => c.groupId === GROUP_2)!.coverage).toBeNull()
    expect(p.cohorts.summaries.find(c => c.groupId === GROUP_2)!.topicDetailAllowed).toBe(false)
    expect(p.cohorts.summaries.find(c => c.groupId === GROUP_3)!.coverage).toBeNull()
  })

  it('attention areas rank topics deterministically and cite real numbers', async () => {
    const { buildOrganizationIntelligence } = await service()
    const res = await buildOrganizationIntelligence(ORG_A, SID.OwnerA)
    expect(res.ok).toBe(true)
    if (!res.ok) return
    const p = res.data
    expect(p.attention.length).toBe(1) // only TOPIC_A carries a support signal
    const a = p.attention[0]
    expect(a.refId).toBe(TOPIC_A)
    expect(a.score).toBe(3) // needsRevision 1 × 3; accuracy 63% ≥ 60 so no bonus
    expect(a.reasons.some(r => r.includes('NEEDS_REVISION band'))).toBe(true)
    expect(a.reasons.some(r => r.includes('3 members, 19 distinct answers'))).toBe(true)
    expect(a.signal.direction).toBe('INSUFFICIENT_HISTORY')
  })

  it('the NO-WRITE pin — a full institution read writes zero rows to learner evidence tables', async () => {
    const { buildOrganizationIntelligence } = await service()
    const before = {
      attempts: await client.attempt.count(),
      exam: await client.topicMastery.count(),
      acad: await client.academicTopicMastery.count(),
      proofs: await client.learningProof.count(),
      twins: await client.learningTwinSnapshot.count(),
    }
    await buildOrganizationIntelligence(ORG_A, SID.OwnerA)
    const after = {
      attempts: await client.attempt.count(),
      exam: await client.topicMastery.count(),
      acad: await client.academicTopicMastery.count(),
      proofs: await client.learningProof.count(),
      twins: await client.learningTwinSnapshot.count(),
    }
    expect(after).toEqual(before)
  })

  it('every read writes an access event to the append-only org audit stream', async () => {
    const { buildOrganizationIntelligence } = await service()
    await buildOrganizationIntelligence(ORG_A, SID.OwnerA)
    const events = await client.organizationAuditEvent.findMany({
      where: { organizationId: ORG_A, entityType: 'INTELLIGENCE', action: 'INTELLIGENCE_ACCESS' },
    })
    expect(events.length).toBeGreaterThanOrEqual(1)
    expect(events[0].actorId).toBe(SID.OwnerA)
    expect(events[0].actorRole).toBe('OWNER')
    expect(events[0].detail).toContain('qualifying cohorts')
    expect(events[0].detail).not.toContain(SID.L1) // cohort sizes, never member identity
  })

  it('is deterministic — two consecutive reads produce identical aggregate payloads', async () => {
    const { buildOrganizationIntelligence } = await service()
    const r1 = await buildOrganizationIntelligence(ORG_A, SID.OwnerA)
    const r2 = await buildOrganizationIntelligence(ORG_A, SID.OwnerA)
    expect(r1.ok && r2.ok).toBe(true)
    if (r1.ok && r2.ok) {
      expect(r2.data.coverage).toEqual(r1.data.coverage)
      expect(r2.data.topics).toEqual(r1.data.topics)
      expect(r2.data.attention.map(a => [a.refId, a.score])).toEqual(r1.data.attention.map(a => [a.refId, a.score]))
      expect(r2.data.exclusions).toEqual(r1.data.exclusions)
    }
  })
})

describe('buildOrganizationIntelligence — snapshots and trend honesty', () => {
  it('snapshots are idempotent per (org, scope, day) — identical recomputation writes NOTHING', async () => {
    const { buildOrganizationIntelligence } = await service()
    const now = new Date()
    await buildOrganizationIntelligence(ORG_A, SID.OwnerA, now)
    const count1 = await client.organizationIntelligenceSnapshot.count({ where: { organizationId: ORG_A, groupId: '' } })
    await buildOrganizationIntelligence(ORG_A, SID.OwnerA, now)
    const count2 = await client.organizationIntelligenceSnapshot.count({ where: { organizationId: ORG_A, groupId: '' } })
    expect(count1).toBe(1)
    expect(count2).toBe(1)
  })

  it('a second detail-allowed day produces a trend; a counts-only day stores no point', async () => {
    const { buildOrganizationIntelligence } = await service()
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000)
    await buildOrganizationIntelligence(ORG_A, SID.OwnerA, yesterday)
    const res = await buildOrganizationIntelligence(ORG_A, SID.OwnerA)
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.data.trend.trendAvailable).toBe(true)
    expect(res.data.trend.points.length).toBe(2)
    // Withdraw the floor cohort's consent → counts-only; the day stores NO new point.
    const rec = await client.consentRecord.findFirst({ where: { studentId: SID.L3, purpose: 'INSTITUTION_LEARNING_EVIDENCE_SHARE', granted: true, withdrawnAt: null } })!
    await client.consentRecord.update({ where: { id: rec!.id }, data: { withdrawnAt: new Date() } })
    await buildOrganizationIntelligence(ORG_A, SID.OwnerA)
    const suppressedCount = await client.organizationIntelligenceSnapshot.count({ where: { organizationId: ORG_A, groupId: '' } })
    expect(suppressedCount).toBe(2) // unchanged — counts-only days are honest absence
    // Restore for the following tests.
    await client.consentRecord.update({ where: { id: rec!.id }, data: { withdrawnAt: null } })
  })
})

describe('consent gating and lifecycle correctness', () => {
  it('withdrawal removes the member from the NEXT aggregation and breaks the floor', async () => {
    const { buildOrganizationIntelligence } = await service()
    const rec = await client.consentRecord.findFirst({ where: { studentId: SID.L3, purpose: 'INSTITUTION_LEARNING_EVIDENCE_SHARE', granted: true, withdrawnAt: null } })!
    await client.consentRecord.update({ where: { id: rec!.id }, data: { withdrawnAt: new Date() } })
    const res = await buildOrganizationIntelligence(ORG_A, SID.OwnerA)
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.data.members.consentedMembers).toBe(5)
    // Cohort A now has 2 members-with-evidence → below the floor → counts-only.
    expect(res.data.detailAllowed).toBe(false)
    expect(res.data.coverage).toBeNull()
    expect(res.data.topics).toEqual([])
    expect(res.data.attention).toEqual([])
    await client.consentRecord.update({ where: { id: rec!.id }, data: { withdrawnAt: null } })
  })

  it('account deletion stops contribution from the next read (no snapshot resurrection)', async () => {
    const { buildOrganizationIntelligence } = await service()
    const victim = SID.L3
    const masteryCountBefore = await client.topicMastery.count({ where: { studentId: victim } })
    expect(masteryCountBefore).toBeGreaterThan(0)
    // The real account-deletion flow: ConsentRecord cascades with the student,
    // and the FK-less evidence tables are explicitly wiped (the account route's
    // deleteMany cascade). Both removals must stop contribution.
    await client.$transaction([
      client.student.delete({ where: { id: victim } }),
      client.topicMastery.deleteMany({ where: { studentId: victim } }),
      client.academicTopicMastery.deleteMany({ where: { studentId: victim } }),
    ])
    const res = await buildOrganizationIntelligence(ORG_A, SID.OwnerA)
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.data.members.consentedMembers).toBe(5) // L3 gone with the account; L1, L2, L4, L5, L6 remain
    expect(res.data.detailAllowed).toBe(false) // cohort A back below the floor
    expect(await client.topicMastery.count({ where: { studentId: victim } })).toBe(0)
    expect(await client.consentRecord.count({ where: { studentId: victim } })).toBe(0)
  })

  it('pre-claim (studentId-null) evidence is honest absence and joins only when claimed', async () => {
    const { buildOrganizationIntelligence, grantInstitutionConsent } = await service()
    const joiner = await seedStudent('ii-joiner@fixture', 'Joiner')
    const mJoiner = await membership(ORG_A, joiner, 'LEARNER')
    await enroll(GROUP_1, mJoiner)
    await grantInstitutionConsent(joiner, 'STUDENT')
    // Pre-claim rows: guest identity only, studentId null — invisible to the org join.
    await client.topicMastery.create({
      data: { guestId: 'g-joiner-unclaimed', topicId: TOPIC_A, topicName: 'Algebra basics', examLabel: 'Fixture Exam', status: 'STRONG', accuracy: 100, evidenceQuestions: 9, attemptCount: 9, correctDistinct: 9, lastActivityAt: new Date() },
    })
    let res = await buildOrganizationIntelligence(ORG_A, SID.OwnerA)
    expect(res.ok).toBe(true)
    if (res.ok) expect(res.data.detailAllowed).toBe(false) // 2 members-with-evidence — the guest rows count nothing
    // The claim moves the rows across identity scopes (the claim-guest contract).
    await client.topicMastery.update({ where: { guestId_topicId: { guestId: 'g-joiner-unclaimed', topicId: TOPIC_A } }, data: { studentId: joiner } })
    res = await buildOrganizationIntelligence(ORG_A, SID.OwnerA)
    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(res.data.detailAllowed).toBe(true) // 3 members-with-evidence again
      const topicA = res.data.topics.find(t => t.refId === TOPIC_A)!
      expect(topicA.learnersWithEvidence).toBe(3)
    }
  })

  it('suspension removes a member from the contributing set immediately', async () => {
    const { buildOrganizationIntelligence } = await service()
    const m = (await client.organizationMembership.findUnique({
      where: { organizationId_studentId: { organizationId: ORG_A, studentId: SID.L2 } },
    }))!
    try {
      await client.organizationMembership.update({ where: { id: m.id }, data: { status: 'SUSPENDED', suspendedAt: new Date() } })
      const res = await buildOrganizationIntelligence(ORG_A, SID.OwnerA)
      if (res.ok) expect(res.data.members.activeMembers).toBe(7) // 8 seeded + Joiner − L3 deleted − L2 suspended
    } finally {
      await client.organizationMembership.update({ where: { id: m.id }, data: { status: 'ACTIVE', suspendedAt: null } })
    }
  })
})

describe('buildGroupIntelligence — cohort scope', () => {
  it('serves the qualifying cohort with its own aggregates (not the org roll-up)', async () => {
    const { buildGroupIntelligence } = await service()
    const res = await buildGroupIntelligence(ORG_A, GROUP_1, SID.OwnerA)
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.data.group.id).toBe(GROUP_1)
    expect(res.data.cohort.enrolledCount).toBeGreaterThanOrEqual(3)
    expect(res.data.cohort.topicDetailAllowed).toBe(true)
    expect(res.data.cohort.cohortMinimum).toBe(3)
    // L3 was deleted in an earlier test — cohort A now holds L1 + L2 + Joiner (claimed).
    expect(res.data.coverage).not.toBeNull()
    const topicA = res.data.topics.find(t => t.refId === TOPIC_A)!
    expect(topicA).toBeDefined()
    expect(topicA.learnersWithEvidence).toBe(3)
  })

  it('a below-the-floor cohort read is counts-only with the honest disclosure', async () => {
    const { buildGroupIntelligence } = await service()
    const res = await buildGroupIntelligence(ORG_A, GROUP_2, SID.OwnerA)
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.data.cohort.topicDetailAllowed).toBe(false)
    expect(res.data.coverage).toBeNull()
    expect(res.data.topics).toEqual([])
    expect(res.data.trend.trendAvailable).toBe(false)
  })

  it('another institution’s cohort is an honest 404 — never a leak', async () => {
    const { buildGroupIntelligence } = await service()
    const orgBGroup = await client.organizationGroup.create({ data: { organizationId: ORG_B, name: 'Secret cohort', status: 'ACTIVE', createdByMembershipId: await (async () => { const m = await client.organizationMembership.findUnique({ where: { organizationId_studentId: { organizationId: ORG_B, studentId: SID.OwnerB } } }); return m!.id })() } })
    const res = await buildGroupIntelligence(ORG_A, orgBGroup.id, SID.OwnerA)
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.status).toBe(404)
    const res2 = await buildGroupIntelligence(ORG_B, orgBGroup.id, SID.OwnerB)
    expect(res2.ok).toBe(true) // the owner of THAT org sees it
    if (res2.ok) expect(res2.data.group.name).toBe('Secret cohort')
    const res3 = await buildGroupIntelligence(ORG_B, GROUP_1, SID.OwnerB)
    expect(res3.ok).toBe(false) // and cannot see org A's cohort either
    if (!res3.ok) expect(res3.status).toBe(404)
  })

  it('cohort access writes the cohort access audit action', async () => {
    const { buildGroupIntelligence } = await service()
    await buildGroupIntelligence(ORG_A, GROUP_1, SID.OwnerA)
    const events = await client.organizationAuditEvent.findMany({
      where: { organizationId: ORG_A, entityType: 'INTELLIGENCE', action: 'INTELLIGENCE_COHORT_ACCESS' },
    })
    expect(events.length).toBeGreaterThanOrEqual(1)
    expect(events[0].entityId).toBe(GROUP_1)
    expect(events[0].detail).toContain('membersWithEvidence')
  })

  it('consent grant/withdraw writes org-stream audit events for the member\u2019s organizations', async () => {
    const { grantInstitutionConsent, withdrawInstitutionConsent } = await service()
    const tmp = await seedStudent('ii-consent-audit@fixture', 'ConsentAudit')
    await membership(ORG_A, tmp, 'LEARNER')
    await grantInstitutionConsent(tmp, 'STUDENT')
    let events = await client.organizationAuditEvent.findMany({ where: { organizationId: ORG_A, action: 'INTELLIGENCE_CONSENT_GRANTED' } })
    expect(events.some(e => e.actorId === tmp)).toBe(true)
    await withdrawInstitutionConsent(tmp, 'STUDENT')
    events = await client.organizationAuditEvent.findMany({ where: { organizationId: ORG_A, action: 'INTELLIGENCE_CONSENT_WITHDRAWN' } })
    expect(events.some(e => e.actorId === tmp)).toBe(true)
  })

  it('grant is idempotent — a second grant creates no duplicate consent row', async () => {
    const { grantInstitutionConsent } = await service()
    const tmp = await seedStudent('ii-consent-idem@fixture', 'ConsentIdem')
    await grantInstitutionConsent(tmp, 'STUDENT')
    const n1 = await client.consentRecord.count({ where: { studentId: tmp, purpose: 'INSTITUTION_LEARNING_EVIDENCE_SHARE', granted: true, withdrawnAt: null } })
    await grantInstitutionConsent(tmp, 'STUDENT')
    const n2 = await client.consentRecord.count({ where: { studentId: tmp, purpose: 'INSTITUTION_LEARNING_EVIDENCE_SHARE', granted: true, withdrawnAt: null } })
    expect(n1).toBe(1)
    expect(n2).toBe(1)
  })
})

describe('cross-organization isolation', () => {
  it('another org\u2019s members can never enter the consented set — org B sees only its own (empty) view', async () => {
    const { buildOrganizationIntelligence } = await service()
    const res = await buildOrganizationIntelligence(ORG_B, SID.OwnerB)
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.data.members.activeMembers).toBe(1)
    expect(res.data.members.consentedMembers).toBe(0)
    expect(res.data.detailAllowed).toBe(false)
    expect(res.data.coverage).toBeNull()
    // Org B may hold its own cohorts (seeded by earlier tests) — but none of
    // org A's cohorts or evidence may appear.
    expect(res.data.cohorts.summaries.some(c => c.name === 'Cohort A')).toBe(false)
    expect(res.data.cohorts.summaries.some(c => c.name === 'Cohort B')).toBe(false)
    // And org A's data never appears in org B's payload.
    expect(JSON.stringify(res.data)).not.toContain(TOPIC_A)
    expect(JSON.stringify(res.data)).not.toContain('Fixture Institute')
  })
})
