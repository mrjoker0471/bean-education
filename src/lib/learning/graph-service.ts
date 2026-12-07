// ─── Learning Intelligence Graph — DB-backed service (LEARNING-INTELLIGENCE-FOUNDATION-1) ──
// Read-only aggregation that joins the real exam catalogue to the learner's real,
// already-persisted Phase 3B evidence. This service NEVER recomputes mastery, NEVER
// writes, and NEVER manufactures state: topics without records are NOT_ASSESSED,
// missing rows are honest absence, and document-derived labels stay unmapped.
//
// Query discipline (no N+1): the catalogue is fetched in four bounded queries
// (stages → subjects → units → topics) keyed by parent ids; learner state is five
// bounded queries (mastery, revision, two mistake groupBys, verified-bank groupBy)
// plus one dangling-reference check. Ordering is always on real columns.

import { db } from '@/lib/db'
import { safeParse } from '@/lib/serialize'
import { PRODUCT_TIMEZONE, resolveLearnerTimezone } from './scope'
import { dueStateOf } from './revision'
import { DIAGNOSTIC_MIN_BANK } from './diagnostics'
import { buildVisibleActions } from './actions-service'
import type { RankedAction } from './actions'
import { recomputeAcademicTopicMastery } from './academic-mastery'
import { canViewCourse } from '@/lib/academic'
import type { AcademicViewer } from '@/lib/academic-server'
import {
  assembleAcademicTree,
  assembleExamTree,
  buildAcademicNodeId,
  evidenceLevelOf,
  GRAPH_SEMANTICS,
  nextStepFor,
  parseAcademicNodeId,
  parseExamNodeId,
  shapeUnmappedDocumentActivity,
} from './graph'
import type {
  AcademicCourseSummaryDTO,
  AcademicKnowledgeMapDTO,
  AcademicTopicDetailDTO,
  DomainMapDTO,
  ExamTopicDetailDTO,
  GraphDomain,
  GraphExamSummaryDTO,
  GraphTopicStateDTO,
  KnowledgeMapDTO,
  TopicDetailDTO,
} from './graph-dto'

const MAX_EXAMS = 60
const MAX_TREE_NODES = 2000
const UNMAPPED_ATTEMPT_SCAN = 60
const MISTAKE_SNIPPET_MAX = 140

function isoOrNull(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null
}

// ─── Exam catalogue ─────────────────────────────────────────────────────────────

export async function listExams(): Promise<GraphExamSummaryDTO[]> {
  const exams = await db.exam.findMany({
    select: {
      slug: true,
      name: true,
      shortName: true,
      syllabusStatus: true,
      category: { select: { name: true } },
      categorySlug: true,
    },
    orderBy: [{ categorySlug: 'asc' }, { name: 'asc' }],
    take: MAX_EXAMS,
  })
  return exams.map(e => ({
    slug: e.slug,
    name: e.name,
    shortName: e.shortName,
    categoryName: e.category?.name ?? e.categorySlug,
    syllabusStatus: (e.syllabusStatus === 'VERIFIED' || e.syllabusStatus === 'PARTIAL' ? e.syllabusStatus : 'UNVERIFIED') as GraphExamSummaryDTO['syllabusStatus'],
  }))
}

// ─── Learner topic state (existing rows only — never recomputed here) ───────────

export interface TopicStateBundle {
  stateByRefId: Map<string, Omit<GraphTopicStateDTO, 'nodeId' | 'refId' | 'label'>>
  /** Catalogue truth: count of VERIFIED questions per topic id. */
  bankByRefId: Map<string, number>
  /** Mastery rows whose topicId no longer exists anywhere in the catalogue. */
  danglingEvidenceRefs: number
}

export async function loadLearnerTopicState(guestId: string, topicIds: string[], now = new Date(), tz: string = PRODUCT_TIMEZONE): Promise<TopicStateBundle> {
  if (topicIds.length === 0) return { stateByRefId: new Map(), bankByRefId: new Map(), danglingEvidenceRefs: 0 }

  const [masteryRows, revisionRows, mistakeCounts, repeatGapCounts, bankCounts] = await Promise.all([
    db.topicMastery.findMany({
      where: { guestId, topicId: { in: topicIds } },
      select: { topicId: true, status: true, accuracy: true, evidenceQuestions: true, attemptCount: true, correctDistinct: true, statusReason: true, lastActivityAt: true },
    }),
    db.revisionScheduleItem.findMany({
      where: { guestId, topicId: { in: topicIds } },
      select: { topicId: true, intervalDays: true, repetitions: true, lapses: true, lastOutcome: true, nextDueAt: true, misconceptionFlag: true },
    }),
    db.mistakeRecord.groupBy({
      by: ['topicId'],
      where: { guestId, topicId: { in: topicIds } },
      _count: { _all: true },
    }),
    db.mistakeRecord.groupBy({
      by: ['topicId'],
      where: { guestId, topicId: { in: topicIds }, category: 'REPEAT_GAP' },
      _count: { _all: true },
    }),
    db.question.groupBy({
      by: ['topicId'],
      where: { topicId: { in: topicIds }, verificationStatus: 'VERIFIED' },
      _count: { _all: true },
    }),
  ])

  const revisionByTopic = new Map(revisionRows.map(r => [r.topicId, r]))
  const mistakesByTopic = new Map(mistakeCounts.map(r => [r.topicId, r._count._all]))
  const repeatGapByTopic = new Map(repeatGapCounts.map(r => [r.topicId, r._count._all]))
  const bankByTopic = new Map(
    bankCounts.filter((r): r is typeof r & { topicId: string } => r.topicId !== null).map(r => [r.topicId, r._count._all]),
  )

  const stateByRefId = new Map<string, Omit<GraphTopicStateDTO, 'nodeId' | 'refId' | 'label'>>()
  for (const row of masteryRows) {
    const revision = revisionByTopic.get(row.topicId)
    const dueState = revision ? dueStateOf({ ...revision, topicName: '', examLabel: null, lastReviewedAt: revision.nextDueAt }, now, tz).dueState : null
    const distinctEvidence = row.evidenceQuestions
    const status = (row.status === 'LEARNING' || row.status === 'DEVELOPING' || row.status === 'STRONG' || row.status === 'NEEDS_REVISION' || row.status === 'INSUFFICIENT_EVIDENCE'
      ? row.status
      : 'NOT_ASSESSED') as GraphTopicStateDTO['masteryStatus']
    stateByRefId.set(row.topicId, {
      masteryStatus: status,
      accuracyPct: distinctEvidence > 0 ? row.accuracy : null,
      distinctEvidence,
      attemptCount: row.attemptCount,
      correctDistinct: row.correctDistinct,
      statusReason: row.statusReason,
      lastActivityAt: isoOrNull(row.lastActivityAt),
      revision:
        revision && dueState
          ? {
              dueState,
              nextDueAt: revision.nextDueAt.toISOString(),
              intervalDays: revision.intervalDays,
              repetitions: revision.repetitions,
              lapses: revision.lapses,
              lastOutcome: revision.lastOutcome,
              misconceptionFlag: revision.misconceptionFlag,
            }
          : null,
      openMistakes: mistakesByTopic.get(row.topicId) ?? 0,
      repeatGapMistakes: repeatGapByTopic.get(row.topicId) ?? 0,
      verifiedBank: bankByTopic.get(row.topicId) ?? 0,
      evidenceLevel: evidenceLevelOf({ distinctEvidence, masteryStatus: status }),
    })
  }

  // Revision rows can exist for topics whose mastery rows were never persisted
  // (e.g. the first attempt created the schedule before a band was assignable).
  for (const rev of revisionRows) {
    if (stateByRefId.has(rev.topicId)) continue
    const due = dueStateOf({ ...rev, topicName: '', examLabel: null, lastReviewedAt: rev.nextDueAt }, now, tz)
    stateByRefId.set(rev.topicId, {
      masteryStatus: 'NOT_ASSESSED',
      accuracyPct: null,
      distinctEvidence: 0,
      attemptCount: 0,
      correctDistinct: 0,
      statusReason: null,
      lastActivityAt: isoOrNull(rev.nextDueAt),
      revision: {
        dueState: due.dueState,
        nextDueAt: rev.nextDueAt.toISOString(),
        intervalDays: rev.intervalDays,
        repetitions: rev.repetitions,
        lapses: rev.lapses,
        lastOutcome: rev.lastOutcome,
        misconceptionFlag: rev.misconceptionFlag,
      },
      openMistakes: mistakesByTopic.get(rev.topicId) ?? 0,
      repeatGapMistakes: repeatGapByTopic.get(rev.topicId) ?? 0,
      verifiedBank: bankByTopic.get(rev.topicId) ?? 0,
      evidenceLevel: 'NO_EVIDENCE',
    })
  }

  // Honest dangling-reference accounting: mastery rows for the owner whose
  // topicId no longer exists in the catalogue at all (TopicMastery.topicId is
  // deliberately FK-less so mastery survives catalogue edits).
  let danglingEvidenceRefs = 0
  const allOwnerMastery = await db.topicMastery.findMany({
    where: { guestId },
    select: { topicId: true },
  })
  const ownerTopicIds = [...new Set(allOwnerMastery.map(r => r.topicId))]
  if (ownerTopicIds.length > 0) {
    const existing = await db.topic.findMany({ where: { id: { in: ownerTopicIds } }, select: { id: true } })
    const existingSet = new Set(existing.map(t => t.id))
    danglingEvidenceRefs = ownerTopicIds.filter(id => !existingSet.has(id)).length
  }

  return { stateByRefId, bankByRefId: bankByTopic, danglingEvidenceRefs }
}

// ─── Unmapped document-learning activity (RIISHE `t:` labels — never merged) ────

interface UnmappedRaw {
  label: string
  attemptCount: number
  correctCount: number
  lastActivityAt: string | null
}

export async function loadUnmappedDocumentActivity(guestId: string): Promise<UnmappedRaw[]> {
  const attempts = await db.attempt.findMany({
    where: { guestId, source: 'RIISHE', status: { in: ['SUBMITTED', 'TIMED_OUT'] } },
    select: { perTopicJson: true, submittedAt: true },
    orderBy: [{ submittedAt: 'desc' }, { id: 'desc' }],
    take: UNMAPPED_ATTEMPT_SCAN,
  })

  interface Agg {
    attempts: number
    correct: number
    total: number
    last: number | null
  }
  const byLabel = new Map<string, Agg>()
  for (const attempt of attempts) {
    const perTopic = safeParse<Record<string, { name?: string; correct?: number; total?: number }>>(attempt.perTopicJson ?? '{}', {})
    for (const [key, value] of Object.entries(perTopic)) {
      if (!key.startsWith('t:')) continue
      const label = key.slice(2).trim() || 'General'
      const agg = byLabel.get(label) ?? { attempts: 0, correct: 0, total: 0, last: null }
      agg.attempts += 1
      agg.correct += typeof value?.correct === 'number' ? value.correct : 0
      agg.total += typeof value?.total === 'number' ? value.total : 0
      const ts = attempt.submittedAt?.getTime() ?? null
      if (ts !== null && (agg.last === null || ts > agg.last)) agg.last = ts
      byLabel.set(label, agg)
    }
  }

  return [...byLabel.entries()].map(([label, agg]) => ({
    label,
    attemptCount: agg.attempts,
    correctCount: agg.correct,
    lastActivityAt: agg.last !== null ? new Date(agg.last).toISOString() : null,
  }))
}

// ─── Knowledge map ──────────────────────────────────────────────────────────────

export interface KnowledgeMapParams {
  domain: GraphDomain
  examSlug?: string | null
  courseSlug?: string | null
  tz?: string | null
}

export async function buildKnowledgeMap(guestId: string, params: KnowledgeMapParams, now = new Date(), academicViewer?: AcademicViewer): Promise<DomainMapDTO> {
  const tz = params.tz ? resolveLearnerTimezone(params.tz) : PRODUCT_TIMEZONE

  if (params.domain === 'ACADEMIC') {
    return buildAcademicKnowledgeMap(guestId, params, now, academicViewer ?? { studentId: null, role: null, activeOrgIds: [] })
  }

  const exams = await listExams()

  let selectedExam: { id: string; slug: string; name: string; syllabusStatus: string; contentNote: string | null } | null = null
  if (params.examSlug) {
    selectedExam = await db.exam.findUnique({
      where: { slug: params.examSlug },
      select: { id: true, slug: true, name: true, syllabusStatus: true, contentNote: true },
    })
  } else if (exams.length > 0) {
    // Deterministic default: the first exam in the same ordering as the list.
    const first = await db.exam.findUnique({ where: { slug: exams[0].slug }, select: { id: true, slug: true, name: true, syllabusStatus: true, contentNote: true } })
    selectedExam = first
  }

  if (!selectedExam) {
    const emptyMap: KnowledgeMapDTO = {
      domain: 'EXAM',
      domainAvailability: [
        { domain: 'EXAM', available: true, reason: null },
        { domain: 'ACADEMIC', available: true, reason: null },
      ],
      exams,
      selectedExam: null,
      tree: null,
      examCoverage: null,
      unmappedDocumentActivity: [],
      semantics: GRAPH_SEMANTICS,
      unresolvedEvidenceCount: 0,
      generatedAt: now.toISOString(),
    }
    return emptyMap
  }

  const [stages, subjects, units, topics] = await Promise.all([
    db.stage.findMany({
      where: { examId: selectedExam.id },
      select: { id: true, slug: true, name: true, order: true, examId: true },
      orderBy: [{ order: 'asc' }, { name: 'asc' }],
    }),
    db.subject.findMany({
      where: { stage: { examId: selectedExam.id } },
      select: { id: true, slug: true, name: true, order: true, stageId: true },
      orderBy: [{ order: 'asc' }, { name: 'asc' }],
    }),
    db.unit.findMany({
      where: { subject: { stage: { examId: selectedExam.id } } },
      select: { id: true, slug: true, name: true, order: true, subjectId: true },
      orderBy: [{ order: 'asc' }, { name: 'asc' }],
    }),
    db.topic.findMany({
      where: { unit: { subject: { stage: { examId: selectedExam.id } } } },
      select: { id: true, slug: true, name: true, order: true, unitId: true },
      orderBy: [{ order: 'asc' }, { name: 'asc' }],
    }),
  ])

  const topicIds = topics.map(t => t.id)
  const [{ stateByRefId, bankByRefId, danglingEvidenceRefs }, unmappedRaw] = await Promise.all([
    loadLearnerTopicState(guestId, topicIds, now, tz),
    loadUnmappedDocumentActivity(guestId),
  ])

  const assembled = assembleExamTree({
    exam: {
      id: selectedExam.id,
      slug: selectedExam.slug,
      name: selectedExam.name,
      syllabusStatus: selectedExam.syllabusStatus,
      contentNote: selectedExam.contentNote,
    },
    stages,
    subjects,
    units,
    topics,
    topicStateByRefId: stateByRefId,
    verifiedBankByRefId: bankByRefId,
    maxNodes: MAX_TREE_NODES,
  })

  const selectedExamSummary = selectedExam
    ? {
        slug: selectedExam.slug,
        name: selectedExam.name,
        syllabusStatus: (selectedExam.syllabusStatus === 'VERIFIED' || selectedExam.syllabusStatus === 'PARTIAL'
          ? selectedExam.syllabusStatus
          : 'UNVERIFIED') as NonNullable<KnowledgeMapDTO['selectedExam']>['syllabusStatus'],
        contentNote: selectedExam.contentNote,
      }
    : null

  const map: KnowledgeMapDTO = {
    domain: 'EXAM',
    domainAvailability: [
      { domain: 'EXAM', available: true, reason: null },
      { domain: 'ACADEMIC', available: true, reason: null },
    ],
    exams,
    selectedExam: selectedExamSummary,
    tree: assembled.tree,
    examCoverage: assembled.tree ? assembled.tree.coverage : null,
    unmappedDocumentActivity: shapeUnmappedDocumentActivity(unmappedRaw),
    semantics: GRAPH_SEMANTICS,
    unresolvedEvidenceCount: danglingEvidenceRefs + assembled.unresolvedTopicStateRefs,
    generatedAt: now.toISOString(),
  }
  return map
}

// ─── Topic detail ───────────────────────────────────────────────────────────────

export async function buildTopicDetail(guestId: string, nodeId: string, now = new Date(), tzArg?: string | null): Promise<TopicDetailDTO | null> {
  const parsed = parseExamNodeId(nodeId)
  if (!parsed || !parsed.topic || !parsed.unit || !parsed.subject || !parsed.stage) return null

  const topic = await db.topic.findFirst({
    where: {
      slug: parsed.topic,
      unit: {
        slug: parsed.unit,
        subject: {
          slug: parsed.subject,
          stage: {
            slug: parsed.stage,
            exam: { slug: parsed.exam },
          },
        },
      },
    },
    select: {
      id: true,
      slug: true,
      name: true,
      description: true,
      unit: {
        select: {
          slug: true,
          name: true,
          subject: {
            select: {
              slug: true,
              name: true,
              stage: {
                select: {
                  slug: true,
                  name: true,
                  exam: { select: { slug: true, name: true } },
                },
              },
            },
          },
        },
      },
    },
  })
  if (!topic) return null

  const tz = tzArg ? resolveLearnerTimezone(tzArg) : PRODUCT_TIMEZONE
  const [{ stateByRefId }, mistakeTotal, repeatGapTotal, recentMistakes, visibleActions, verifiedBankRow] = await Promise.all([
    loadLearnerTopicState(guestId, [topic.id], now, tz),
    db.mistakeRecord.count({ where: { guestId, topicId: topic.id } }),
    db.mistakeRecord.count({ where: { guestId, topicId: topic.id, category: 'REPEAT_GAP' } }),
    db.mistakeRecord.findMany({
      where: { guestId, topicId: topic.id },
      select: { id: true, category: true, studentTag: true, snapshotJson: true, createdAt: true },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 5,
    }),
    buildVisibleActions(guestId, now, tz),
    db.question.count({ where: { topicId: topic.id, verificationStatus: 'VERIFIED' } }),
  ])

  const persisted = stateByRefId.get(topic.id)
  const unit = topic.unit
  const subject = unit.subject
  const stage = subject.stage

  const state: Omit<GraphTopicStateDTO, 'nodeId' | 'refId' | 'label'> = persisted ?? {
    masteryStatus: 'NOT_ASSESSED' as const,
    accuracyPct: null,
    distinctEvidence: 0,
    attemptCount: 0,
    correctDistinct: 0,
    statusReason: null,
    lastActivityAt: null,
    revision: null,
    openMistakes: mistakeTotal,
    repeatGapMistakes: repeatGapTotal,
    verifiedBank: verifiedBankRow,
    evidenceLevel: 'NO_EVIDENCE' as const,
  }

  const nextStep = nextStepFor(
    {
      masteryStatus: state.masteryStatus,
      distinctEvidence: state.distinctEvidence,
      revision: state.revision,
      openMistakes: state.openMistakes,
      repeatGapMistakes: state.repeatGapMistakes,
      refId: topic.id,
    },
    verifiedBankRow,
  )

  const relatedActions = visibleActions.actions
    .filter(a => a.topicId === topic.id)
    .slice(0, 3)
    .map((a: RankedAction) => ({
      actionKey: a.actionKey,
      type: a.type,
      title: a.title,
      reason: a.reason,
      href: a.href,
    }))

  return {
    domain: 'EXAM',
    nodeId,
    topicId: topic.id,
    label: topic.name,
    description: topic.description,
    curriculum: {
      exam: { slug: parsed.exam, name: stage.exam.name },
      stage: { slug: parsed.stage, name: stage.name },
      subject: { slug: parsed.subject, name: subject.name },
      unit: { slug: parsed.unit, name: unit.name },
    },
    mastery: {
      status: state.masteryStatus,
      accuracyPct: state.accuracyPct,
      distinctEvidence: state.distinctEvidence,
      attemptCount: state.attemptCount,
      correctDistinct: state.correctDistinct,
      statusReason: state.statusReason,
      lastActivityAt: state.lastActivityAt,
    },
    revision: state.revision
      ? {
          dueState: state.revision.dueState,
          nextDueAt: state.revision.nextDueAt,
          intervalDays: state.revision.intervalDays,
          repetitions: state.revision.repetitions,
          lapses: state.revision.lapses,
          misconceptionFlag: state.revision.misconceptionFlag,
          lastOutcome: state.revision.lastOutcome,
        }
      : null,
    mistakes: {
      total: mistakeTotal,
      repeatGap: repeatGapTotal,
      supported: true,
      note: null,
      recent: recentMistakes.map(m => {
        const snapshot = safeParse<{ text?: string }>(m.snapshotJson ?? '{}', {})
        const text = typeof snapshot.text === 'string' ? snapshot.text : null
        return {
          id: m.id,
          category: m.category,
          studentTag: m.studentTag,
          questionSnippet: text ? (text.length > MISTAKE_SNIPPET_MAX ? `${text.slice(0, MISTAKE_SNIPPET_MAX)}…` : text) : null,
          createdAt: m.createdAt.toISOString(),
        }
      }),
    },
    relatedActions,
    verifiedBank: verifiedBankRow,
    diagnosticAvailable: verifiedBankRow >= DIAGNOSTIC_MIN_BANK,
    nextStep,
    generatedAt: now.toISOString(),
  }
}

// ─── Academic domain (LEARNING-INTELLIGENCE-FOUNDATION-1) ──────────────────────
// The academic catalogue (ACADEMIC-CATALOG-1) with its own visibility rules,
// its own question bank and its own mastery table. The graph joins real
// AcademicTopicMastery rows to the real course → semester → paper → unit →
// topic hierarchy with the same honest aggregation as the exam domain.

const MAX_ACADEMIC_COURSES = 60

export const ACADEMIC_MISTAKES_NOTE =
  'The mistake ledger and spaced-revision ladder currently cover government-exam practice. Academic paper/topic practice contributes mastery evidence but is not part of those features yet.'

function baseAcademicState(topic: { id: string; title: string }, nodeId: string, verifiedBank: number): Omit<GraphTopicStateDTO, 'nodeId' | 'refId' | 'label'> {
  return {
    masteryStatus: 'NOT_ASSESSED',
    accuracyPct: null,
    distinctEvidence: 0,
    attemptCount: 0,
    correctDistinct: 0,
    statusReason: null,
    lastActivityAt: null,
    revision: null,
    openMistakes: 0,
    repeatGapMistakes: 0,
    verifiedBank,
    evidenceLevel: 'NO_EVIDENCE',
  }
}

export async function listVisibleAcademicCourses(viewer: AcademicViewer): Promise<AcademicCourseSummaryDTO[]> {
  const courses = await db.academicCourse.findMany({
    where: { isActive: true },
    select: { id: true, slug: true, title: true, code: true, programme: true, visibility: true, publicationStatus: true, ownerId: true },
    orderBy: [{ title: 'asc' }, { slug: 'asc' }],
    take: MAX_ACADEMIC_COURSES,
  })
  return courses.map(c => ({
    slug: c.slug,
    title: c.title,
    code: c.code,
    programme: c.programme,
    visibility: (c.visibility === 'PRIVATE' || c.visibility === 'ORG' ? c.visibility : 'PUBLIC') as AcademicCourseSummaryDTO['visibility'],
    publicationStatus: (c.publicationStatus === 'PUBLISHED' ? 'PUBLISHED' : 'DRAFT') as AcademicCourseSummaryDTO['publicationStatus'],
    ownedByViewer: viewer.studentId !== null && c.ownerId === viewer.studentId,
  }))
}

/** ORG courses need the organizationId for the visibility check — fetch it. */
export async function loadVisibleAcademicCoursesWithOrg(viewer: AcademicViewer) {
  const courses = await db.academicCourse.findMany({
    where: { isActive: true },
    select: { id: true, slug: true, title: true, code: true, programme: true, visibility: true, publicationStatus: true, ownerId: true, organizationId: true, description: true, syllabusProvenance: true },
    orderBy: [{ title: 'asc' }, { slug: 'asc' }],
    take: MAX_ACADEMIC_COURSES,
  })
  return courses.filter(c =>
    canViewCourse(
      { ownerId: c.ownerId, organizationId: c.organizationId, visibility: c.visibility, publicationStatus: c.publicationStatus },
      viewer,
    ),
  )
}

export interface AcademicStateBundle {
  stateByRefId: Map<string, Omit<GraphTopicStateDTO, 'nodeId' | 'refId' | 'label'>>
  bankByRefId: Map<string, number>
  danglingEvidenceRefs: number
}

export async function loadAcademicLearnerState(guestId: string, topicIds: string[]): Promise<AcademicStateBundle> {
  if (topicIds.length === 0) return { stateByRefId: new Map(), bankByRefId: new Map(), danglingEvidenceRefs: 0 }

  const [masteryRows, bankCounts] = await Promise.all([
    db.academicTopicMastery.findMany({
      where: { guestId, academicTopicId: { in: topicIds } },
      select: { academicTopicId: true, status: true, accuracy: true, evidenceQuestions: true, attemptCount: true, correctDistinct: true, statusReason: true, lastActivityAt: true },
    }),
    db.academicQuestion.groupBy({
      by: ['topicId'],
      where: { topicId: { in: topicIds }, verificationStatus: 'VERIFIED' },
      _count: { _all: true },
    }),
  ])

  const bankByRefId = new Map(
    bankCounts.filter((r): r is typeof r & { topicId: string } => r.topicId !== null).map(r => [r.topicId, r._count._all]),
  )

  const stateByRefId = new Map<string, Omit<GraphTopicStateDTO, 'nodeId' | 'refId' | 'label'>>()
  for (const row of masteryRows) {
    const distinctEvidence = row.evidenceQuestions
    const status = (row.status === 'LEARNING' || row.status === 'DEVELOPING' || row.status === 'STRONG' || row.status === 'NEEDS_REVISION' || row.status === 'INSUFFICIENT_EVIDENCE'
      ? row.status
      : 'NOT_ASSESSED') as GraphTopicStateDTO['masteryStatus']
    stateByRefId.set(row.academicTopicId, {
      masteryStatus: status,
      accuracyPct: distinctEvidence > 0 ? row.accuracy : null,
      distinctEvidence,
      attemptCount: row.attemptCount,
      correctDistinct: row.correctDistinct,
      statusReason: row.statusReason,
      lastActivityAt: isoOrNull(row.lastActivityAt),
      revision: null, // the spaced-revision ladder is exam-catalogue scoped today
      openMistakes: 0, // the mistake ledger is exam-catalogue scoped today
      repeatGapMistakes: 0,
      verifiedBank: bankByRefId.get(row.academicTopicId) ?? 0,
      evidenceLevel: evidenceLevelOf({ distinctEvidence, masteryStatus: status }),
    })
  }

  // Honest dangling-reference accounting for the owner's academic rows.
  let danglingEvidenceRefs = 0
  const allOwnerRows = await db.academicTopicMastery.findMany({ where: { guestId }, select: { academicTopicId: true } })
  const ownerIds = [...new Set(allOwnerRows.map(r => r.academicTopicId))]
  if (ownerIds.length > 0) {
    const existing = await db.academicTopic.findMany({ where: { id: { in: ownerIds } }, select: { id: true } })
    const existingSet = new Set(existing.map(t => t.id))
    danglingEvidenceRefs = ownerIds.filter(id => !existingSet.has(id)).length
  }

  return { stateByRefId, bankByRefId, danglingEvidenceRefs }
}

export async function buildAcademicKnowledgeMap(
  guestId: string,
  params: { courseSlug?: string | null; tz?: string | null },
  now = new Date(),
  viewer: AcademicViewer = { studentId: null, role: null, activeOrgIds: [] },
): Promise<AcademicKnowledgeMapDTO> {
  const visible = await loadVisibleAcademicCoursesWithOrg(viewer)
  const courseSummaries = visible.map(c => ({
    slug: c.slug,
    title: c.title,
    code: c.code,
    programme: c.programme,
    visibility: (c.visibility === 'PRIVATE' || c.visibility === 'ORG' ? c.visibility : 'PUBLIC') as 'PRIVATE' | 'ORG' | 'PUBLIC',
    publicationStatus: (c.publicationStatus === 'PUBLISHED' ? 'PUBLISHED' : 'DRAFT') as 'PUBLISHED' | 'DRAFT',
    ownedByViewer: viewer.studentId !== null && c.ownerId === viewer.studentId,
  }))

  const selected =
    (params.courseSlug ? visible.find(c => c.slug === params.courseSlug) : undefined) ??
    (params.courseSlug ? undefined : visible[0])

  if (!selected) {
    return {
      domain: 'ACADEMIC',
      available: true,
      courses: courseSummaries,
      selectedCourse: null,
      tree: null,
      courseCoverage: null,
      semantics: GRAPH_SEMANTICS,
      unresolvedEvidenceCount: 0,
      generatedAt: now.toISOString(),
    }
  }

  const [semesters, papers, units, topics] = await Promise.all([
    db.academicSemester.findMany({
      where: { courseId: selected.id },
      select: { id: true, semesterNumber: true, label: true },
      orderBy: { semesterNumber: 'asc' },
    }),
    db.academicPaper.findMany({
      where: { semester: { courseId: selected.id } },
      select: { id: true, semesterId: true, title: true, paperCode: true, order: true },
      orderBy: [{ order: 'asc' }, { title: 'asc' }],
    }),
    db.academicUnit.findMany({
      where: { paper: { semester: { courseId: selected.id } } },
      select: { id: true, paperId: true, title: true, order: true },
      orderBy: [{ order: 'asc' }, { title: 'asc' }],
    }),
    db.academicTopic.findMany({
      where: { unit: { paper: { semester: { courseId: selected.id } } } },
      select: { id: true, title: true, order: true, unitId: true },
      orderBy: [{ order: 'asc' }, { title: 'asc' }],
    }),
  ])

  const topicIds = topics.map(t => t.id)
  const [{ stateByRefId, bankByRefId, danglingEvidenceRefs }] = await Promise.all([
    loadAcademicLearnerState(guestId, topicIds),
  ])

  const assembled = assembleAcademicTree({
    course: {
      id: selected.id,
      slug: selected.slug,
      title: selected.title,
    },
    semesters,
    papers,
    units,
    topics,
    topicStateByRefId: stateByRefId,
    verifiedBankByRefId: bankByRefId,
    maxNodes: MAX_TREE_NODES,
  })

  return {
    domain: 'ACADEMIC',
    available: true,
    courses: courseSummaries,
    selectedCourse: {
      slug: selected.slug,
      title: selected.title,
      code: selected.code,
      programme: selected.programme,
      description: selected.description,
      visibility: (selected.visibility === 'PRIVATE' || selected.visibility === 'ORG' ? selected.visibility : 'PUBLIC') as 'PRIVATE' | 'ORG' | 'PUBLIC',
      publicationStatus: (selected.publicationStatus === 'PUBLISHED' ? 'PUBLISHED' : 'DRAFT') as 'PUBLISHED' | 'DRAFT',
      syllabusProvenance: selected.syllabusProvenance,
    },
    tree: assembled.tree,
    courseCoverage: assembled.tree ? assembled.tree.coverage : null,
    semantics: GRAPH_SEMANTICS,
    unresolvedEvidenceCount: danglingEvidenceRefs + assembled.unresolvedTopicStateRefs,
    generatedAt: now.toISOString(),
  }
}

export async function buildAcademicTopicDetail(
  guestId: string,
  nodeId: string,
  now = new Date(),
  viewer: AcademicViewer = { studentId: null, role: null, activeOrgIds: [] },
): Promise<AcademicTopicDetailDTO | null> {
  const parsed = parseAcademicNodeId(nodeId)
  if (!parsed) return null

  const course = await db.academicCourse.findUnique({
    where: { slug: parsed.course },
    select: { id: true, slug: true, title: true, ownerId: true, organizationId: true, visibility: true, publicationStatus: true },
  })
  if (!course || !canViewCourse({ ownerId: course.ownerId, organizationId: course.organizationId, visibility: course.visibility, publicationStatus: course.publicationStatus }, viewer)) {
    return null // unknown or not visible — the same honest 404 a stranger gets
  }

  const topic = await db.academicTopic.findUnique({
    where: { id: parsed.topic },
    select: {
      id: true,
      title: true,
      unitId: true,
      unit: {
        select: {
          id: true,
          title: true,
          paperId: true,
          paper: {
            select: {
              id: true,
              title: true,
              paperCode: true,
              semesterId: true,
              semester: {
                select: {
                  semesterNumber: true,
                  label: true,
                  courseId: true,
                  course: { select: { slug: true, title: true } },
                },
              },
            },
          },
        },
      },
    },
  })
  if (!topic) return null
  // Chain integrity: the node id must match the actual curriculum chain.
  if (topic.unit.id !== parsed.unit || topic.unit.paper.id !== parsed.paper || topic.unit.paper.semester.semesterNumber.toString() !== parsed.semester || topic.unit.paper.semester.course.slug !== parsed.course) {
    return null
  }

  const [stateBundle, bankCount] = await Promise.all([
    loadAcademicLearnerState(guestId, [topic.id]),
    db.academicQuestion.count({ where: { topicId: topic.id, verificationStatus: 'VERIFIED' } }),
  ])

  const persisted = stateBundle.stateByRefId.get(topic.id)
  const state: Omit<GraphTopicStateDTO, 'nodeId' | 'refId' | 'label'> = persisted ?? baseAcademicState(topic, nodeId, bankCount)

  const nextStep = nextStepFor(
    {
      masteryStatus: state.masteryStatus,
      distinctEvidence: state.distinctEvidence,
      revision: null,
      openMistakes: 0,
      repeatGapMistakes: 0,
      refId: topic.id,
    },
    bankCount,
    { diagnostics: false },
  )

  return {
    domain: 'ACADEMIC',
    nodeId,
    topicId: topic.id,
    label: topic.title,
    curriculum: {
      course: { slug: parsed.course, title: topic.unit.paper.semester.course.title },
      semester: { number: topic.unit.paper.semester.semesterNumber, label: topic.unit.paper.semester.label },
      paper: { id: topic.unit.paper.id, title: topic.unit.paper.title, paperCode: topic.unit.paper.paperCode },
      unit: { id: topic.unit.id, title: topic.unit.title },
    },
    mastery: {
      status: state.masteryStatus,
      accuracyPct: state.accuracyPct,
      distinctEvidence: state.distinctEvidence,
      attemptCount: state.attemptCount,
      correctDistinct: state.correctDistinct,
      statusReason: state.statusReason,
      lastActivityAt: state.lastActivityAt,
    },
    revision: null,
    mistakes: {
      total: 0,
      repeatGap: 0,
      recent: [],
      supported: false,
      note: ACADEMIC_MISTAKES_NOTE,
    },
    relatedActions: [], // the next-best-action engine is exam-catalogue scoped today
    verifiedBank: bankCount,
    diagnosticAvailable: false, // the diagnostic route is exam-catalogue scoped
    nextStep,
    generatedAt: now.toISOString(),
  }
}
