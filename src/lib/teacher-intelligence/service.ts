import { db } from '@/lib/db'
import { fingerprintState } from '@/lib/learning/twin'
import { listScenarioDefinitions } from '@/lib/simulation/scenarios'
import { resolveAlignments } from '@/lib/simulation/service'
import { SIMULATION_UNPROVEN_NOTE } from '@/lib/simulation/dto'
import {
  ACTIVITY_WINDOW_DAYS,
  MAX_TOPICS_IN_VIEW,
  MAX_TREND_POINTS,
  MIN_COHORT_LEARNERS,
  RETEACH_MAX_ITEMS,
  RETEACH_NOTE_MAX,
  TIS_AUDIT_ACTION,
  TIS_AUDIT_ENTITY,
  TIS_CONSENT_PURPOSE,
  TIS_DOMAIN,
  TIS_RETEACH_STATUS,
  TIS_SEMANTICS_NOTES,
} from './constants'
import {
  tisClassEvidencePayloadSchema,
  type TisBandCounts,
  type TisClassEvidencePayload,
  type TisConsentState,
  type TisCoverage,
  type TisPlanAction,
  type TisPlanItem,
  type TisPriority,
  type TisSimulationScenario,
  type TisTopicAggregate,
} from './dto'
import type { Prisma } from '@prisma/client'

// ─── Teacher Intelligence Studio 1 — the only DB service for class evidence ──
// Aggregate-first by construction: every value returned to a teacher is a
// count, a distribution, a weighted ratio or a label snapshot. There is no
// code path here that selects a per-learner row for display, and the payload
// schema (dto.ts) cannot represent one. Mastery rows are READ-ONLY: nothing in
// this module writes Attempt, TopicMastery, AcademicTopicMastery,
// RevisionScheduleItem, MistakeRecord, LearningAction, LearningProof,
// LearningTwinSnapshot, DocumentTopicMapping or SimulationRun rows.

export type ServiceResult<T> = { ok: true; data: T } | { ok: false; status: number; error: string }

const BAND_KEYS = {
  LEARNING: 'learning',
  DEVELOPING: 'developing',
  STRONG: 'strong',
  NEEDS_REVISION: 'needsRevision',
  INSUFFICIENT_EVIDENCE: 'insufficientEvidence',
} as const

function emptyBands(): TisBandCounts {
  return { learning: 0, developing: 0, strong: 0, needsRevision: 0, insufficientEvidence: 0 }
}

function bandsFromStatus(status: string): keyof TisBandCounts | null {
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

function iso(d: Date | null): string | null {
  return d ? d.toISOString() : null
}

function dayKeyInProductTimezone(now: Date): string {
  // The studio snapshot boundary is the product timezone (Asia/Kolkata), the
  // same day-key convention the learner planner uses.
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
  return parts // en-CA yields YYYY-MM-DD
}

// ─── Consent (mirrors the CI ConsentRecord pattern exactly) ──────────────────

export async function getTisConsentState(studentId: string): Promise<TisConsentState> {
  const record = await db.consentRecord.findFirst({
    where: { studentId, purpose: TIS_CONSENT_PURPOSE },
    orderBy: { grantedAt: 'desc' },
  })
  if (!record) return { purpose: TIS_CONSENT_PURPOSE, granted: false, grantedAt: null, withdrawnAt: null }
  return {
    purpose: TIS_CONSENT_PURPOSE,
    granted: record.granted && record.withdrawnAt === null,
    grantedAt: iso(record.grantedAt),
    withdrawnAt: iso(record.withdrawnAt),
  }
}

/** Grant evidence-contribution consent for the learner's own account. Idempotent. */
export async function grantTisConsent(studentId: string, actorRole: string): Promise<TisConsentState> {
  const existing = await db.consentRecord.findFirst({
    where: { studentId, purpose: TIS_CONSENT_PURPOSE, granted: true, withdrawnAt: null },
    orderBy: { grantedAt: 'desc' },
  })
  if (!existing) {
    await db.$transaction(async tx => {
      await tx.consentRecord.create({ data: { studentId, purpose: TIS_CONSENT_PURPOSE, granted: true } })
      await tx.teacherIntelAuditEvent.create({
        data: {
          entityType: TIS_AUDIT_ENTITY.CONSENT,
          entityId: studentId,
          actorId: studentId,
          actorRole,
          action: TIS_AUDIT_ACTION.CONSENT_GRANTED,
          detail: `purpose ${TIS_CONSENT_PURPOSE} granted by the learner`,
        },
      })
    })
  }
  return getTisConsentState(studentId)
}

/** Withdraw evidence-contribution consent. Stops future aggregation immediately. */
export async function withdrawTisConsent(studentId: string, actorRole: string): Promise<TisConsentState> {
  const existing = await db.consentRecord.findFirst({
    where: { studentId, purpose: TIS_CONSENT_PURPOSE, granted: true, withdrawnAt: null },
    orderBy: { grantedAt: 'desc' },
  })
  if (existing) {
    await db.$transaction(async tx => {
      await tx.consentRecord.update({ where: { id: existing.id }, data: { withdrawnAt: new Date() } })
      await tx.teacherIntelAuditEvent.create({
        data: {
          entityType: TIS_AUDIT_ENTITY.CONSENT,
          entityId: studentId,
          actorId: studentId,
          actorRole,
          action: TIS_AUDIT_ACTION.CONSENT_WITHDRAWN,
          detail: `purpose ${TIS_CONSENT_PURPOSE} withdrawn by the learner — future class aggregation stops immediately`,
        },
      })
    })
  }
  return getTisConsentState(studentId)
}

/** Student ids on the class roster (every booking state is shown honestly; CANCELLED excluded from the contributing cohort). */
async function classRosterStudentIds(classSessionId: string): Promise<{ all: string[]; contributing: string[] }> {
  const bookings = await db.classBooking.findMany({
    where: { classSessionId },
    select: { studentId: true, status: true },
  })
  const all = bookings.map(b => b.studentId)
  const contributing = bookings.filter(b => b.status !== 'CANCELLED').map(b => b.studentId)
  return { all, contributing: [...new Set(contributing)] }
}

/** The roster subset currently holding the evidence-share consent purpose. */
async function consentedSubset(studentIds: string[]): Promise<Set<string>> {
  if (studentIds.length === 0) return new Set()
  const rows = await db.consentRecord.findMany({
    where: { studentId: { in: studentIds }, purpose: TIS_CONSENT_PURPOSE, granted: true, withdrawnAt: null },
    select: { studentId: true },
  })
  return new Set(rows.map(r => r.studentId))
}

// ─── Aggregation (read-only over existing mastery rows) ──────────────────────

interface TopicAccumulator {
  domain: 'EXAM' | 'ACADEMIC'
  refId: string
  label: string
  learners: Set<string>
  distinctEvidence: number
  correctDistinct: number
  bands: TisBandCounts
}

function accumulateMasteryRows(
  rows: Array<{ studentId: string | null; topicId?: string; academicTopicId?: string; topicName?: string; courseLabel?: string | null; status: string; accuracy: number; evidenceQuestions: number; correctDistinct: number }>,
  consented: Set<string>,
): Map<string, TopicAccumulator> {
  const byKey = new Map<string, TopicAccumulator>()
  for (const row of rows) {
    if (!row.studentId || !consented.has(row.studentId)) continue
    const domain = row.academicTopicId !== undefined ? TIS_DOMAIN.ACADEMIC : TIS_DOMAIN.EXAM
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

function topicAggregateFrom(acc: TopicAccumulator, verifiedBank: number | null): TisTopicAggregate {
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

/** Deterministic, explainable priority score — reasons cite the real numbers. */
function buildPriority(t: TisTopicAggregate): TisPriority | null {
  const reasons: string[] = []
  let score = 0
  if (t.bands.needsRevision > 0) {
    score += t.bands.needsRevision * 3
    reasons.push(`${t.bands.needsRevision} contributing learner${t.bands.needsRevision === 1 ? '' : 's'} currently in the NEEDS_REVISION band`)
  }
  if (t.bands.insufficientEvidence > 0) {
    score += t.bands.insufficientEvidence * 2
    reasons.push(`${t.bands.insufficientEvidence} contributing learner${t.bands.insufficientEvidence === 1 ? '' : 's'} still below the 5-question evidence minimum (INSUFFICIENT_EVIDENCE — unknown, not weak)`)
  }
  if (t.weightedAccuracyPct !== null && t.weightedAccuracyPct < 60) {
    score += 1
    reasons.push(`weighted accuracy ${t.weightedAccuracyPct}% over ${t.distinctEvidence} distinct answers is below the DEVELOPING threshold (60%)`)
  }
  if (reasons.length === 0) return null // no support signal — never invent a reason
  reasons.push(`evidence behind this: ${t.learnersWithEvidence} learner${t.learnersWithEvidence === 1 ? '' : 's'}, ${t.distinctEvidence} distinct answers`)
  return { ...t, score, reasons }
}

async function buildSimulationAggregates(consented: string[]): Promise<TisSimulationScenario[]> {
  if (consented.length === 0) return []
  const runs = await db.simulationRun.findMany({
    where: { studentId: { in: consented }, status: 'COMPLETED', resultJson: { not: null } },
    select: { studentId: true, scenarioId: true, scenarioVersion: true, resultJson: true },
    take: 2000,
  })
  if (runs.length === 0) return []
  interface Group {
    scenarioVersion: number
    runsCompleted: number
    learners: Set<string>
    tierCounts: { MODEL: number; ACCEPTABLE: number; POOR: number; SKIPPED: number }
    decidedCount: number
    skippedCount: number
  }
  const groups = new Map<string, Group>()
  for (const run of runs) {
    const key = `${run.scenarioId}:${run.scenarioVersion}`
    let g = groups.get(key)
    if (!g) {
      g = {
        scenarioVersion: run.scenarioVersion,
        runsCompleted: 0,
        learners: new Set(),
        tierCounts: { MODEL: 0, ACCEPTABLE: 0, POOR: 0, SKIPPED: 0 },
        decidedCount: 0,
        skippedCount: 0,
      }
      groups.set(key, g)
    }
    g.runsCompleted += 1
    if (run.studentId) g.learners.add(run.studentId)
    try {
      const parsed = JSON.parse(run.resultJson as string) as {
        tierCounts?: Record<string, number>
        decidedCount?: number
        skippedCount?: number
      }
      if (parsed.tierCounts) {
        for (const tier of ['MODEL', 'ACCEPTABLE', 'POOR', 'SKIPPED'] as const) {
          g.tierCounts[tier] += typeof parsed.tierCounts[tier] === 'number' ? parsed.tierCounts[tier] : 0
        }
      }
      g.decidedCount += typeof parsed.decidedCount === 'number' ? parsed.decidedCount : 0
      g.skippedCount += typeof parsed.skippedCount === 'number' ? parsed.skippedCount : 0
    } catch {
      // a malformed stored summary contributes nothing — never fabricated
    }
  }
  const scenarios = listScenarioDefinitions()
  const out: TisSimulationScenario[] = []
  for (const [key, g] of groups) {
    const scenarioId = key.slice(0, key.lastIndexOf(':'))
    const def = scenarios.find(s => s.id === scenarioId && s.version === g.scenarioVersion)
    if (!def) continue // a retired/unknown scenario version is honest absence — never reconstructed
    const alignments = await resolveAlignments(def)
    out.push({
      scenarioId,
      scenarioVersion: g.scenarioVersion,
      title: def.title,
      runsCompleted: g.runsCompleted,
      learnersInvolved: g.learners.size,
      tierCounts: g.tierCounts,
      decidedCount: g.decidedCount,
      skippedCount: g.skippedCount,
      alignments,
    })
  }
  return out.sort((a, b) => a.title.localeCompare(b.title))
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

async function buildTrend(classSessionId: string): Promise<TisClassEvidencePayload['trend']> {
  const snaps = await db.classroomEvidenceSnapshot.findMany({
    where: { classSessionId },
    orderBy: { dayKey: 'asc' },
    take: MAX_TREND_POINTS,
  })
  const points = snaps.map(s => {
    const coverage = JSON.parse(s.coverageJson) as TisCoverage
    return {
      dayKey: s.dayKey,
      computedAt: s.computedAt.toISOString(),
      weightedAccuracyPct: coverage.weightedAccuracyPct,
      topicsWithEvidence: coverage.topicsWithEvidence,
      totalDistinctEvidence: coverage.totalDistinctEvidence,
      bands: coverage.bands,
    }
  })
  if (points.length < 2) {
    return {
      trendAvailable: false,
      note: TIS_SEMANTICS_NOTES.trendNote,
      points,
    }
  }
  return {
    trendAvailable: true,
    note: 'Each point is that day\u2019s aggregate snapshot of this class\u2019s contributing evidence. Counts move because learners learn — never a prediction.',
    points,
  }
}

async function planItemsFor(classSessionId: string): Promise<TisPlanItem[]> {
  const items = await db.classroomReteachItem.findMany({
    where: { classSessionId },
    orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
  })
  return items.map(i => ({
    id: i.id,
    domain: i.domain as TisPlanItem['domain'],
    topicRefId: i.topicRefId,
    topicLabel: i.topicLabel,
    position: i.position,
    note: i.note,
    status: i.status as TisPlanItem['status'],
    createdAt: i.createdAt.toISOString(),
    updatedAt: i.updatedAt.toISOString(),
    completedAt: iso(i.completedAt),
  }))
}

async function writeAccessAudit(classSessionId: string, actorId: string, actorRole: string, detail: string): Promise<void> {
  // Meaningful access record. Best-effort: an audit write failure must never
  // break the read (fire-and-forget with error isolation — the CI trigger
  // pattern for post-transaction side effects).
  try {
    await db.teacherIntelAuditEvent.create({
      data: {
        entityType: TIS_AUDIT_ENTITY.CLASS_SESSION,
        entityId: classSessionId,
        actorId,
        actorRole,
        action: TIS_AUDIT_ACTION.ACCESS_CLASS_EVIDENCE,
        detail,
      },
    })
  } catch {
    // disclosed best-effort: audit persistence never blocks a read
  }
}

// ─── Snapshot persistence (idempotent per day — twin precedent) ──────────────

async function upsertDailySnapshot(
  classSessionId: string,
  now: Date,
  coverage: TisCoverage,
  topics: TisTopicAggregate[],
  activity: TisClassEvidencePayload['activity'],
  simulations: TisSimulationScenario[],
): Promise<void> {
  const dayKey = dayKeyInProductTimezone(now)
  const fingerprint = fingerprintState({ coverage, topics, activity, simulations })
  const coverageJson = JSON.stringify(coverage)
  const topicJson = JSON.stringify(topics)
  const activityJson = JSON.stringify(activity)
  const simulationJson = simulations.length > 0 ? JSON.stringify(simulations) : null
  const existing = await db.classroomEvidenceSnapshot.findUnique({
    where: { classSessionId_dayKey: { classSessionId, dayKey } },
    select: { id: true, fingerprint: true },
  })
  if (existing) {
    if (existing.fingerprint === fingerprint) return // identical recomputation writes NOTHING
    await db.classroomEvidenceSnapshot.update({
      where: { id: existing.id },
      data: { coverageJson, topicJson, activityJson, simulationJson, fingerprint },
    })
    return
  }
  await db.classroomEvidenceSnapshot.create({
    data: { classSessionId, dayKey, coverageJson, topicJson, activityJson, simulationJson, fingerprint },
  })
}

// ─── The studio read ─────────────────────────────────────────────────────────

export async function buildClassEvidence(
  classSessionId: string,
  viewerStudentId: string,
  viewerRole: string,
): Promise<ServiceResult<TisClassEvidencePayload>> {
  const cls = await db.classSession.findUnique({
    where: { id: classSessionId },
    select: { id: true, title: true, subject: true, status: true, startsAt: true, audience: true, teacherProfileId: true },
  })
  if (!cls) return { ok: false, status: 404, error: 'Class not found.' }
  // Ownership: the viewer must own the class through their teacher profile.
  const profile = await db.teacherProfile.findUnique({ where: { studentId: viewerStudentId }, select: { id: true } })
  if (!profile || profile.id !== cls.teacherProfileId) {
    // An honest 404 — a stranger's class is indistinguishable from a nonexistent one.
    return { ok: false, status: 404, error: 'Class not found.' }
  }

  const roster = await classRosterStudentIds(classSessionId)
  const consentedSet = await consentedSubset(roster.contributing)
  const consented = [...consentedSet]
  const learnersWithEvidenceSet = new Set<string>()

  // Learner evidence is claim-linked by studentId — unlinked evidence is honest
  // absence (never guessed, never joined by guest identity).
  const [examRows, academicRows, bookingRows, attemptAgg, attemptWindow] = await Promise.all([
    db.topicMastery.findMany({
      where: { studentId: consented.length > 0 ? { in: consented } : { in: ['___none___'] } },
      select: { studentId: true, topicId: true, topicName: true, status: true, accuracy: true, evidenceQuestions: true, correctDistinct: true },
      take: 5000,
    }),
    db.academicTopicMastery.findMany({
      where: { studentId: consented.length > 0 ? { in: consented } : { in: ['___none___'] } },
      select: { studentId: true, academicTopicId: true, topicName: true, status: true, accuracy: true, evidenceQuestions: true, correctDistinct: true },
      take: 5000,
    }),
    db.classBooking.findMany({
      where: { classSessionId },
      select: { status: true, attendanceMarkedAt: true },
    }),
    db.attempt.groupBy({
      by: ['studentId'],
      where: { studentId: consented.length > 0 ? { in: consented } : { in: ['___none___'] }, status: { in: ['SUBMITTED', 'TIMED_OUT'] } },
      _count: { _all: true },
    }),
    db.attempt.groupBy({
      by: ['studentId'],
      where: {
        studentId: consented.length > 0 ? { in: consented } : { in: ['___none___'] },
        status: { in: ['SUBMITTED', 'TIMED_OUT'] },
        submittedAt: { gte: new Date(Date.now() - ACTIVITY_WINDOW_DAYS * 24 * 60 * 60 * 1000) },
      },
      _count: { _all: true },
    }),
  ])

  for (const row of examRows) if (row.studentId && consentedSet.has(row.studentId)) learnersWithEvidenceSet.add(row.studentId)
  for (const row of academicRows) if (row.studentId && consentedSet.has(row.studentId)) learnersWithEvidenceSet.add(row.studentId)

  const byKey = accumulateMasteryRows(
    [
      ...examRows.map(r => ({ ...r })),
      ...academicRows.map(r => ({ ...r, topicId: undefined as unknown as string, topicName: r.topicName })),
    ],
    consentedSet,
  )

  // Sort by real evidence quantity (desc) and bound the view.
  const accumulators = [...byKey.values()].sort((a, b) => b.distinctEvidence - a.distinctEvidence || a.label.localeCompare(b.label))
  const bounded = accumulators.slice(0, MAX_TOPICS_IN_VIEW)
  const examBank = await verifiedBankForExamTopics(bounded.filter(a => a.domain === TIS_DOMAIN.EXAM).map(a => a.refId))
  const topics = bounded.map(a => topicAggregateFrom(a, a.domain === TIS_DOMAIN.EXAM ? (examBank.get(a.refId) ?? 0) : null))

  // Class coverage over the contributing evidence set (never claimed as
  // syllabus coverage — the topic universe comes from the learners' evidence).
  let coverage: TisCoverage | null = null
  const topicDetailAllowed = learnersWithEvidenceSet.size >= MIN_COHORT_LEARNERS
  if (topicDetailAllowed) {
    const totals = accumulators.reduce(
      (acc, a) => {
        acc.distinctEvidence += a.distinctEvidence
        acc.correctDistinct += a.correctDistinct
        for (const k of Object.keys(a.bands) as Array<keyof TisBandCounts>) acc.bands[k] += a.bands[k]
        if (a.bands.insufficientEvidence > 0) acc.insufficientTopics += 1
        if (a.bands.learning + a.bands.developing + a.bands.strong + a.bands.needsRevision > 0) acc.bandedTopics += 1
        return acc
      },
      { distinctEvidence: 0, correctDistinct: 0, bands: emptyBands(), insufficientTopics: 0, bandedTopics: 0 },
    )
    coverage = {
      topicsWithEvidence: accumulators.length,
      topicsWithInsufficientEvidence: totals.insufficientTopics,
      topicsBanded: totals.bandedTopics,
      totalDistinctEvidence: totals.distinctEvidence,
      weightedAccuracyPct: weightedAccuracyPct(totals.correctDistinct, totals.distinctEvidence),
      bands: totals.bands,
    }
  }

  // Priorities — only topics with a support signal, plan-excluded topics removed.
  const planRows = await db.classroomReteachItem.findMany({
    where: { classSessionId, status: { in: [TIS_RETEACH_STATUS.PLANNED, TIS_RETEACH_STATUS.COMPLETED, TIS_RETEACH_STATUS.DISMISSED] } },
    select: { domain: true, topicRefId: true, status: true },
  })
  const dismissed = new Set(planRows.map(p => `${p.domain}:${p.topicRefId}`))
  const priorities = topics
    .map(buildPriority)
    .filter((p): p is TisPriority => p !== null)
    .filter(p => !dismissed.has(`${p.domain}:${p.refId}`))
    .sort((a, b) => b.score - a.score || b.distinctEvidence - a.distinctEvidence || a.label.localeCompare(b.label))
    .slice(0, 8)

  const participation = {
    confirmed: bookingRows.filter(b => b.status === 'CONFIRMED').length,
    attended: bookingRows.filter(b => b.status === 'ATTENDED').length,
    noShow: bookingRows.filter(b => b.status === 'NO_SHOW').length,
    cancelled: bookingRows.filter(b => b.status === 'CANCELLED').length,
    attendanceMarked: bookingRows.filter(b => b.attendanceMarkedAt !== null).length,
  }

  const activity = {
    windowDays: ACTIVITY_WINDOW_DAYS,
    activeLearnersInWindow: attemptWindow.filter(a => a.studentId && consentedSet.has(a.studentId)).length,
    submittedAttemptsInWindow: attemptWindow.reduce((n, a) => n + a._count._all, 0),
    submittedAttemptsTotal: attemptAgg.reduce((n, a) => n + a._count._all, 0),
  }

  const simulations = await buildSimulationAggregates(consented)
  const trend = await buildTrend(classSessionId)
  const plan = { items: await planItemsFor(classSessionId), maxItems: RETEACH_MAX_ITEMS }

  const payload: TisClassEvidencePayload = {
    class: {
      id: cls.id,
      title: cls.title,
      subject: cls.subject,
      status: cls.status,
      startsAt: cls.startsAt.toISOString(),
      audience: cls.audience,
    },
    cohort: {
      rosterCount: new Set(roster.contributing).size,
      consentedLearners: consentedSet.size,
      learnersWithEvidence: learnersWithEvidenceSet.size,
      cohortMinimum: MIN_COHORT_LEARNERS,
      topicDetailAllowed,
    },
    coverage,
    topics: topicDetailAllowed ? topics : [],
    priorities: topicDetailAllowed ? priorities : [],
    participation,
    activity,
    simulations,
    trend,
    plan,
    semantics: { ...TIS_SEMANTICS_NOTES, unprovenNote: SIMULATION_UNPROVEN_NOTE },
    generatedAt: new Date().toISOString(),
  }

  // Structural privacy gate: the payload must validate against the
  // aggregate-only schema before it can leave the service.
  const parsed = tisClassEvidencePayloadSchema.safeParse(payload)
  if (!parsed.success) return { ok: false, status: 500, error: 'Class evidence payload failed the aggregate-only contract.' }

  // Snapshot persistence is read-time and idempotent per day (twin precedent);
  // counts-only days (cohort below minimum) store no trend point — honest absence.
  try {
    if (coverage) await upsertDailySnapshot(classSessionId, new Date(), coverage, topics, activity, simulations)
  } catch {
    // snapshot persistence never blocks the read
  }

  await writeAccessAudit(
    classSessionId,
    viewerStudentId,
    viewerRole,
    `class evidence aggregate viewed (cohort ${consentedSet.size} consented / ${new Set(roster.contributing).size} roster; topicDetail ${topicDetailAllowed})`,
  )

  return { ok: true, data: parsed.data }
}

// ─── Teacher plan workflow (the dismissals are teacher-controlled) ───────────

export async function applyPlanAction(
  classSessionIdOfActor: string | undefined,
  viewerStudentId: string,
  viewerRole: string,
  action: TisPlanAction,
): Promise<ServiceResult<{ items: TisPlanItem[] }>> {
  const resolveClassForItem = async (itemId: string) => {
    const item = await db.classroomReteachItem.findUnique({ where: { id: itemId } })
    if (!item) return null
    const cls = await db.classSession.findUnique({ where: { id: item.classSessionId }, select: { id: true, teacherProfileId: true } })
    if (!cls) return null
    const profile = await db.teacherProfile.findUnique({ where: { studentId: viewerStudentId }, select: { id: true } })
    if (!profile || profile.id !== cls.teacherProfileId) return null
    return { item, classSessionId: cls.id }
  }

  const auditTx = (
    tx: Prisma.TransactionClient,
    entityType: string,
    entityId: string,
    actionName: string,
    detail: string,
  ) =>
    tx.teacherIntelAuditEvent.create({
      data: { entityType, entityId, actorId: viewerStudentId, actorRole: viewerRole, action: actionName, detail },
    })

  if (action.action === 'ADD') {
    const cls = await db.classSession.findUnique({ where: { id: action.classSessionId }, select: { id: true, teacherProfileId: true } })
    if (!cls) return { ok: false, status: 404, error: 'Class not found.' }
    const profile = await db.teacherProfile.findUnique({ where: { studentId: viewerStudentId }, select: { id: true } })
    if (!profile || profile.id !== cls.teacherProfileId) return { ok: false, status: 404, error: 'Class not found.' }

    // Topics enter the plan ONLY from the evidence-backed priority list.
    const evidence = await buildClassEvidence(cls.id, viewerStudentId, viewerRole)
    if (!evidence.ok) return evidence
    const candidate = evidence.data.priorities.find(p => p.domain === action.domain && p.refId === action.topicRefId)
    if (!candidate) {
      return {
        ok: false,
        status: 409,
        error: 'Only topics from the current evidence-backed priority list can enter the plan — never a free-typed topic.',
      }
    }
    const count = await db.classroomReteachItem.count({ where: { classSessionId: cls.id, status: TIS_RETEACH_STATUS.PLANNED } })
    const existing = await db.classroomReteachItem.findUnique({
      where: { classSessionId_domain_topicRefId: { classSessionId: cls.id, domain: action.domain, topicRefId: action.topicRefId } },
    })
    let planFull = false
    await db.$transaction(async tx => {
      if (existing) {
        // Re-plan a completed/dismissed topic — the row history stays intact.
        await tx.classroomReteachItem.update({
          where: { id: existing.id },
          data: {
            status: TIS_RETEACH_STATUS.PLANNED,
            topicLabel: candidate.label,
            note: action.note === undefined ? existing.note : action.note?.slice(0, RETEACH_NOTE_MAX) ?? null,
            completedAt: null,
          },
        })
        await auditTx(tx, TIS_AUDIT_ENTITY.RETEACH_ITEM, existing.id, TIS_AUDIT_ACTION.PLAN_ITEM_UPDATED, `re-planned ${candidate.label}`)
      } else {
        if (count >= RETEACH_MAX_ITEMS) {
          planFull = true
          return
        }
        const created = await tx.classroomReteachItem.create({
          data: {
            classSessionId: cls.id,
            teacherStudentId: viewerStudentId,
            domain: action.domain,
            topicRefId: action.topicRefId,
            topicLabel: candidate.label,
            position: count + 1,
            note: action.note?.slice(0, RETEACH_NOTE_MAX) ?? null,
            status: TIS_RETEACH_STATUS.PLANNED,
          },
        })
        await auditTx(tx, TIS_AUDIT_ENTITY.RETEACH_ITEM, created.id, TIS_AUDIT_ACTION.PLAN_ITEM_ADDED, `added ${candidate.label} from the priority list`)
      }
    })
    if (planFull) return { ok: false, status: 409, error: `The plan for this class is full (${RETEACH_MAX_ITEMS} items). Complete or dismiss one first.` }
    // Read AFTER commit — the interactive transaction is connection-scoped.
    return { ok: true, data: { items: await planItemsFor(cls.id) } }
  }

  if (action.action === 'REORDER') {
    const cls = await db.classSession.findUnique({ where: { id: action.classSessionId }, select: { id: true, teacherProfileId: true } })
    if (!cls) return { ok: false, status: 404, error: 'Class not found.' }
    const profile = await db.teacherProfile.findUnique({ where: { studentId: viewerStudentId }, select: { id: true } })
    if (!profile || profile.id !== cls.teacherProfileId) return { ok: false, status: 404, error: 'Class not found.' }
    const owned = await db.classroomReteachItem.findMany({ where: { classSessionId: cls.id }, select: { id: true } })
    const ownedIds = new Set(owned.map(o => o.id))
    if (!action.items.every(i => ownedIds.has(i.id))) {
      return { ok: false, status: 400, error: 'Every reordered item must belong to this class plan.' }
    }
    await db.$transaction(async tx => {
      for (const i of action.items) {
        await tx.classroomReteachItem.update({ where: { id: i.id }, data: { position: i.position } })
      }
      await auditTx(tx, TIS_AUDIT_ENTITY.CLASS_SESSION, cls.id, TIS_AUDIT_ACTION.PLAN_REORDERED, `plan reordered (${action.items.length} items)`)
    })
    return { ok: true, data: { items: await planItemsFor(cls.id) } }
  }

  // UPDATE / STATUS operate on an existing item id.
  const resolved = await resolveClassForItem(action.itemId)
  if (!resolved) return { ok: false, status: 404, error: 'Plan item not found.' }
  let mutated = false
  await db.$transaction(async tx => {
    if (action.action === 'UPDATE') {
      await tx.classroomReteachItem.update({
        where: { id: action.itemId },
        data: { note: action.note === null ? null : action.note.slice(0, RETEACH_NOTE_MAX) },
      })
      await auditTx(tx, TIS_AUDIT_ENTITY.RETEACH_ITEM, action.itemId, TIS_AUDIT_ACTION.PLAN_ITEM_UPDATED, 'note updated')
    } else {
      if (action.status === TIS_RETEACH_STATUS.COMPLETED) {
        await tx.classroomReteachItem.update({
          where: { id: action.itemId },
          data: { status: TIS_RETEACH_STATUS.COMPLETED, completedAt: new Date() },
        })
        await auditTx(tx, TIS_AUDIT_ENTITY.RETEACH_ITEM, action.itemId, TIS_AUDIT_ACTION.PLAN_ITEM_COMPLETED, 'marked completed')
      } else if (action.status === TIS_RETEACH_STATUS.DISMISSED) {
        await tx.classroomReteachItem.update({
          where: { id: action.itemId },
          data: { status: TIS_RETEACH_STATUS.DISMISSED, completedAt: null },
        })
        await auditTx(tx, TIS_AUDIT_ENTITY.RETEACH_ITEM, action.itemId, TIS_AUDIT_ACTION.PLAN_ITEM_DISMISSED, 'dismissed — stays out of the priority list until re-planned')
      } else {
        await tx.classroomReteachItem.update({
          where: { id: action.itemId },
          data: { status: TIS_RETEACH_STATUS.PLANNED, completedAt: null },
        })
        await auditTx(tx, TIS_AUDIT_ENTITY.RETEACH_ITEM, action.itemId, TIS_AUDIT_ACTION.PLAN_ITEM_UPDATED, 're-planned')
      }
    }
    mutated = true
  })
  if (!mutated) return { ok: false, status: 404, error: 'Plan item not found.' }
  return { ok: true, data: { items: await planItemsFor(resolved.classSessionId) } }
}
