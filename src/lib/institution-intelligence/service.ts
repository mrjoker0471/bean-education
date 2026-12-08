import { db } from '@/lib/db'
import { fingerprintState } from '@/lib/learning/twin'
import { ORG_INSTRUCTOR_ROLES, isOperationalOrg, requireOrgRole } from '@/lib/institution'
import {
  II_ACTIVITY_WINDOW_DAYS,
  II_ALGORITHM_VERSION,
  II_AUDIT_ACTION,
  II_AUDIT_ENTITY,
  II_CONSENT_PURPOSE,
  II_MAX_ATTENTION_AREAS,
  II_MAX_CURRICULUM_TOPICS,
  II_MAX_MASTERY_ROWS,
  II_MAX_MEMBERS,
  II_MAX_TOPICS_IN_VIEW,
  II_MAX_TREND_POINTS,
  II_MIN_GROUP_LEARNERS,
  II_SCHEMA_VERSION,
  II_SEMANTICS_NOTES,
} from './constants'
import {
  iiGroupPayloadSchema,
  iiOrganizationPayloadSchema,
  type IiActivity,
  type IiAttentionArea,
  type IiAttentionSignal,
  type IiBandCounts,
  type IiCohortSummary,
  type IiConsentState,
  type IiCoverage,
  type IiGroupPayload,
  type IiOrganizationPayload,
  type IiTopicAggregate,
  type IiTrend,
} from './dto'

// ─── Institution Intelligence 1 — the only DB service for org aggregates ──────
// Aggregate-first by construction: every value returned to institution staff is
// a count, a distribution, a weighted ratio or a label snapshot. There is no
// code path here that selects a per-learner row for display, and the payload
// schemas (dto.ts) cannot represent one — the Teacher Intelligence Studio
// structural guarantee, applied to institution scope.
//
// Mastery rows are READ-ONLY: nothing in this module writes Attempt,
// TopicMastery, AcademicTopicMastery, RevisionScheduleItem, MistakeRecord,
// LearningAction, LearningProof, LearningTwinSnapshot or SimulationRun rows.
// The aggregation consumes the EXISTING mastery engines' output through the
// existing classifier semantics — no second mastery engine exists here.
//
// Subtraction resistance: institution-level detail is computed ONLY over
// cohorts that individually pass the privacy floor; cohorts below the floor are
// excluded from every institution-level figure (disclosed as counts), so
// institution totals always equal exactly the sum of what is shown.

export type ServiceResult<T> = { ok: true; data: T } | { ok: false; status: number; error: string }

const BAND_KEYS = {
  LEARNING: 'learning',
  DEVELOPING: 'developing',
  STRONG: 'strong',
  NEEDS_REVISION: 'needsRevision',
  INSUFFICIENT_EVIDENCE: 'insufficientEvidence',
} as const

function emptyBands(): IiBandCounts {
  return { learning: 0, developing: 0, strong: 0, needsRevision: 0, insufficientEvidence: 0 }
}

function bandsFromStatus(status: string): keyof IiBandCounts | null {
  switch (status) {
    case 'LEARNING':
      return BAND_KEYS.LEARNING
    case 'DEVELOPING':
      return BAND_KEYS.DEVELOPING
    case 'STRONG':
      return BAND_KEYS.STRONG
    case 'NEEDS_REVISION':
      return BAND_KEYS.NEEDS_REVISION
    case 'INSUFFICIENT_EVIDENCE':
      return BAND_KEYS.INSUFFICIENT_EVIDENCE
    default:
      return null
  }
}

function weightedAccuracyPct(correct: number, evidence: number): number | null {
  if (evidence <= 0) return null // never a fabricated zero
  return Math.round((correct / evidence) * 100)
}

function iso(d: Date): string {
  return d.toISOString()
}

function dayKeyInProductTimezone(now: Date): string {
  // The snapshot boundary is the product timezone (Asia/Kolkata) — the same
  // day-key convention the learner planner and the studio snapshots use.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now) // en-CA yields YYYY-MM-DD
}

// ─── Consent (mirrors the ConsentRecord per-purpose pattern) ─────────────────

export async function getInstitutionConsentState(studentId: string): Promise<IiConsentState> {
  const record = await db.consentRecord.findFirst({
    where: { studentId, purpose: II_CONSENT_PURPOSE },
    orderBy: { grantedAt: 'desc' },
  })
  if (!record) return { purpose: II_CONSENT_PURPOSE, granted: false, grantedAt: null, withdrawnAt: null }
  return {
    purpose: II_CONSENT_PURPOSE,
    granted: record.granted && record.withdrawnAt === null,
    grantedAt: iso(record.grantedAt),
    withdrawnAt: record.withdrawnAt ? iso(record.withdrawnAt) : null,
  }
}

async function auditConsentChange(studentId: string, actorRole: string, action: string, detail: string): Promise<void> {
  // Consent is a learner-level fact, so it is recorded in the audit stream of
  // every organization where the learner currently holds an ACTIVE membership —
  // those are exactly the institutions whose aggregate views the consent
  // affects. A learner with no active membership leaves no org-audit row (the
  // ConsentRecord row itself remains the durable, exportable record).
  try {
    const memberships = await db.organizationMembership.findMany({
      where: { studentId, status: 'ACTIVE' },
      select: { organizationId: true },
      take: 50,
    })
    for (const m of memberships) {
      await db.organizationAuditEvent.create({
        data: {
          organizationId: m.organizationId,
          entityType: II_AUDIT_ENTITY.INTELLIGENCE,
          entityId: m.organizationId,
          actorId: studentId,
          actorRole,
          action,
          detail,
        },
      })
    }
  } catch {
    // disclosed best-effort: audit persistence never breaks the consent write
  }
}

/** Grant institution evidence-share consent for the learner's own account. Idempotent. */
export async function grantInstitutionConsent(studentId: string, actorRole: string): Promise<IiConsentState> {
  const existing = await db.consentRecord.findFirst({
    where: { studentId, purpose: II_CONSENT_PURPOSE, granted: true, withdrawnAt: null },
    orderBy: { grantedAt: 'desc' },
  })
  if (!existing) {
    await db.consentRecord.create({ data: { studentId, purpose: II_CONSENT_PURPOSE, granted: true } })
    await auditConsentChange(
      studentId,
      actorRole,
      II_AUDIT_ACTION.CONSENT_GRANTED,
      `purpose ${II_CONSENT_PURPOSE} granted by the learner — their evidence may now contribute to aggregate institution views`,
    )
  }
  return getInstitutionConsentState(studentId)
}

/** Withdraw institution evidence-share consent. Stops future aggregation immediately. */
export async function withdrawInstitutionConsent(studentId: string, actorRole: string): Promise<IiConsentState> {
  const existing = await db.consentRecord.findFirst({
    where: { studentId, purpose: II_CONSENT_PURPOSE, granted: true, withdrawnAt: null },
    orderBy: { grantedAt: 'desc' },
  })
  if (existing) {
    await db.consentRecord.update({ where: { id: existing.id }, data: { withdrawnAt: new Date() } })
    await auditConsentChange(
      studentId,
      actorRole,
      II_AUDIT_ACTION.CONSENT_WITHDRAWN,
      `purpose ${II_CONSENT_PURPOSE} withdrawn by the learner — future institution aggregation stops immediately`,
    )
  }
  return getInstitutionConsentState(studentId)
}

// ─── Aggregation kernels (read-only over existing mastery rows) ──────────────

interface TopicAccumulator {
  domain: 'EXAM' | 'ACADEMIC'
  refId: string
  label: string
  learners: Set<string>
  distinctEvidence: number
  correctDistinct: number
  bands: IiBandCounts
}

type MasteryRow = {
  studentId: string | null
  topicId?: string | null
  academicTopicId?: string | null
  topicName?: string | null
  courseLabel?: string | null
  status: string
  evidenceQuestions: number
  correctDistinct: number
}

/** The TIS-1 accumulation recipe (keyed `domain:refId`), applied to org scope. */
function accumulateMasteryRows(rows: MasteryRow[], consented: Set<string>): Map<string, TopicAccumulator> {
  const byKey = new Map<string, TopicAccumulator>()
  for (const row of rows) {
    if (!row.studentId || !consented.has(row.studentId)) continue
    const domain = row.academicTopicId !== undefined && row.academicTopicId !== null ? 'ACADEMIC' : 'EXAM'
    const refId = (row.academicTopicId ?? row.topicId) as string
    if (!refId) continue
    const key = `${domain}:${refId}`
    let acc = byKey.get(key)
    if (!acc) {
      acc = {
        domain,
        refId,
        label: (row.topicName ?? row.courseLabel ?? refId).slice(0, 200),
        learners: new Set(),
        distinctEvidence: 0,
        correctDistinct: 0,
        bands: emptyBands(),
      }
      byKey.set(key, acc)
    }
    acc.learners.add(row.studentId)
    acc.distinctEvidence += row.evidenceQuestions
    acc.correctDistinct += row.correctDistinct
    const band = bandsFromStatus(row.status)
    if (band) acc.bands[band] += 1
  }
  return byKey
}

function topicAggregateFrom(acc: TopicAccumulator, verifiedBank: number | null): IiTopicAggregate {
  return {
    domain: acc.domain,
    refId: acc.refId,
    label: acc.label,
    learnersWithEvidence: acc.learners.size,
    distinctEvidence: acc.distinctEvidence,
    correctDistinct: acc.correctDistinct,
    weightedAccuracyPct: weightedAccuracyPct(acc.correctDistinct, acc.distinctEvidence),
    bands: acc.bands,
    verifiedBank,
  }
}

function coverageFrom(
  accumulators: TopicAccumulator[],
  curriculumTopics: Map<string, string>,
  universe: IiCoverage['topicUniverse'],
): IiCoverage {
  const totals = accumulators.reduce(
    (acc, a) => {
      acc.distinctEvidence += a.distinctEvidence
      acc.correctDistinct += a.correctDistinct
      for (const k of Object.keys(a.bands) as Array<keyof IiBandCounts>) acc.bands[k] += a.bands[k]
      if (a.bands.insufficientEvidence > 0) acc.insufficientTopics += 1
      if (a.bands.learning + a.bands.developing + a.bands.strong + a.bands.needsRevision > 0) acc.bandedTopics += 1
      return acc
    },
    { distinctEvidence: 0, correctDistinct: 0, bands: emptyBands(), insufficientTopics: 0, bandedTopics: 0 },
  )
  const evidenceTopics = accumulators.length
  // Curriculum topics WITH any evidence from contributing members — the rest
  // are honestly UNKNOWN (topicsWithoutEvidence), never fabricated.
  const curriculumWithEvidence =
    universe === 'ORG_CURRICULUM_PLUS_EVIDENCE'
      ? [...curriculumTopics.keys()].filter(id => accumulators.some(a => a.domain === 'ACADEMIC' && a.refId === id)).length
      : 0
  return {
    topicUniverse: universe,
    topicsWithEvidence: evidenceTopics,
    topicsWithoutEvidence: Math.max(curriculumTopics.size - curriculumWithEvidence, 0),
    topicsWithInsufficientEvidence: totals.insufficientTopics,
    topicsBanded: totals.bandedTopics,
    totalDistinctEvidence: totals.distinctEvidence,
    weightedAccuracyPct: weightedAccuracyPct(totals.correctDistinct, totals.distinctEvidence),
    bands: totals.bands,
  }
}

/** Deterministic, explainable attention score — reasons cite the real numbers. */
function buildAttention(t: IiTopicAggregate): IiAttentionArea | null {
  const reasons: string[] = []
  let score = 0
  if (t.bands.needsRevision > 0) {
    score += t.bands.needsRevision * 3
    reasons.push(`${t.bands.needsRevision} contributing member${t.bands.needsRevision === 1 ? '' : 's'} currently in the NEEDS_REVISION band`)
  }
  if (t.bands.insufficientEvidence > 0) {
    score += t.bands.insufficientEvidence * 2
    reasons.push(`${t.bands.insufficientEvidence} contributing member${t.bands.insufficientEvidence === 1 ? '' : 's'} still below the 5-question evidence minimum (INSUFFICIENT_EVIDENCE — unknown, not weak)`)
  }
  if (t.weightedAccuracyPct !== null && t.weightedAccuracyPct < 60) {
    score += 1
    reasons.push(`weighted accuracy ${t.weightedAccuracyPct}% over ${t.distinctEvidence} distinct answers is below the DEVELOPING threshold (60%)`)
  }
  if (reasons.length === 0) return null // no support signal — never invent a reason
  reasons.push(`evidence behind this: ${t.learnersWithEvidence} member${t.learnersWithEvidence === 1 ? '' : 's'}, ${t.distinctEvidence} distinct answers`)
  return { ...t, score, reasons, signal: { direction: 'INSUFFICIENT_HISTORY', earliestDayKey: null, latestDayKey: null, earliestSupportSignals: null, latestSupportSignals: null, earliestWeightedAccuracyPct: null, latestWeightedAccuracyPct: null } }
}

function supportSignalsOf(bands: IiBandCounts): number {
  return bands.needsRevision + bands.insufficientEvidence
}

/**
 * Evidence-signal readout over the retained snapshot window: compares the
 * topic's support-signal member counts between the earliest and the latest
 * snapshot (in the window) that contain it. Counts only — never a cause,
 * never a prediction.
 */
function buildSignal(topicKey: string, snapshotTopics: Array<{ dayKey: string; topics: IiTopicAggregate[] }>): IiAttentionSignal {
  const containing = snapshotTopics.filter(s => s.topics.some(t => `${t.domain}:${t.refId}` === topicKey))
  const empty: IiAttentionSignal = {
    direction: 'INSUFFICIENT_HISTORY',
    earliestDayKey: containing.length > 0 ? containing[0].dayKey : null,
    latestDayKey: containing.length > 0 ? containing[containing.length - 1].dayKey : null,
    earliestSupportSignals: null,
    latestSupportSignals: null,
    earliestWeightedAccuracyPct: null,
    latestWeightedAccuracyPct: null,
  }
  if (containing.length < 2) return empty
  const earliest = containing[0]
  const latest = containing[containing.length - 1]
  const eTopic = earliest.topics.find(t => `${t.domain}:${t.refId}` === topicKey)!
  const lTopic = latest.topics.find(t => `${t.domain}:${t.refId}` === topicKey)!
  const e = supportSignalsOf(eTopic.bands)
  const l = supportSignalsOf(lTopic.bands)
  return {
    direction: l < e ? 'FEWER_SUPPORT_SIGNALS' : l > e ? 'MORE_SUPPORT_SIGNALS' : 'UNCHANGED',
    earliestDayKey: earliest.dayKey,
    latestDayKey: latest.dayKey,
    earliestSupportSignals: e,
    latestSupportSignals: l,
    earliestWeightedAccuracyPct: eTopic.weightedAccuracyPct,
    latestWeightedAccuracyPct: lTopic.weightedAccuracyPct,
  }
}

async function verifiedBankForExamTopics(refIds: string[]): Promise<Map<string, number>> {
  if (refIds.length === 0) return new Map()
  const rows = await db.question.groupBy({
    by: ['topicId'],
    where: { topicId: { in: refIds }, verificationStatus: 'VERIFIED' },
    _count: { _all: true },
  })
  const map = new Map<string, number>()
  for (const r of rows) if (r.topicId) map.set(r.topicId, r._count._all)
  return map
}

async function buildActivity(consented: string[], now: Date): Promise<IiActivity> {
  const none = { in: ['___none___'] }
  const where = { studentId: consented.length > 0 ? { in: consented } : none, status: { in: ['SUBMITTED', 'TIMED_OUT'] } }
  const [total, window] = await Promise.all([
    db.attempt.groupBy({ by: ['studentId'], where, _count: { _all: true } }),
    db.attempt.groupBy({
      by: ['studentId'],
      where: { ...where, submittedAt: { gte: new Date(now.getTime() - II_ACTIVITY_WINDOW_DAYS * 24 * 60 * 60 * 1000) } },
      _count: { _all: true },
    }),
  ])
  return {
    windowDays: II_ACTIVITY_WINDOW_DAYS,
    activeLearnersInWindow: window.filter(a => a.studentId && consented.includes(a.studentId)).length,
    submittedAttemptsInWindow: window.reduce((n, a) => n + a._count._all, 0),
    submittedAttemptsTotal: total.reduce((n, a) => n + a._count._all, 0),
  }
}

// ─── Snapshot persistence (idempotent per day — twin/studio precedent) ───────

async function upsertDailySnapshot(
  organizationId: string,
  groupId: string, // "" = institution-level scope
  now: Date,
  coverage: IiCoverage,
  topics: IiTopicAggregate[],
  attention: IiAttentionArea[],
  activity: IiActivity,
): Promise<void> {
  const dayKey = dayKeyInProductTimezone(now)
  const fingerprint = fingerprintState({ coverage, topics, attention, activity })
  const coverageJson = JSON.stringify(coverage)
  const topicJson = JSON.stringify(topics)
  const attentionJson = attention.length > 0 ? JSON.stringify(attention) : null
  const activityJson = JSON.stringify(activity)
  const existing = await db.organizationIntelligenceSnapshot.findUnique({
    where: { organizationId_groupId_dayKey: { organizationId, groupId, dayKey } },
    select: { id: true, fingerprint: true },
  })
  if (existing) {
    if (existing.fingerprint === fingerprint) return // identical recomputation writes NOTHING
    await db.organizationIntelligenceSnapshot.update({
      where: { id: existing.id },
      data: { coverageJson, topicJson, attentionJson, activityJson, fingerprint },
    })
    return
  }
  await db.organizationIntelligenceSnapshot.create({
    data: { organizationId, groupId, dayKey, coverageJson, topicJson, attentionJson, activityJson, fingerprint },
  })
}

async function loadSnapshotWindow(
  organizationId: string,
  groupId: string,
): Promise<Array<{ dayKey: string; computedAt: Date; coverage: IiCoverage; topics: IiTopicAggregate[] }>> {
  const snaps = await db.organizationIntelligenceSnapshot.findMany({
    where: { organizationId, groupId },
    orderBy: { dayKey: 'desc' },
    take: II_MAX_TREND_POINTS,
  })
  return snaps
    .map(s => {
      try {
        return {
          dayKey: s.dayKey,
          computedAt: s.computedAt,
          coverage: JSON.parse(s.coverageJson) as IiCoverage,
          topics: JSON.parse(s.topicJson) as IiTopicAggregate[],
        }
      } catch {
        return null // a malformed stored snapshot contributes nothing — never fabricated
      }
    })
    .filter((s): s is { dayKey: string; computedAt: Date; coverage: IiCoverage; topics: IiTopicAggregate[] } => s !== null)
    .reverse() // ascending day order within the retained (most recent) window
}

function trendFrom(
  snapshots: Array<{ dayKey: string; computedAt: Date; coverage: IiCoverage }>,
): IiTrend {
  const points = snapshots.map(s => ({
    dayKey: s.dayKey,
    computedAt: iso(s.computedAt),
    weightedAccuracyPct: s.coverage.weightedAccuracyPct,
    topicsWithEvidence: s.coverage.topicsWithEvidence,
    totalDistinctEvidence: s.coverage.totalDistinctEvidence,
    bands: s.coverage.bands,
  }))
  if (points.length < 2) {
    return { trendAvailable: false, note: II_SEMANTICS_NOTES.trendNote, points }
  }
  return { trendAvailable: true, note: II_SEMANTICS_NOTES.trendNote, points }
}

// ─── Shared authorization guard ───────────────────────────────────────────────

interface OrgGuardOk {
  ok: true
  org: { id: string; name: string; slug: string; orgType: string }
  viewerRole: string
}
type OrgGuard = OrgGuardOk | { ok: false; status: number; error: string }

async function guardInstitutionView(organizationId: string, viewerStudentId: string): Promise<OrgGuard> {
  const org = await db.organization.findUnique({
    where: { id: organizationId },
    select: { id: true, name: true, slug: true, orgType: true, verificationStatus: true, isActive: true },
  })
  if (!org) return { ok: false, status: 404, error: 'Organization not found.' }
  const guard = await requireOrgRole(viewerStudentId, organizationId, ORG_INSTRUCTOR_ROLES)
  if (!guard.ok) return { ok: false, status: guard.status, error: guard.error }
  if (!isOperationalOrg({ verificationStatus: org.verificationStatus, isActive: org.isActive })) {
    // Verified-review status is displayed truthfully everywhere — an org whose
    // identity review is not APPROVED gets no learning aggregates at all.
    return { ok: false, status: 403, error: 'Institution intelligence is available once the organization review is APPROVED.' }
  }
  return { ok: true, org: { id: org.id, name: org.name, slug: org.slug, orgType: org.orgType }, viewerRole: guard.membership.role }
}

// ─── Cohort membership resolution ─────────────────────────────────────────────

interface GroupRow {
  id: string
  name: string
  status: string
  academicYear: string | null
  programmeLabel: string | null
  batchLabel: string | null
  sectionLabel: string | null
  trackLabel: string | null
}

interface CohortScope {
  group: GroupRow
  enrolledStudentIds: string[]
  consentedStudentIds: string[]
}

async function resolveCohortScopes(
  organizationId: string,
  memberStudentIds: string[],
  consented: Set<string>,
): Promise<{ all: CohortScope[]; truncated: boolean }> {
  const groups = (await db.organizationGroup.findMany({
    where: { organizationId },
    select: {
      id: true,
      name: true,
      status: true,
      academicYear: true,
      programmeLabel: true,
      batchLabel: true,
      sectionLabel: true,
      trackLabel: true,
    },
    orderBy: { name: 'asc' },
    take: 500,
  })) as GroupRow[]
  if (groups.length === 0) return { all: [], truncated: false }
  const membershipIdToStudent = new Map<string, string>()
  if (memberStudentIds.length > 0) {
    const rows = await db.organizationMembership.findMany({
      where: { organizationId, status: 'ACTIVE', studentId: { in: memberStudentIds } },
      select: { id: true, studentId: true },
    })
    for (const r of rows) if (r.studentId) membershipIdToStudent.set(r.id, r.studentId)
  }
  const enrollments = await db.organizationGroupMembership.findMany({
    where: { groupId: { in: groups.map(g => g.id) }, enrollmentState: 'ACTIVE' },
    select: { groupId: true, membershipId: true },
  })
  const byGroup = new Map<string, Set<string>>()
  for (const e of enrollments) {
    const studentId = membershipIdToStudent.get(e.membershipId)
    if (!studentId) continue
    let set = byGroup.get(e.groupId)
    if (!set) {
      set = new Set()
      byGroup.set(e.groupId, set)
    }
    set.add(studentId)
  }
  const all = groups.map(g => {
    const enrolled = [...(byGroup.get(g.id) ?? new Set<string>())]
    return {
      group: g,
      enrolledStudentIds: enrolled,
      consentedStudentIds: enrolled.filter(id => consented.has(id)),
    }
  })
  return { all, truncated: groups.length >= 500 }
}

/** The institution's own ORG-visible academic-course topics — the only curriculum binding that exists. */
async function orgCurriculumTopics(organizationId: string): Promise<Map<string, string>> {
  const courses = await db.academicCourse.findMany({
    where: { organizationId, isActive: true },
    select: {
      semesters: {
        select: {
          papers: {
            select: {
              units: {
                select: { topics: { select: { id: true, title: true } } },
              },
            },
          },
        },
      },
    },
    take: 60,
  })
  const topics = new Map<string, string>()
  for (const c of courses) {
    for (const sem of c.semesters) {
      for (const paper of sem.papers) {
        for (const unit of paper.units) {
          for (const topic of unit.topics) {
            if (!topics.has(topic.id) && topics.size < II_MAX_CURRICULUM_TOPICS) topics.set(topic.id, topic.title)
          }
        }
      }
    }
  }
  return topics
}

async function writeAccessAudit(
  organizationId: string,
  entityId: string,
  actorId: string,
  actorRole: string,
  action: string,
  detail: string,
): Promise<void> {
  // Meaningful access record in the established append-only org stream.
  // Best-effort: an audit write failure must never break the read.
  try {
    await db.organizationAuditEvent.create({
      data: {
        organizationId,
        entityType: II_AUDIT_ENTITY.INTELLIGENCE,
        entityId,
        actorId,
        actorRole,
        action,
        detail,
      },
    })
  } catch {
    // disclosed best-effort: audit persistence never blocks a read
  }
}

// ─── The institution read ─────────────────────────────────────────────────────

export async function buildOrganizationIntelligence(
  organizationId: string,
  viewerStudentId: string,
  now: Date = new Date(),
): Promise<ServiceResult<IiOrganizationPayload>> {
  const guard = await guardInstitutionView(organizationId, viewerStudentId)
  if (!guard.ok) return guard

  // Members and consent — re-resolved from live rows at EVERY aggregation, so
  // role changes, suspensions, consent withdrawal and account deletion take
  // effect at the very next view.
  const memberships = await db.organizationMembership.findMany({
    where: { organizationId, status: 'ACTIVE' },
    select: { studentId: true },
    take: II_MAX_MEMBERS,
  })
  const memberIds = memberships.map(m => m.studentId).filter((id): id is string => id !== null)
  const consentedRows =
    memberIds.length > 0
      ? await db.consentRecord.findMany({
          where: { studentId: { in: memberIds }, purpose: II_CONSENT_PURPOSE, granted: true, withdrawnAt: null },
          select: { studentId: true },
        })
      : []
  const consented = new Set(consentedRows.map(r => r.studentId))

  // Learner evidence is claim-linked by studentId — unlinked (studentId-null)
  // evidence is honest absence (never guessed, never joined by guest identity).
  const [examRows, academicRows] = await Promise.all([
    db.topicMastery.findMany({
      where: { studentId: consented.size > 0 ? { in: [...consented] } : { in: ['___none___'] } },
      select: { studentId: true, topicId: true, topicName: true, status: true, evidenceQuestions: true, correctDistinct: true },
      take: II_MAX_MASTERY_ROWS,
    }),
    db.academicTopicMastery.findMany({
      where: { studentId: consented.size > 0 ? { in: [...consented] } : { in: ['___none___'] } },
      select: { studentId: true, academicTopicId: true, topicName: true, status: true, evidenceQuestions: true, correctDistinct: true },
      take: II_MAX_MASTERY_ROWS,
    }),
  ])
  const masteryRows: MasteryRow[] = [
    ...examRows.map(r => ({ ...r })),
    ...academicRows.map(r => ({ ...r, topicId: undefined as unknown as string })),
  ]
  const consentedWithEvidence = new Set(masteryRows.map(r => r.studentId).filter((id): id is string => id !== null && consented.has(id)))

  const { all: cohorts } = await resolveCohortScopes(organizationId, memberIds, consented)

  // Per-cohort evidence resolution. The privacy floor is members-with-evidence
  // (not raw consent), matching the studio: a consented member without any
  // evidence rows contributes nothing observable.
  const qualifying = cohorts.filter(c => {
    const withEvidence = new Set(
      masteryRows.map(r => r.studentId).filter((id): id is string => id !== null && c.consentedStudentIds.includes(id)),
    )
    return withEvidence.size >= II_MIN_GROUP_LEARNERS
  })

  const activeCount = await db.organizationGroup.count({ where: { organizationId, status: 'ACTIVE' } })
  const archivedCount = await db.organizationGroup.count({ where: { organizationId, status: 'ARCHIVED' } })

  const summaries: IiCohortSummary[] = cohorts.slice(0, 100).map(c => {
    const withEvidence = new Set(
      masteryRows.map(r => r.studentId).filter((id): id is string => id !== null && c.consentedStudentIds.includes(id)),
    )
    const allowed = withEvidence.size >= II_MIN_GROUP_LEARNERS
    let coverage: IiCoverage | null = null
    if (allowed) {
      const acc = accumulateMasteryRows(
        masteryRows,
        new Set(c.consentedStudentIds),
      )
      coverage = coverageFrom([...acc.values()], new Map(), 'EVIDENCE_DERIVED')
    }
    return {
      groupId: c.group.id,
      name: c.group.name,
      status: c.group.status === 'ARCHIVED' ? 'ARCHIVED' : 'ACTIVE',
      enrolledCount: c.enrolledStudentIds.length,
      consentedMembers: c.consentedStudentIds.length,
      membersWithEvidence: withEvidence.size,
      topicDetailAllowed: allowed,
      coverage,
    }
  })

  // Roll-up over qualifying cohorts ONLY (subtraction resistance).
  const rollUpMembers = new Set<string>()
  for (const q of qualifying) for (const id of q.consentedStudentIds) rollUpMembers.add(id)
  const detailAllowed = qualifying.length > 0 && rollUpMembers.size >= II_MIN_GROUP_LEARNERS

  let coverage: IiCoverage | null = null
  let topics: IiTopicAggregate[] = []
  let attention: IiAttentionArea[] = []
  let activity: IiActivity = {
    windowDays: II_ACTIVITY_WINDOW_DAYS,
    activeLearnersInWindow: 0,
    submittedAttemptsInWindow: 0,
    submittedAttemptsTotal: 0,
  }

  if (detailAllowed) {
    const rollUpRows = masteryRows.filter(r => r.studentId !== null && rollUpMembers.has(r.studentId))
    const byKey = accumulateMasteryRows(rollUpRows, rollUpMembers)
    const curriculum = await orgCurriculumTopics(organizationId)
    const universe: IiCoverage['topicUniverse'] = curriculum.size > 0 ? 'ORG_CURRICULUM_PLUS_EVIDENCE' : 'EVIDENCE_DERIVED'
    coverage = coverageFrom([...byKey.values()], curriculum, universe)

    const accumulators = [...byKey.values()].sort(
      (a, b) => b.distinctEvidence - a.distinctEvidence || a.label.localeCompare(b.label),
    )
    const bounded = accumulators.slice(0, II_MAX_TOPICS_IN_VIEW)
    const examBank = await verifiedBankForExamTopics(bounded.filter(a => a.domain === 'EXAM').map(a => a.refId))
    topics = bounded.map(a => topicAggregateFrom(a, a.domain === 'EXAM' ? (examBank.get(a.refId) ?? 0) : null))

    const snapshots = await loadSnapshotWindow(organizationId, '')
    attention = topics
      .map(buildAttention)
      .filter((a): a is IiAttentionArea => a !== null)
      .sort((a, b) => b.score - a.score || b.distinctEvidence - a.distinctEvidence || a.label.localeCompare(b.label))
      .slice(0, II_MAX_ATTENTION_AREAS)
      .map(a => ({ ...a, signal: buildSignal(`${a.domain}:${a.refId}`, snapshots) }))

    activity = await buildActivity([...rollUpMembers], now)

    // Snapshot persistence is read-time and idempotent per day; the
    // counts-only state never stores a point — honest absence.
    try {
      await upsertDailySnapshot(organizationId, '', now, coverage, topics, attention, activity)
    } catch {
      // snapshot persistence never blocks the read
    }
  }

  const consentedOutsideQualifying = [...consented].filter(
    id => !qualifying.some(q => q.consentedStudentIds.includes(id)),
  ).length

  const payload: IiOrganizationPayload = {
    organization: guard.org,
    viewerRole: guard.viewerRole,
    members: {
      activeMembers: memberIds.length,
      consentedMembers: consented.size,
      membersWithEvidence: consentedWithEvidence.size,
    },
    detailAllowed,
    coverage,
    topics: detailAllowed ? topics : [],
    attention: detailAllowed ? attention : [],
    cohorts: {
      activeCount,
      archivedCount,
      qualifyingCount: qualifying.length,
      summaries,
      summariesTruncated: cohorts.length > 100,
    },
    exclusions: {
      cohortsBelowMinimum: cohorts.length - qualifying.length,
      consentedMembersOutsideQualifyingCohorts: consentedOutsideQualifying,
    },
    activity,
    trend: trendFrom(await loadSnapshotWindow(organizationId, '')),
    semantics: { ...II_SEMANTICS_NOTES },
    schemaVersion: II_SCHEMA_VERSION,
    algorithmVersion: II_ALGORITHM_VERSION,
    generatedAt: new Date().toISOString(),
  }

  // Structural privacy gate: the payload must validate against the
  // aggregate-only schema before it can leave the service.
  const parsed = iiOrganizationPayloadSchema.safeParse(payload)
  if (!parsed.success) return { ok: false, status: 500, error: 'Institution intelligence payload failed the aggregate-only contract.' }

  await writeAccessAudit(
    organizationId,
    organizationId,
    viewerStudentId,
    guard.viewerRole,
    II_AUDIT_ACTION.ACCESS_INTELLIGENCE,
    `institution intelligence viewed (${consented.size} consented / ${memberIds.length} active members; ${qualifying.length} qualifying cohorts; detail ${detailAllowed})`,
  )

  return { ok: true, data: parsed.data }
}

// ─── The cohort read ──────────────────────────────────────────────────────────

export async function buildGroupIntelligence(
  organizationId: string,
  groupId: string,
  viewerStudentId: string,
  now: Date = new Date(),
): Promise<ServiceResult<IiGroupPayload>> {
  const guard = await guardInstitutionView(organizationId, viewerStudentId)
  if (!guard.ok) return guard

  const group = (await db.organizationGroup.findUnique({
    where: { id: groupId },
    select: {
      id: true,
      name: true,
      status: true,
      academicYear: true,
      programmeLabel: true,
      batchLabel: true,
      sectionLabel: true,
      trackLabel: true,
      organizationId: true,
    },
  })) as (GroupRow & { organizationId: string }) | null
  if (!group || group.organizationId !== organizationId) {
    // An honest 404 — another institution's cohort is indistinguishable from a
    // nonexistent one.
    return { ok: false, status: 404, error: 'Cohort not found.' }
  }

  const memberships = await db.organizationMembership.findMany({
    where: { organizationId, status: 'ACTIVE' },
    select: { id: true, studentId: true },
    take: II_MAX_MEMBERS,
  })
  const membershipIdToStudent = new Map<string, string>()
  const memberIds: string[] = []
  for (const m of memberships) {
    if (m.studentId) {
      membershipIdToStudent.set(m.id, m.studentId)
      memberIds.push(m.studentId)
    }
  }
  const consentedRows =
    memberIds.length > 0
      ? await db.consentRecord.findMany({
          where: { studentId: { in: memberIds }, purpose: II_CONSENT_PURPOSE, granted: true, withdrawnAt: null },
          select: { studentId: true },
        })
      : []
  const consented = new Set(consentedRows.map(r => r.studentId))

  const enrollments = await db.organizationGroupMembership.findMany({
    where: { groupId, enrollmentState: 'ACTIVE' },
    select: { membershipId: true },
  })
  const enrolled = enrollments
    .map(e => membershipIdToStudent.get(e.membershipId))
    .filter((id): id is string => id !== undefined)
  const consentedEnrolled = enrolled.filter(id => consented.has(id))

  const [examRows, academicRows] = await Promise.all([
    db.topicMastery.findMany({
      where: { studentId: consentedEnrolled.length > 0 ? { in: consentedEnrolled } : { in: ['___none___'] } },
      select: { studentId: true, topicId: true, topicName: true, status: true, evidenceQuestions: true, correctDistinct: true },
      take: II_MAX_MASTERY_ROWS,
    }),
    db.academicTopicMastery.findMany({
      where: { studentId: consentedEnrolled.length > 0 ? { in: consentedEnrolled } : { in: ['___none___'] } },
      select: { studentId: true, academicTopicId: true, topicName: true, status: true, evidenceQuestions: true, correctDistinct: true },
      take: II_MAX_MASTERY_ROWS,
    }),
  ])
  const masteryRows: MasteryRow[] = [
    ...examRows.map(r => ({ ...r })),
    ...academicRows.map(r => ({ ...r, topicId: undefined as unknown as string })),
  ]
  const consentedSet = new Set(consentedEnrolled)
  const membersWithEvidence = new Set(
    masteryRows.map(r => r.studentId).filter((id): id is string => id !== null && consentedSet.has(id)),
  ).size
  const topicDetailAllowed = membersWithEvidence >= II_MIN_GROUP_LEARNERS

  let coverage: IiCoverage | null = null
  let topics: IiTopicAggregate[] = []
  let attention: IiAttentionArea[] = []
  let activity: IiActivity = {
    windowDays: II_ACTIVITY_WINDOW_DAYS,
    activeLearnersInWindow: 0,
    submittedAttemptsInWindow: 0,
    submittedAttemptsTotal: 0,
  }

  if (topicDetailAllowed) {
    const byKey = accumulateMasteryRows(masteryRows, consentedSet)
    const curriculum = await orgCurriculumTopics(organizationId)
    const universe: IiCoverage['topicUniverse'] = curriculum.size > 0 ? 'ORG_CURRICULUM_PLUS_EVIDENCE' : 'EVIDENCE_DERIVED'
    coverage = coverageFrom([...byKey.values()], curriculum, universe)

    const accumulators = [...byKey.values()].sort(
      (a, b) => b.distinctEvidence - a.distinctEvidence || a.label.localeCompare(b.label),
    )
    const bounded = accumulators.slice(0, II_MAX_TOPICS_IN_VIEW)
    const examBank = await verifiedBankForExamTopics(bounded.filter(a => a.domain === 'EXAM').map(a => a.refId))
    topics = bounded.map(a => topicAggregateFrom(a, a.domain === 'EXAM' ? (examBank.get(a.refId) ?? 0) : null))

    const snapshots = await loadSnapshotWindow(organizationId, groupId)
    attention = topics
      .map(buildAttention)
      .filter((a): a is IiAttentionArea => a !== null)
      .sort((a, b) => b.score - a.score || b.distinctEvidence - a.distinctEvidence || a.label.localeCompare(b.label))
      .slice(0, II_MAX_ATTENTION_AREAS)
      .map(a => ({ ...a, signal: buildSignal(`${a.domain}:${a.refId}`, snapshots) }))

    activity = await buildActivity(consentedEnrolled, now)

    try {
      await upsertDailySnapshot(organizationId, groupId, now, coverage, topics, attention, activity)
    } catch {
      // snapshot persistence never blocks the read
    }
  }

  const payload: IiGroupPayload = {
    organization: { id: guard.org.id, name: guard.org.name },
    group: {
      id: group.id,
      name: group.name,
      status: group.status === 'ARCHIVED' ? 'ARCHIVED' : 'ACTIVE',
      academicYear: group.academicYear,
      programmeLabel: group.programmeLabel,
      batchLabel: group.batchLabel,
      sectionLabel: group.sectionLabel,
      trackLabel: group.trackLabel,
    },
    cohort: {
      enrolledCount: enrolled.length,
      consentedMembers: consentedEnrolled.length,
      membersWithEvidence,
      cohortMinimum: II_MIN_GROUP_LEARNERS,
      topicDetailAllowed,
    },
    coverage,
    topics: topicDetailAllowed ? topics : [],
    attention: topicDetailAllowed ? attention : [],
    activity,
    trend: trendFrom(await loadSnapshotWindow(organizationId, groupId)),
    semantics: { ...II_SEMANTICS_NOTES },
    schemaVersion: II_SCHEMA_VERSION,
    algorithmVersion: II_ALGORITHM_VERSION,
    generatedAt: new Date().toISOString(),
  }

  const parsed = iiGroupPayloadSchema.safeParse(payload)
  if (!parsed.success) return { ok: false, status: 500, error: 'Cohort intelligence payload failed the aggregate-only contract.' }

  await writeAccessAudit(
    organizationId,
    groupId,
    viewerStudentId,
    guard.viewerRole,
    II_AUDIT_ACTION.ACCESS_COHORT_INTELLIGENCE,
    `cohort intelligence viewed for "${group.name}" (${consentedEnrolled.length} consented / ${enrolled.length} enrolled; membersWithEvidence ${membersWithEvidence}; detail ${topicDetailAllowed})`,
  )

  return { ok: true, data: parsed.data }
}
