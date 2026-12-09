// ─── Education Research Intelligence 1 — service ─────────────────────────────
// Governed, aggregate-first research over a SEPARATE purpose-specific consent.
//
// Hard contracts (each pinned by tests):
//  • Consent is RESEARCH_LEARNING_EVIDENCE_SHARE only — the classroom
//    (TIS), institution (II), teacher-evaluation (CI) and passport purposes
//    are never consulted, never bundled, never preselected. Guests cannot
//    consent and never contribute (ConsentRecord is account-bound by design).
//  • Evidence joins are claim-linked studentId only (the TIS/II precedent —
//    guestId is a bearer id and never a research join key).
//  • The computation is READ-ONLY over the existing mastery tables and
//    persists nothing: no research snapshot exists, so consent withdrawal and
//    account deletion affect the next computation and there is no historical
//    aggregate to retain.
//  • The question catalogue is CLOSED: a fixed set of reviewed questions with
//    fixed windows and fixed area definitions — no caller-supplied parameters
//    exist, so repeated-query differencing has no surface.
//  • Outputs are aggregate-only and schema-gated: the payload must validate
//    against the aggregate-only zod contract before it can leave the service.
//  • Suppression is fail-closed: whole-question suppression below the research
//    floor, per-area primary suppression, complementary suppression on
//    roll-ups (the II-1 subtraction-resistance pattern), and counts-only
//    disclosure of suppressed cells.
//  • Every consent change and every insight access writes an append-only
//    ResearchAuditEvent; audit detail never contains learner identity.

import { db } from '@/lib/db'
import {
  RESEARCH_ACTIVITY_WINDOW_WEEKS,
  RESEARCH_ALGORITHM_VERSION,
  RESEARCH_AUDIT_ACTION,
  RESEARCH_AUDIT_ENTITY,
  RESEARCH_CONSENT_PURPOSE,
  RESEARCH_DATA_SOURCES,
  RESEARCH_MAX_AREAS_IN_VIEW,
  RESEARCH_MAX_MASTERY_ROWS,
  RESEARCH_MIN_COHORT_LEARNERS,
  RESEARCH_MIN_EVIDENCE_QUESTIONS,
  RESEARCH_QUESTIONS,
  RESEARCH_QUESTION_IDS,
  RESEARCH_SCHEMA_VERSION,
  RESEARCH_SEMANTICS_NOTES,
  type ResearchQuestionDef,
  type ResearchQuestionId,
} from './constants'
import {
  researchInsightsPayloadSchema,
  researchQuestionsPayloadSchema,
  RESEARCH_DOMAIN,
  type ResearchAreaRow,
  type ResearchConsentState,
  type ResearchDomain,
  type ResearchDomainDistribution,
  type ResearchInsightsPayload,
  type ResearchQuestionsPayload,
  type ResearchWeekPoint,
} from './dto'

// ─── Consent (mirrors the TIS/II ConsentRecord pattern exactly) ──────────────

function iso(value: Date | null): string | null {
  return value ? value.toISOString() : null
}

export async function getResearchConsentState(studentId: string): Promise<ResearchConsentState> {
  const record = await db.consentRecord.findFirst({
    where: { studentId, purpose: RESEARCH_CONSENT_PURPOSE },
    orderBy: { grantedAt: 'desc' },
  })
  if (!record) return { purpose: RESEARCH_CONSENT_PURPOSE, granted: false, grantedAt: null, withdrawnAt: null }
  return {
    purpose: RESEARCH_CONSENT_PURPOSE,
    granted: record.granted && record.withdrawnAt === null,
    grantedAt: iso(record.grantedAt),
    withdrawnAt: iso(record.withdrawnAt),
  }
}

/** Grant research-purpose consent for the learner's own account. Idempotent, audited. */
export async function grantResearchConsent(studentId: string, actorRole: string): Promise<ResearchConsentState> {
  const existing = await db.consentRecord.findFirst({
    where: { studentId, purpose: RESEARCH_CONSENT_PURPOSE, granted: true, withdrawnAt: null },
    orderBy: { grantedAt: 'desc' },
  })
  if (!existing) {
    await db.$transaction(async tx => {
      await tx.consentRecord.create({ data: { studentId, purpose: RESEARCH_CONSENT_PURPOSE, granted: true } })
      await tx.researchAuditEvent.create({
        data: {
          entityType: RESEARCH_AUDIT_ENTITY.CONSENT,
          entityId: studentId,
          actorId: studentId,
          actorRole,
          action: RESEARCH_AUDIT_ACTION.CONSENT_GRANTED,
          detail: `purpose ${RESEARCH_CONSENT_PURPOSE} granted by the learner`,
        },
      })
    })
  }
  return getResearchConsentState(studentId)
}

/** Withdraw research-purpose consent. Excludes the learner from the next eligible computation. */
export async function withdrawResearchConsent(studentId: string, actorRole: string): Promise<ResearchConsentState> {
  const existing = await db.consentRecord.findFirst({
    where: { studentId, purpose: RESEARCH_CONSENT_PURPOSE, granted: true, withdrawnAt: null },
    orderBy: { grantedAt: 'desc' },
  })
  if (existing) {
    await db.$transaction(async tx => {
      await tx.consentRecord.update({ where: { id: existing.id }, data: { withdrawnAt: new Date() } })
      await tx.researchAuditEvent.create({
        data: {
          entityType: RESEARCH_AUDIT_ENTITY.CONSENT,
          entityId: studentId,
          actorId: studentId,
          actorRole,
          action: RESEARCH_AUDIT_ACTION.CONSENT_WITHDRAWN,
          detail: `purpose ${RESEARCH_CONSENT_PURPOSE} withdrawn by the learner — future research contribution stops at the next computation`,
        },
      })
    })
  }
  return getResearchConsentState(studentId)
}

// ─── Fixed question catalogue ─────────────────────────────────────────────────

export function researchQuestionById(id: ResearchQuestionId): ResearchQuestionDef | null {
  return RESEARCH_QUESTIONS.find(q => q.id === id) ?? null
}

export function buildResearchQuestionsPayload(): ResearchQuestionsPayload {
  return {
    questions: RESEARCH_QUESTIONS.map(q => ({ ...q, limitations: [...q.limitations] })),
    cohortMinimum: RESEARCH_MIN_COHORT_LEARNERS,
    schemaVersion: RESEARCH_SCHEMA_VERSION,
    algorithmVersion: RESEARCH_ALGORITHM_VERSION,
    semantics: { ...RESEARCH_SEMANTICS_NOTES },
  }
}

// ─── Aggregation inputs ───────────────────────────────────────────────────────

interface MasteryRowLite {
  studentId: string
  refId: string
  status: string
  evidenceQuestions: number
  correctDistinct: number
  lastActivityAt: Date | null
}

interface AreaAccumulator {
  domain: ResearchDomain
  areaRef: string
  label: string
  groupName: string
  learners: Set<string>
  rows: number
  learning: number
  developing: number
  strong: number
  needsRevision: number
  insufficientEvidence: number
  distinctEvidence: number
  correctDistinct: number
}

function newAccumulator(domain: ResearchDomain, areaRef: string, label: string, groupName: string): AreaAccumulator {
  return {
    domain,
    areaRef,
    label,
    groupName,
    learners: new Set(),
    rows: 0,
    learning: 0,
    developing: 0,
    strong: 0,
    needsRevision: 0,
    insufficientEvidence: 0,
    distinctEvidence: 0,
    correctDistinct: 0,
  }
}

function accumulateRow(acc: AreaAccumulator, row: MasteryRowLite): void {
  acc.learners.add(row.studentId)
  acc.rows += 1
  switch (row.status) {
    case 'LEARNING':
      acc.learning += 1
      break
    case 'DEVELOPING':
      acc.developing += 1
      break
    case 'STRONG':
      acc.strong += 1
      break
    case 'NEEDS_REVISION':
      acc.needsRevision += 1
      break
    case 'INSUFFICIENT_EVIDENCE':
      acc.insufficientEvidence += 1
      break
    default:
      // Any unexpected status is counted in the insufficient bucket — it can
      // never inflate a mastery band (the graph whitelist precedent).
      acc.insufficientEvidence += 1
  }
  acc.distinctEvidence += row.evidenceQuestions
  acc.correctDistinct += row.correctDistinct
}

function stateCountsOf(acc: AreaAccumulator) {
  return {
    learning: acc.learning,
    developing: acc.developing,
    strong: acc.strong,
    needsRevision: acc.needsRevision,
    insufficientEvidence: acc.insufficientEvidence,
  }
}

function weightedAccuracyPctOf(acc: AreaAccumulator): number | null {
  if (acc.distinctEvidence <= 0) return null
  return Math.round((acc.correctDistinct / acc.distinctEvidence) * 100)
}

/** Exam-domain mapping: topicId → exam category (areaRef = categorySlug). */
async function examAreaMap(topicIds: string[]): Promise<Map<string, { areaRef: string; label: string; groupName: string }>> {
  const areaByTopic = new Map<string, { areaRef: string; label: string; groupName: string }>()
  if (topicIds.length === 0) return areaByTopic
  const topics = await db.topic.findMany({
    where: { id: { in: topicIds } },
    select: { id: true, unitId: true },
    take: RESEARCH_MAX_MASTERY_ROWS,
  })
  const unitIds = [...new Set(topics.map(t => t.unitId))]
  const units = await db.unit.findMany({
    where: { id: { in: unitIds } },
    select: { id: true, subjectId: true },
    take: RESEARCH_MAX_MASTERY_ROWS,
  })
  const subjectIds = [...new Set(units.map(u => u.subjectId))]
  const subjects = await db.subject.findMany({
    where: { id: { in: subjectIds } },
    select: { id: true, stageId: true },
    take: RESEARCH_MAX_MASTERY_ROWS,
  })
  const stageIds = [...new Set(subjects.map(s => s.stageId))]
  const stages = await db.stage.findMany({
    where: { id: { in: stageIds } },
    select: { id: true, examId: true },
    take: RESEARCH_MAX_MASTERY_ROWS,
  })
  const examIds = [...new Set(stages.map(s => s.examId))]
  const exams = await db.exam.findMany({
    where: { id: { in: examIds } },
    select: { id: true, categorySlug: true, category: { select: { name: true } } },
    take: RESEARCH_MAX_MASTERY_ROWS,
  })
  const examByStage = new Map(stages.map(s => [s.id, s.examId]))
  const subjectByUnit = new Map(units.map(u => [u.id, u.subjectId]))
  const stageBySubject = new Map(subjects.map(s => [s.id, s.stageId]))
  const examById = new Map(exams.map(e => [e.id, e]))
  for (const topic of topics) {
    const subjectId = subjectByUnit.get(topic.unitId)
    const stageId = subjectId ? stageBySubject.get(subjectId) : undefined
    const examId = stageId ? examByStage.get(stageId) : undefined
    const exam = examId ? examById.get(examId) : undefined
    if (!exam) continue // chain broken (catalogue edit) — honest unresolved bucket
    areaByTopic.set(topic.id, {
      areaRef: exam.categorySlug,
      label: exam.category?.name ?? exam.categorySlug,
      groupName: 'Exam category',
    })
  }
  return areaByTopic
}

/** Academic-domain mapping: academicTopicId → academic course (areaRef = course slug). */
async function academicAreaMap(topicIds: string[]): Promise<Map<string, { areaRef: string; label: string; groupName: string }>> {
  const areaByTopic = new Map<string, { areaRef: string; label: string; groupName: string }>()
  if (topicIds.length === 0) return areaByTopic
  const topics = await db.academicTopic.findMany({
    where: { id: { in: topicIds } },
    select: { id: true, unitId: true },
    take: RESEARCH_MAX_MASTERY_ROWS,
  })
  const unitIds = [...new Set(topics.map(t => t.unitId))]
  const units = await db.academicUnit.findMany({
    where: { id: { in: unitIds } },
    select: { id: true, paperId: true },
    take: RESEARCH_MAX_MASTERY_ROWS,
  })
  const paperIds = [...new Set(units.map(u => u.paperId))]
  const papers = await db.academicPaper.findMany({
    where: { id: { in: paperIds } },
    select: { id: true, semesterId: true },
    take: RESEARCH_MAX_MASTERY_ROWS,
  })
  const semesterIds = [...new Set(papers.map(p => p.semesterId))]
  const semesters = await db.academicSemester.findMany({
    where: { id: { in: semesterIds } },
    select: { id: true, courseId: true },
    take: RESEARCH_MAX_MASTERY_ROWS,
  })
  const courseIds = [...new Set(semesters.map(s => s.courseId))]
  const courses = await db.academicCourse.findMany({
    where: { id: { in: courseIds } },
    select: { id: true, slug: true, title: true },
    take: RESEARCH_MAX_MASTERY_ROWS,
  })
  const courseBySemester = new Map(semesters.map(s => [s.id, s.courseId]))
  const paperByUnit = new Map(units.map(u => [u.id, u.paperId]))
  const semesterByPaper = new Map(papers.map(p => [p.id, p.semesterId]))
  const courseById = new Map(courses.map(c => [c.id, c]))
  for (const topic of topics) {
    const paperId = paperByUnit.get(topic.unitId)
    const semesterId = paperId ? semesterByPaper.get(paperId) : undefined
    const courseId = semesterId ? courseBySemester.get(semesterId) : undefined
    const course = courseId ? courseById.get(courseId) : undefined
    if (!course) continue // chain broken (catalogue edit) — honest unresolved bucket
    areaByTopic.set(topic.id, { areaRef: course.slug, label: course.title, groupName: 'Academic course' })
  }
  return areaByTopic
}

// ─── Week window (RQ3) — Monday-aligned weeks in the product timezone ────────

const PRODUCT_TIMEZONE_OFFSET_MINUTES = 330 // Asia/Kolkata (no DST; pinned against PRODUCT_TIMEZONE semantics by test)

function shiftToProductTime(date: Date): Date {
  return new Date(date.getTime() + PRODUCT_TIMEZONE_OFFSET_MINUTES * 60_000)
}

function startOfKolkataDay(shifted: Date): Date {
  return new Date(Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()))
}

/** Monday of the (product-time) week containing `date`, expressed back in UTC instants. */
function mondayOfWeekKolkata(date: Date): Date {
  const shifted = shiftToProductTime(date)
  const dayStart = startOfKolkataDay(shifted)
  const weekday = dayStart.getUTCDay() // 0 = Sunday … 6 = Saturday
  const daysSinceMonday = (weekday + 6) % 7
  const mondayLocal = new Date(dayStart.getTime() - daysSinceMonday * 86_400_000)
  return new Date(mondayLocal.getTime() - PRODUCT_TIMEZONE_OFFSET_MINUTES * 60_000)
}

function weekKeyOf(mondayUtc: Date): string {
  // Deterministic Monday-aligned week label over the product-timezone date:
  // the week containing Jan 1 is W01, onward. An internal stable label —
  // NOT claimed as an ISO-8601 week number (year-boundary semantics differ).
  const shifted = shiftToProductTime(mondayUtc)
  const dayStart = startOfKolkataDay(shifted)
  const dayOfYear = Math.floor((dayStart.getTime() - Date.UTC(dayStart.getUTCFullYear(), 0, 1)) / 86_400_000)
  const weekNumber = Math.floor(dayOfYear / 7) + 1
  return `${dayStart.getUTCFullYear()}-W${String(weekNumber).padStart(2, '0')}`
}

function isoDateOf(instant: Date): string {
  const shifted = shiftToProductTime(instant)
  const y = shifted.getUTCFullYear()
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0')
  const d = String(shifted.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

// ─── Computation ──────────────────────────────────────────────────────────────

export type ResearchInsightsResult =
  | { ok: true; payload: ResearchInsightsPayload }
  | { ok: false; status: 500; error: string }

export async function buildResearchInsights(questionId: ResearchQuestionId, now = new Date()): Promise<ResearchInsightsResult> {
  const question = researchQuestionById(questionId)
  if (!question) return { ok: false, status: 500, error: 'Unknown research question.' }

  // Population: consent re-read LIVE at every computation (the TIS/II contract).
  const consented = await db.consentRecord.findMany({
    where: { purpose: RESEARCH_CONSENT_PURPOSE, granted: true, withdrawnAt: null },
    select: { studentId: true },
  })
  const consentedIds = [...new Set(consented.map(c => c.studentId))]

  const examRows: MasteryRowLite[] = []
  const academicRows: MasteryRowLite[] = []
  if (consentedIds.length > 0) {
    const [examRaw, academicRaw] = await Promise.all([
      db.topicMastery.findMany({
        where: { studentId: { in: consentedIds } },
        select: { studentId: true, topicId: true, status: true, evidenceQuestions: true, correctDistinct: true, lastActivityAt: true },
        take: RESEARCH_MAX_MASTERY_ROWS,
        orderBy: { computedAt: 'asc' },
      }),
      db.academicTopicMastery.findMany({
        where: { studentId: { in: consentedIds } },
        select: { studentId: true, academicTopicId: true, status: true, evidenceQuestions: true, correctDistinct: true, lastActivityAt: true },
        take: RESEARCH_MAX_MASTERY_ROWS,
        orderBy: { computedAt: 'asc' },
      }),
    ])
    for (const r of examRaw) {
      // studentId is non-null here by the where-filter (studentId in consentedIds);
      // the type only stays nullable because the column is optional.
      examRows.push({ studentId: r.studentId as string, refId: r.topicId, status: r.status, evidenceQuestions: r.evidenceQuestions, correctDistinct: r.correctDistinct, lastActivityAt: r.lastActivityAt })
    }
    for (const r of academicRaw) {
      academicRows.push({ studentId: r.studentId as string, refId: r.academicTopicId, status: r.status, evidenceQuestions: r.evidenceQuestions, correctDistinct: r.correctDistinct, lastActivityAt: r.lastActivityAt })
    }
  }

  const learnersWithEvidence = new Set<string>()
  for (const r of examRows) learnersWithEvidence.add(r.studentId)
  for (const r of academicRows) learnersWithEvidence.add(r.studentId)

  const population = {
    consentQualifiedLearners: consentedIds.length,
    learnersWithEvidence: learnersWithEvidence.size,
    cohortMinimum: RESEARCH_MIN_COHORT_LEARNERS,
    published: learnersWithEvidence.size >= RESEARCH_MIN_COHORT_LEARNERS,
  }

  const suppression = {
    suppressedAreaRows: 0,
    suppressedWeekPoints: 0,
    suppressedDomainRows: 0,
    unresolvedEvidenceRows: 0,
    areaRowsOmitted: 0,
  }

  if (!population.published) {
    // Whole-question suppression: disclose the honest suppressed state and the
    // population facts only — no per-area existence counts, no values.
    const payload: ResearchInsightsPayload = {
      question: questionToPayloadShape(question),
      population,
      areaRows: [],
      domainDistributions: [],
      weekPoints: [],
      coverageNow: [],
      suppression,
      provenance: provenanceShape(),
      semantics: { ...RESEARCH_SEMANTICS_NOTES },
      window: questionId === RESEARCH_QUESTION_IDS.COVERAGE_CHANGE_12W ? windowShape(now) : null,
      computedAt: now.toISOString(),
    }
    const parsed = researchInsightsPayloadSchema.safeParse(payload)
    if (!parsed.success) return { ok: false, status: 500, error: 'Research payload failed the aggregate-only contract.' }
    return { ok: true, payload: parsed.data }
  }

  // Curriculum resolution happens for EVERY question, so aggregates are
  // consistent: rows whose curriculum reference no longer resolves are counted
  // in the unresolved bucket and NEVER enter any aggregate (honest absence —
  // the dangling-evidence precedent of the graph service).
  let examMap: Map<string, { areaRef: string; label: string; groupName: string }> = new Map()
  let academicMap: Map<string, { areaRef: string; label: string; groupName: string }> = new Map()
  if (examRows.length > 0 || academicRows.length > 0) {
    const [examTopicIds, academicTopicIds] = [
      [...new Set(examRows.map(r => r.refId))],
      [...new Set(academicRows.map(r => r.refId))],
    ]
    ;[examMap, academicMap] = await Promise.all([examAreaMap(examTopicIds), academicAreaMap(academicTopicIds)])
    for (const row of examRows) if (!examMap.has(row.refId)) suppression.unresolvedEvidenceRows += 1
    for (const row of academicRows) if (!academicMap.has(row.refId)) suppression.unresolvedEvidenceRows += 1
  }
  const resolvedExamRows = examRows.filter(r => examMap.has(r.refId))
  const resolvedAcademicRows = academicRows.filter(r => academicMap.has(r.refId))

  const areaRows: ResearchAreaRow[] = []
  const domainDistributions: ResearchDomainDistribution[] = []
  let weekPoints: ResearchWeekPoint[] = []
  let coverageNow: ResearchDomainDistribution[] = []
  let window: ResearchInsightsPayload['window'] = null

  if (questionId === RESEARCH_QUESTION_IDS.EVIDENCE_SUFFICIENCY_BY_AREA) {
    const accs = new Map<string, AreaAccumulator>()
    for (const row of resolvedExamRows) {
      const area = examMap.get(row.refId)!
      const key = `${RESEARCH_DOMAIN.EXAM}:${area.areaRef}`
      const acc = accs.get(key) ?? newAccumulator(RESEARCH_DOMAIN.EXAM, area.areaRef, area.label, area.groupName)
      accumulateRow(acc, row)
      accs.set(key, acc)
    }
    for (const row of resolvedAcademicRows) {
      const area = academicMap.get(row.refId)!
      const key = `${RESEARCH_DOMAIN.ACADEMIC}:${area.areaRef}`
      const acc = accs.get(key) ?? newAccumulator(RESEARCH_DOMAIN.ACADEMIC, area.areaRef, area.label, area.groupName)
      accumulateRow(acc, row)
      accs.set(key, acc)
    }

    const all = [...accs.values()]
    const qualifying = all.filter(a => a.learners.size >= RESEARCH_MIN_COHORT_LEARNERS)
    suppression.suppressedAreaRows = all.length - qualifying.length
    const sorted = qualifying.sort(
      (a, b) => b.learners.size - a.learners.size || a.domain.localeCompare(b.domain) || a.areaRef.localeCompare(b.areaRef),
    )
    suppression.areaRowsOmitted = Math.max(0, sorted.length - RESEARCH_MAX_AREAS_IN_VIEW)
    for (const acc of sorted.slice(0, RESEARCH_MAX_AREAS_IN_VIEW)) {
      areaRows.push({
        domain: acc.domain,
        areaRef: acc.areaRef,
        label: acc.label,
        groupName: acc.groupName,
        learnersWithEvidence: acc.learners.size,
        rows: acc.rows,
        stateCounts: stateCountsOf(acc),
      })
    }
  } else if (questionId === RESEARCH_QUESTION_IDS.MASTERY_STATE_DISTRIBUTION) {
    domainDistributions.push(...domainDistributionsFrom(resolvedExamRows, resolvedAcademicRows, suppression))
    coverageNow = domainDistributions.map(d => ({ ...d }))
  } else if (questionId === RESEARCH_QUESTION_IDS.COVERAGE_CHANGE_12W) {
    weekPoints = weekPointsFrom(resolvedExamRows, resolvedAcademicRows, now, suppression)
    coverageNow = domainDistributionsFrom(resolvedExamRows, resolvedAcademicRows, suppression)
    window = windowShape(now)
  }

  const payload: ResearchInsightsPayload = {
    question: questionToPayloadShape(question),
    population,
    areaRows,
    domainDistributions,
    weekPoints,
    coverageNow,
    suppression,
    provenance: provenanceShape(),
    semantics: { ...RESEARCH_SEMANTICS_NOTES },
    window,
    computedAt: now.toISOString(),
  }
  const parsed = researchInsightsPayloadSchema.safeParse(payload)
  if (!parsed.success) return { ok: false, status: 500, error: 'Research payload failed the aggregate-only contract.' }
  return { ok: true, payload: parsed.data }
}

function questionToPayloadShape(question: ResearchQuestionDef): ResearchInsightsPayload['question'] {
  return {
    id: question.id,
    title: question.title,
    question: question.question,
    populationDefinition: question.populationDefinition,
    observationWindow: question.observationWindow,
    missingEvidenceTreatment: question.missingEvidenceTreatment,
    limitations: [...question.limitations],
  }
}

function provenanceShape(): ResearchInsightsPayload['provenance'] {
  return {
    dataSources: [...RESEARCH_DATA_SOURCES],
    masterySemantics: {
      minEvidenceQuestions: RESEARCH_MIN_EVIDENCE_QUESTIONS,
      strongThreshold: 80,
      developingThreshold: 60,
    },
    schemaVersion: RESEARCH_SCHEMA_VERSION,
    algorithmVersion: RESEARCH_ALGORITHM_VERSION,
  }
}

function windowShape(now: Date): NonNullable<ResearchInsightsPayload['window']> {
  const endMonday = mondayOfWeekKolkata(now)
  const startMonday = new Date(endMonday.getTime() - RESEARCH_ACTIVITY_WINDOW_WEEKS * 7 * 86_400_000)
  return {
    kind: 'FIXED_12W',
    weeks: RESEARCH_ACTIVITY_WINDOW_WEEKS,
    start: isoDateOf(startMonday),
    end: isoDateOf(endMonday),
  }
}

function domainDistributionsFrom(
  examRows: MasteryRowLite[],
  academicRows: MasteryRowLite[],
  suppression: ResearchInsightsPayload['suppression'],
): ResearchDomainDistribution[] {
  const out: ResearchDomainDistribution[] = []
  for (const [domain, rows] of [
    [RESEARCH_DOMAIN.EXAM, examRows],
    [RESEARCH_DOMAIN.ACADEMIC, academicRows],
  ] as const) {
    const acc = newAccumulator(domain, domain, domain === RESEARCH_DOMAIN.EXAM ? 'Exam domain' : 'Academic domain', 'Domain')
    for (const row of rows) accumulateRow(acc, row)
    const published = acc.learners.size >= RESEARCH_MIN_COHORT_LEARNERS
    if (!published) {
      if (acc.learners.size > 0) suppression.suppressedDomainRows += 1
      // No rows in a domain at all is honest absence, not suppression.
      out.push({
        domain,
        published: false,
        learnersWithEvidence: 0,
        rows: 0,
        stateCounts: { learning: 0, developing: 0, strong: 0, needsRevision: 0, insufficientEvidence: 0 },
        weightedAccuracyPct: null,
      })
      continue
    }
    out.push({
      domain,
      published: true,
      learnersWithEvidence: acc.learners.size,
      rows: acc.rows,
      stateCounts: stateCountsOf(acc),
      weightedAccuracyPct: weightedAccuracyPctOf(acc),
    })
  }
  return out
}

function weekPointsFrom(
  examRows: MasteryRowLite[],
  academicRows: MasteryRowLite[],
  now: Date,
  suppression: ResearchInsightsPayload['suppression'],
): ResearchWeekPoint[] {
  const endMonday = mondayOfWeekKolkata(now)
  const allRows = [...examRows, ...academicRows]
  const points: ResearchWeekPoint[] = []
  for (let i = RESEARCH_ACTIVITY_WINDOW_WEEKS - 1; i >= 0; i--) {
    const weekStart = new Date(endMonday.getTime() - (i + 1) * 7 * 86_400_000)
    const weekEnd = new Date(weekStart.getTime() + 7 * 86_400_000)
    const learners = new Set<string>()
    let activityRows = 0
    for (const row of allRows) {
      const t = row.lastActivityAt
      if (!t || t < weekStart || t >= weekEnd) continue
      learners.add(row.studentId)
      activityRows += 1
    }
    const published = learners.size >= RESEARCH_MIN_COHORT_LEARNERS
    if (!published && activityRows > 0) suppression.suppressedWeekPoints += 1
    points.push({
      weekKey: weekKeyOf(weekStart),
      weekStart: isoDateOf(weekStart),
      weekEnd: isoDateOf(weekEnd),
      published,
      learnersWithActivity: published ? learners.size : 0,
      activityRows: published ? activityRows : 0,
    })
  }
  return points
}

// Window-math internals exposed for deterministic unit tests only.
export const _researchWindowInternals = { mondayOfWeekKolkata, weekKeyOf, isoDateOf, PRODUCT_TIMEZONE_OFFSET_MINUTES }
