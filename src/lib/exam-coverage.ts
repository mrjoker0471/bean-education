// EXAM-CONTENT-1 — Verified Exam Coverage Intelligence
// ─────────────────────────────────────────────────────────────────────────────
// Server-side, aggregate-only coverage service backing the curator Coverage
// workspace (GET /api/pyq/coverage). It answers one honest question: what does
// the question bank ACTUALLY contain, per exam / stage / subject / unit / topic,
// separated by question source and verification state, and which topics can
// really start practice today?
//
// Contract fidelity (pinned by tests/unit/exam-coverage.test.ts and the
// existing safeguard suite — this module never reinterprets the schema):
//   • A question is PRACTICE-ELIGIBLE exactly when verificationStatus is
//     'VERIFIED' — the same gate /api/tests/start applies through
//     SELECTABLE_QUESTION = { verificationStatus: 'VERIFIED' }.
//   • A topic can start practice exactly when it holds at least
//     PRACTICE_MIN_QUESTIONS eligible questions — the same minimum
//     /api/tests/start enforces with its 409 response (and /api/topics/[id]
//     mirrors through hasTest).
//   • Source values come from the schema contract: ORIGINAL (authored bank
//     questions), PYQ_VERIFIED (curator-approved historical PYQs),
//     PYQ_UNVERIFIED (imported, awaiting curator review). Only the existing
//     review workflow may change them.
//
// Discipline:
//   • Aggregate-only — question TEXT, options, answer keys, explanations,
//     review notes and private user data NEVER enter any DTO.
//   • Bounded queries — every DB call is a count, a page (take/skip) or a
//     groupBy; nothing loads the question bank into memory. The single
//     topic-ancestry query selects id/name/order + parent ids only
//     (catalog metadata, not question content), matching how the
//     student-facing catalogue routes already traverse the hierarchy.
//   • Read-only — no create/update/delete exists anywhere in this module.
//   • Zero data in → honest zeros out. Nothing is invented or estimated.

import { db } from '@/lib/db'

/** Practice-eligible questions: exactly the start-route selection contract. */
export const PRACTICE_ELIGIBLE_STATUS = 'VERIFIED' as const

/** A topic can start practice only at or above this many eligible questions. */
export const PRACTICE_MIN_QUESTIONS = 4

export type CoverageEligibility = 'READY' | 'INSUFFICIENT' | 'EMPTY'

export type CoverageSource = 'ORIGINAL' | 'PYQ_VERIFIED' | 'PYQ_UNVERIFIED'
export type CoverageStatus = 'VERIFIED' | 'UNVERIFIED' | 'REJECTED'

export const COVERAGE_SOURCES: readonly CoverageSource[] = ['ORIGINAL', 'PYQ_VERIFIED', 'PYQ_UNVERIFIED']
export const COVERAGE_STATUSES: readonly CoverageStatus[] = ['VERIFIED', 'UNVERIFIED', 'REJECTED']

// ─── DTOs (aggregate-only — deliberately no question content) ─────────────────

/** Per-scope question mix split by source and verification state. */
export interface CoverageQuestionMix {
  total: number
  bySource: { ORIGINAL: number; PYQ_VERIFIED: number; PYQ_UNVERIFIED: number }
  byStatus: { VERIFIED: number; UNVERIFIED: number; REJECTED: number }
  /** byStatus.VERIFIED restated — the number students can actually be tested on. */
  practiceEligible: number
}

export interface CoverageSummary {
  catalog: { exams: number; stages: number; subjects: number; units: number; topics: number }
  questions: CoverageQuestionMix
  topics: {
    /** Topics holding at least one question of any state. */
    withQuestions: number
    /** Topics with zero questions at all. */
    withoutQuestions: number
    /** >= PRACTICE_MIN_QUESTIONS VERIFIED questions — can start practice today. */
    practiceReady: number
    /** 1..PRACTICE_MIN_QUESTIONS-1 VERIFIED questions — cannot start practice yet. */
    insufficient: number
    /** Zero VERIFIED questions — with or without any questions at all. */
    noEligible: number
  }
}

export interface CoverageExamRow {
  id: string
  slug: string
  name: string
  shortName: string | null
  authority: string
  status: string
  featured: boolean
  topics: number
  counts: {
    total: number
    original: number
    pyqVerified: number
    pyqUnverified: number
    rejected: number
    practiceEligible: number
  }
  /** Topics in this exam with >= PRACTICE_MIN_QUESTIONS eligible questions. */
  practiceReadyTopics: number
}

export interface CoverageTopicRow {
  id: string
  name: string
  slug: string
  order: number
  unitId: string
  unitName: string
  subjectId: string
  subjectName: string
  stageId: string
  stageName: string
  examId: string
  examName: string
  counts: {
    total: number
    original: number
    pyqVerified: number
    pyqUnverified: number
    rejected: number
    practiceEligible: number
  }
  /**
   * Judged from the UNFILTERED verified counts (what students can practice now)
   * — independent of any source/status filter the curator applies to the counts.
   */
  eligibility: CoverageEligibility
}

export interface CoverageStageRow {
  id: string
  slug: string
  name: string
  order: number
  topics: number
  counts: { total: number; practiceEligible: number }
}

export interface CoverageSubjectRow {
  id: string
  slug: string
  name: string
  order: number
  stageId: string
  topics: number
  counts: { total: number; practiceEligible: number }
}

export interface CoverageExamsPage {
  items: CoverageExamRow[]
  total: number
  limit: number
  offset: number
}

export interface CoverageExamDetail {
  exam: {
    id: string
    slug: string
    name: string
    shortName: string | null
    authority: string
    status: string
  }
  summary: CoverageQuestionMix
  topics: { total: number; practiceReady: number; insufficient: number; noEligible: number }
  stages: CoverageStageRow[]
  subjects: CoverageSubjectRow[]
  topicsPage: { items: CoverageTopicRow[]; total: number; limit: number; offset: number }
}

// ─── Internal helpers ─────────────────────────────────────────────────────────

type MixRow = { sourceType: string; verificationStatus: string; _count: { _all: number } }

function mixFromRows(rows: MixRow[]): CoverageQuestionMix {
  const mix: CoverageQuestionMix = {
    total: 0,
    bySource: { ORIGINAL: 0, PYQ_VERIFIED: 0, PYQ_UNVERIFIED: 0 },
    byStatus: { VERIFIED: 0, UNVERIFIED: 0, REJECTED: 0 },
    practiceEligible: 0,
  }
  for (const row of rows) {
    const c = row._count?._all ?? 0
    mix.total += c
    if (row.sourceType === 'ORIGINAL' || row.sourceType === 'PYQ_VERIFIED' || row.sourceType === 'PYQ_UNVERIFIED') {
      mix.bySource[row.sourceType] += c
    }
    if (row.verificationStatus === 'VERIFIED' || row.verificationStatus === 'UNVERIFIED' || row.verificationStatus === 'REJECTED') {
      mix.byStatus[row.verificationStatus] += c
    }
  }
  mix.practiceEligible = mix.byStatus.VERIFIED
  return mix
}

/** Filter facets applied to question counts (never to eligibility). */
export interface CoverageCountFilter {
  source?: CoverageSource
  status?: CoverageStatus
}

function questionWhere(filter?: CoverageCountFilter): Record<string, unknown> {
  const where: Record<string, unknown> = {}
  if (filter?.source) where.sourceType = filter.source
  if (filter?.status) where.verificationStatus = filter.status
  return where
}

/** One bounded catalog-ancestry query: topic id/name/order + parent chain only. */
interface TopicAncestryRow {
  id: string
  name: string
  slug: string
  order: number
  unitId: string
  unit: {
    id: string
    name: string
    subjectId: string
    subject: {
      id: string
      name: string
      stageId: string
      stage: {
        id: string
        name: string
        examId: string
        exam: { id: string; name: string } | null
      }
    }
  }
}

async function loadTopicAncestry(): Promise<TopicAncestryRow[]> {
  return db.topic.findMany({
    orderBy: [{ order: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      name: true,
      slug: true,
      order: true,
      unitId: true,
      unit: {
        select: {
          id: true,
          name: true,
          subjectId: true,
          subject: {
            select: {
              id: true,
              name: true,
              stageId: true,
              stage: {
                select: {
                  id: true,
                  name: true,
                  examId: true,
                  exam: { select: { id: true, name: true } },
                },
              },
            },
          },
        },
      },
    },
  }) as unknown as TopicAncestryRow[]
}

async function countPerTopic(where: Record<string, unknown>): Promise<Map<string, number>> {
  const rows = (await db.question.groupBy({
    by: ['topicId'],
    _count: { _all: true },
    where,
  })) as unknown as { topicId: string | null; _count: { _all: number } }[]
  const map = new Map<string, number>()
  for (const row of rows) {
    if (typeof row.topicId === 'string' && row.topicId) map.set(row.topicId, row._count?._all ?? 0)
  }
  return map
}

function verifiedCountPerTopic(): Promise<Map<string, number>> {
  return countPerTopic({ verificationStatus: PRACTICE_ELIGIBLE_STATUS, topicId: { not: null } })
}

function totalCountPerTopic(): Promise<Map<string, number>> {
  return countPerTopic({ topicId: { not: null } })
}

export function eligibilityFor(verifiedCount: number): CoverageEligibility {
  if (verifiedCount >= PRACTICE_MIN_QUESTIONS) return 'READY'
  if (verifiedCount > 0) return 'INSUFFICIENT'
  return 'EMPTY'
}

/**
 * Per-topic counts for one page of topics (bounded by the page). `filter`
 * scopes which questions the COUNTS reflect (eligibility is computed
 * separately from unfiltered verified counts).
 */
async function countsForTopics(
  topicIds: string[],
  filter?: CoverageCountFilter,
): Promise<Map<string, CoverageTopicRow['counts']>> {
  const map = new Map<string, CoverageTopicRow['counts']>()
  if (!topicIds.length) return map
  const rows = (await db.question.groupBy({
    by: ['topicId', 'sourceType', 'verificationStatus'],
    _count: { _all: true },
    where: { topicId: { in: topicIds }, ...questionWhere(filter) },
  })) as unknown as (MixRow & { topicId: string | null })[]
  for (const id of topicIds) {
    map.set(id, { total: 0, original: 0, pyqVerified: 0, pyqUnverified: 0, rejected: 0, practiceEligible: 0 })
  }
  for (const row of rows) {
    if (typeof row.topicId !== 'string' || !map.has(row.topicId)) continue
    const c = map.get(row.topicId)!
    const n = row._count?._all ?? 0
    c.total += n
    if (row.sourceType === 'ORIGINAL') c.original += n
    else if (row.sourceType === 'PYQ_VERIFIED') c.pyqVerified += n
    else if (row.sourceType === 'PYQ_UNVERIFIED') c.pyqUnverified += n
    if (row.verificationStatus === 'REJECTED') c.rejected += n
    if (row.verificationStatus === PRACTICE_ELIGIBLE_STATUS) c.practiceEligible += n
  }
  return map
}

// ─── Public service API ───────────────────────────────────────────────────────

/** Overall platform coverage: catalog counts, question mix, topic eligibility.
 *  `filter` scopes the question MIX (and exam rows) to the chosen source/status;
 *  catalog counts and topic eligibility always describe the real, unfiltered
 *  practice situation. */
export async function getCoverageSummary(filter?: CoverageCountFilter): Promise<CoverageSummary> {
  const [exams, stages, subjects, units, topics, mixRows, verifiedPerTopic, totalPerTopic] = await Promise.all([
    db.exam.count(),
    db.stage.count(),
    db.subject.count(),
    db.unit.count(),
    db.topic.count(),
    db.question.groupBy({ by: ['sourceType', 'verificationStatus'], _count: { _all: true }, where: questionWhere(filter) }),
    verifiedCountPerTopic(),
    totalCountPerTopic(),
  ])

  let practiceReady = 0
  let insufficient = 0
  for (const [, count] of verifiedPerTopic) {
    if (eligibilityFor(count) === 'READY') practiceReady++
    else insufficient++
  }
  const withQuestions = totalPerTopic.size

  return {
    catalog: { exams, stages, subjects, units, topics },
    questions: mixFromRows(mixRows as MixRow[]),
    topics: {
      withQuestions,
      withoutQuestions: Math.max(topics - withQuestions, 0),
      practiceReady,
      insufficient,
      noEligible: Math.max(topics - verifiedPerTopic.size, 0),
    },
  }
}

export interface CoveragePagination {
  limit?: number
  offset?: number
}

/** Normalise limit/offset the same way /api/pyq/questions does (1..100, default 50). */
export function normalizePagination(params: CoveragePagination): { limit: number; offset: number } {
  const limit = Math.min(Math.max(Number(params.limit ?? 50) || 50, 1), 100)
  const offset = Math.max(Number(params.offset ?? 0) || 0, 0)
  return { limit, offset }
}

/** Paginated per-exam coverage for the summary table. */
export async function listCoverageExams(
  pagination: CoveragePagination,
  filter?: CoverageCountFilter,
): Promise<CoverageExamsPage> {
  const { limit, offset } = normalizePagination(pagination)
  const where = questionWhere(filter)

  const [examRows, total] = await Promise.all([
    db.exam.findMany({
      orderBy: [{ featured: 'desc' }, { name: 'asc' }],
      skip: offset,
      take: limit,
      select: { id: true, slug: true, name: true, shortName: true, authority: true, status: true, featured: true },
    }),
    db.exam.count(),
  ])
  const examIds = examRows.map(e => e.id)

  // Per-exam question counts for THIS page only — bounded groupBy.
  const matrixRows = examIds.length
    ? (await db.question.groupBy({
        by: ['examId', 'sourceType', 'verificationStatus'],
        _count: { _all: true },
        where: { examId: { in: examIds }, ...where },
      })) as unknown as (MixRow & { examId: string | null })[]
    : []
  const countsByExam = new Map<string, CoverageExamRow['counts']>()
  for (const id of examIds) {
    countsByExam.set(id, { total: 0, original: 0, pyqVerified: 0, pyqUnverified: 0, rejected: 0, practiceEligible: 0 })
  }
  for (const row of matrixRows) {
    if (typeof row.examId !== 'string' || !countsByExam.has(row.examId)) continue
    const c = countsByExam.get(row.examId)!
    const n = row._count?._all ?? 0
    c.total += n
    if (row.sourceType === 'ORIGINAL') c.original += n
    else if (row.sourceType === 'PYQ_VERIFIED') c.pyqVerified += n
    else if (row.sourceType === 'PYQ_UNVERIFIED') c.pyqUnverified += n
    if (row.verificationStatus === 'REJECTED') c.rejected += n
    if (row.verificationStatus === PRACTICE_ELIGIBLE_STATUS) c.practiceEligible += n
  }

  // Topic ancestry (catalog metadata) + verified-per-topic → per-exam tallies.
  const [ancestry, verifiedPerTopic] = await Promise.all([loadTopicAncestry(), verifiedCountPerTopic()])
  const topicsPerExam = new Map<string, number>()
  const readyTopicsPerExam = new Map<string, number>()
  for (const t of ancestry) {
    const examId = t.unit.subject.stage.examId
    topicsPerExam.set(examId, (topicsPerExam.get(examId) ?? 0) + 1)
    if (eligibilityFor(verifiedPerTopic.get(t.id) ?? 0) === 'READY') {
      readyTopicsPerExam.set(examId, (readyTopicsPerExam.get(examId) ?? 0) + 1)
    }
  }

  return {
    items: examRows.map(e => ({
      id: e.id,
      slug: e.slug,
      name: e.name,
      shortName: e.shortName,
      authority: e.authority,
      status: e.status,
      featured: e.featured,
      topics: topicsPerExam.get(e.id) ?? 0,
      counts: countsByExam.get(e.id) ?? { total: 0, original: 0, pyqVerified: 0, pyqUnverified: 0, rejected: 0, practiceEligible: 0 },
      practiceReadyTopics: readyTopicsPerExam.get(e.id) ?? 0,
    })),
    total,
    limit,
    offset,
  }
}

/**
 * Exam drill-down: exam mix, stage/subject breakdown and a paginated topic page
 * (bounded take/skip on catalog rows, aggregate-only counts per topic).
 * `filter` scopes the question COUNTS; topic eligibility stays judged from
 * unfiltered verified counts. Returns null when the exam does not exist.
 */
export async function getCoverageExamDetail(
  examKey: string,
  pagination: CoveragePagination,
  options?: { stageId?: string; subjectId?: string; filter?: CoverageCountFilter },
): Promise<CoverageExamDetail | null> {
  const { limit, offset } = normalizePagination(pagination)
  const filter = options?.filter

  const exam = await db.exam.findFirst({
    where: { OR: [{ id: examKey }, { slug: examKey }] },
    select: { id: true, slug: true, name: true, shortName: true, authority: true, status: true },
  })
  if (!exam) return null

  const stages = await db.stage.findMany({
    where: { examId: exam.id },
    orderBy: { order: 'asc' },
    select: { id: true, slug: true, name: true, order: true },
  })
  const stageIds = stages.map(s => s.id)
  const subjects = stageIds.length
    ? await db.subject.findMany({
        where: { stageId: { in: stageIds } },
        orderBy: { order: 'asc' },
        select: { id: true, slug: true, name: true, order: true, stageId: true },
      })
    : []
  const subjectIds = subjects.map(s => s.id)
  const units = subjectIds.length
    ? await db.unit.findMany({
        where: { subjectId: { in: subjectIds } },
        select: { id: true, subjectId: true },
      })
    : []
  const unitIds = units.map(u => u.id)

  // Topic listing scope: subject > stage > whole exam (catalog-level scoping).
  let scopeUnitIds = unitIds
  if (options?.subjectId) {
    scopeUnitIds = units.filter(u => u.subjectId === options.subjectId).map(u => u.id)
  } else if (options?.stageId) {
    const stageSubjects = new Set(subjects.filter(s => s.stageId === options.stageId).map(s => s.id))
    scopeUnitIds = units.filter(u => stageSubjects.has(u.subjectId)).map(u => u.id)
  }

  const [examMixRows, topicRows, topicTotal, stageMatrix, subjectMatrix, verifiedPerTopic, ancestry] = await Promise.all([
    db.question.groupBy({ by: ['sourceType', 'verificationStatus'], _count: { _all: true }, where: { examId: exam.id } }),
    db.topic.findMany({
      where: { unitId: { in: scopeUnitIds } },
      orderBy: [{ order: 'asc' }, { id: 'asc' }],
      skip: offset,
      take: limit,
      select: {
        id: true, name: true, slug: true, order: true, unitId: true,
        unit: {
          select: {
            id: true, name: true, subjectId: true,
            subject: {
              select: {
                id: true, name: true, stageId: true,
                stage: { select: { id: true, name: true, examId: true, exam: { select: { id: true, name: true } } } },
              },
            },
          },
        },
      },
    }),
    db.topic.count({ where: { unitId: { in: scopeUnitIds } } }),
    stageIds.length
      ? db.question.groupBy({ by: ['stageId', 'sourceType', 'verificationStatus'], _count: { _all: true }, where: { stageId: { in: stageIds }, ...questionWhere(filter) } })
      : Promise.resolve([] as unknown as (MixRow & { stageId: string | null })[]),
    subjectIds.length
      ? db.question.groupBy({ by: ['subjectId', 'sourceType', 'verificationStatus'], _count: { _all: true }, where: { subjectId: { in: subjectIds }, ...questionWhere(filter) } })
      : Promise.resolve([] as unknown as (MixRow & { subjectId: string | null })[]),
    verifiedCountPerTopic(),
    loadTopicAncestry(),
  ])

  const perTopic = await countsForTopics(topicRows.map(t => t.id), filter)

  // Topic tallies per stage/subject come from catalog ancestry (metadata only).
  const stageTopicCounts = new Map<string, number>()
  const subjectTopicCounts = new Map<string, number>()
  let detailReady = 0
  let detailInsufficient = 0
  let detailNoEligible = 0
  let detailTopics = 0
  for (const t of ancestry) {
    if (t.unit.subject.stage.examId !== exam.id) continue
    stageTopicCounts.set(t.unit.subject.stageId, (stageTopicCounts.get(t.unit.subject.stageId) ?? 0) + 1)
    subjectTopicCounts.set(t.unit.subject.id, (subjectTopicCounts.get(t.unit.subject.id) ?? 0) + 1)
    if (options?.subjectId && t.unit.subject.id !== options.subjectId) continue
    if (options?.stageId && t.unit.subject.stageId !== options.stageId) continue
    detailTopics++
    const e = eligibilityFor(verifiedPerTopic.get(t.id) ?? 0)
    if (e === 'READY') detailReady++
    else if (e === 'INSUFFICIENT') detailInsufficient++
    else detailNoEligible++
  }

  const stageRows: CoverageStageRow[] = stages.map(s => {
    let total = 0
    let eligible = 0
    for (const row of stageMatrix as unknown as (MixRow & { stageId: string | null })[]) {
      if (row.stageId !== s.id) continue
      const n = row._count?._all ?? 0
      total += n
      if (row.verificationStatus === PRACTICE_ELIGIBLE_STATUS) eligible += n
    }
    return { id: s.id, slug: s.slug, name: s.name, order: s.order, topics: stageTopicCounts.get(s.id) ?? 0, counts: { total, practiceEligible: eligible } }
  })

  const subjectRows: CoverageSubjectRow[] = subjects.map(su => {
    let total = 0
    let eligible = 0
    for (const row of subjectMatrix as unknown as (MixRow & { subjectId: string | null })[]) {
      if (row.subjectId !== su.id) continue
      const n = row._count?._all ?? 0
      total += n
      if (row.verificationStatus === PRACTICE_ELIGIBLE_STATUS) eligible += n
    }
    return { id: su.id, slug: su.slug, name: su.name, order: su.order, stageId: su.stageId, topics: subjectTopicCounts.get(su.id) ?? 0, counts: { total, practiceEligible: eligible } }
  })

  const items: CoverageTopicRow[] = topicRows.map(t => {
    const counts = perTopic.get(t.id) ?? { total: 0, original: 0, pyqVerified: 0, pyqUnverified: 0, rejected: 0, practiceEligible: 0 }
    return {
      id: t.id,
      name: t.name,
      slug: t.slug,
      order: t.order,
      unitId: t.unitId,
      unitName: t.unit.name,
      subjectId: t.unit.subject.id,
      subjectName: t.unit.subject.name,
      stageId: t.unit.subject.stageId,
      stageName: t.unit.subject.stage.name,
      examId: t.unit.subject.stage.examId,
      examName: t.unit.subject.stage.exam?.name ?? exam.name,
      counts,
      eligibility: eligibilityFor(verifiedPerTopic.get(t.id) ?? 0),
    }
  })

  return {
    exam: { id: exam.id, slug: exam.slug, name: exam.name, shortName: exam.shortName, authority: exam.authority, status: exam.status },
    summary: mixFromRows(examMixRows as MixRow[]),
    topics: { total: detailTopics, practiceReady: detailReady, insufficient: detailInsufficient, noEligible: detailNoEligible },
    stages: stageRows,
    subjects: subjectRows,
    topicsPage: { items, total: topicTotal, limit, offset },
  }
}
