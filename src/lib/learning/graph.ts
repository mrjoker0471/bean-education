// ─── Learning Intelligence Graph — pure engine (LEARNING-INTELLIGENCE-FOUNDATION-1) ──
// Domain-qualified node identity, structural CONTAINS edges and evidence-weighted
// aggregation. This module is DB-free so every rule is unit-testable in isolation.
//
// Honesty rules enforced here (see docs/LEARNING-INTELLIGENCE-FOUNDATION-1-AUDIT.md):
//   • Node ids are domain-qualified slug chains — identical ids in separate
//     catalogues cannot collide, and the academic prefix is reserved without use.
//   • The only generated edge kind is CONTAINS, derived from real hierarchy rows.
//     Prerequisite or similarity edges are architecture-reserved and never generated.
//   • Parent nodes carry coverage counters only. Any displayed parent accuracy is
//     evidence-weighted (Σ correctDistinct / Σ evidenceQuestions) — never the mean
//     of topic percentages, and never a parent mastery band.
//   • Dangling references (TopicMastery.topicId is deliberately FK-less) are honest
//     absence: skipped and counted, never fabricated.

import { DIAGNOSTIC_MIN_BANK } from './diagnostics'
// Practice gate for both catalogues — kept in sync with
// src/lib/exam-coverage.ts PRACTICE_MIN_QUESTIONS (both practice-start routes
// enforce the same verified-question minimum). Duplicated here so this module
// stays DB-free and unit-testable in isolation.
const PRACTICE_MIN_QUESTIONS = 4
import type { MasteryStatus } from './dto'
import type {
  AcademicGraphNodeKind,
  GraphBranchNodeDTO,
  GraphCoverageDTO,
  GraphEdgeDTO,
  GraphNextStepDTO,
  GraphTopicNodeDTO,
  GraphTopicStateDTO,
  GraphTreeNodeDTO,
  GraphUnmappedDocumentActivityDTO,
  KnowledgeMapDTO,
} from './graph-dto'

// ─── Domain-qualified node identity ────────────────────────────────────────────

export const EXAM_DOMAIN_PREFIX = 'exam'
export const ACADEMIC_DOMAIN_PREFIX = 'academic'
/** Defence-in-depth: slugs must never carry the node-id separator. */
export const NODE_ID_SEPARATOR = ':'

export interface ExamNodeIdParts {
  exam: string
  stage?: string
  subject?: string
  unit?: string
  topic?: string
}

const SLUG_PATTERN = /^[a-z0-9][a-z0-9-_]*$/

export function isValidSlugSegment(slug: string): boolean {
  return slug.length > 0 && slug.length <= 128 && SLUG_PATTERN.test(slug)
}

/** Build `exam:<exam>[:<stage>[:<subject>[:<unit>[:<topic>]]]]`. */
export function buildExamNodeId(parts: ExamNodeIdParts): string | null {
  const segments = [parts.exam, parts.stage, parts.subject, parts.unit, parts.topic].filter(
    (s): s is string => s !== undefined,
  )
  if (segments.length === 0 || segments.length > 5) return null
  for (const s of segments) if (!isValidSlugSegment(s)) return null
  return [EXAM_DOMAIN_PREFIX, ...segments].join(NODE_ID_SEPARATOR)
}

export interface ParsedExamNodeId {
  exam: string
  stage?: string
  subject?: string
  unit?: string
  topic?: string
}

/** Strict inverse of buildExamNodeId — null for foreign domains or malformed ids. */
export function parseExamNodeId(nodeId: string): ParsedExamNodeId | null {
  const parts = nodeId.split(NODE_ID_SEPARATOR)
  if (parts[0] !== EXAM_DOMAIN_PREFIX || parts.length < 2 || parts.length > 6) return null
  const segments = parts.slice(1)
  for (const s of segments) if (!isValidSlugSegment(s)) return null
  return {
    exam: segments[0],
    stage: segments[1],
    subject: segments[2],
    unit: segments[3],
    topic: segments[4],
  }
}

export type ExamGraphNodeKind = 'EXAM' | 'STAGE' | 'SUBJECT' | 'UNIT' | 'TOPIC'

export const ACADEMIC_KIND_BY_DEPTH: Record<number, AcademicGraphNodeKind> = {
  1: 'ACADEMIC_COURSE',
  2: 'SEMESTER',
  3: 'PAPER',
  4: 'ACADEMIC_UNIT',
  5: 'ACADEMIC_TOPIC',
}

export interface AcademicNodeIdParts {
  course: string // course slug
  semester: string // semester number as a decimal string
  paper: string // AcademicPaper id
  unit: string // AcademicUnit id
  topic: string // AcademicTopic id
}

/**
 * Build `academic:<courseSlug>:<semesterNumber>:<paperId>:<unitId>:<topicId>`.
 * The academic levels below the course carry no slugs (semester is a number;
 * paper/unit/topic are catalogue ids), so those segments are the stable
 * catalogue ids themselves — still domain-qualified and collision-proof.
 */
export function buildAcademicNodeId(parts: AcademicNodeIdParts): string | null {
  const segments = [parts.course, parts.semester, parts.paper, parts.unit, parts.topic]
  for (const s of segments) if (!isValidSlugSegment(s)) return null
  if (!/^\d+$/.test(parts.semester)) return null
  return [ACADEMIC_DOMAIN_PREFIX, ...segments].join(NODE_ID_SEPARATOR)
}

export interface ParsedAcademicNodeId {
  course: string
  semester: string
  paper: string
  unit: string
  topic: string
}

/** Strict inverse of buildAcademicNodeId — null for foreign domains or malformed ids. */
export function parseAcademicNodeId(nodeId: string): ParsedAcademicNodeId | null {
  const parts = nodeId.split(NODE_ID_SEPARATOR)
  if (parts[0] !== ACADEMIC_DOMAIN_PREFIX || parts.length !== 6) return null
  const [course, semester, paper, unit, topic] = parts.slice(1)
  for (const s of [course, semester, paper, unit, topic]) if (!isValidSlugSegment(s)) return null
  if (!/^\d+$/.test(semester)) return null
  return { course, semester, paper, unit, topic }
}

export const EXAM_KIND_BY_DEPTH: Record<number, ExamGraphNodeKind> = {
  1: 'EXAM',
  2: 'STAGE',
  3: 'SUBJECT',
  4: 'UNIT',
  5: 'TOPIC',
}


// ─── CONTAINS edges ─────────────────────────────────────────────────────────────

/** Structural edges from real parent links. No other edge kind exists. */
export function buildContainsEdges(nodes: { nodeId: string; parentNodeId: string | null }[]): GraphEdgeDTO[] {
  const edges: GraphEdgeDTO[] = []
  for (const node of nodes) {
    if (node.parentNodeId) edges.push({ fromNodeId: node.parentNodeId, toNodeId: node.nodeId, kind: 'CONTAINS' })
  }
  edges.sort((a, b) => (a.fromNodeId === b.fromNodeId ? compare(a.toNodeId, b.toNodeId) : compare(a.fromNodeId, b.fromNodeId)))
  return edges
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

// ─── Coverage aggregation (evidence-weighted, never averaged) ───────────────────

interface CoverageInput {
  status: MasteryStatus
  distinctEvidence: number
  correctDistinct: number
}

/**
 * Weighted parent coverage over descendant topics.
 * `truncated` stays false unless the caller explicitly capped the topic set.
 */
export function computeCoverage(states: CoverageInput[], opts: { truncated?: boolean } = {}): GraphCoverageDTO {
  let totalDistinctEvidence = 0
  let totalCorrectDistinct = 0
  let withEvidence = 0
  let insufficient = 0
  let learning = 0
  let developing = 0
  let strong = 0
  let needsRevision = 0

  for (const s of states) {
    if (s.distinctEvidence > 0) {
      withEvidence += 1
      totalDistinctEvidence += s.distinctEvidence
      totalCorrectDistinct += s.correctDistinct
    }
    switch (s.status) {
      case 'NEEDS_REVISION':
        needsRevision += 1
        break
      case 'LEARNING':
        learning += 1
        break
      case 'DEVELOPING':
        developing += 1
        break
      case 'STRONG':
        strong += 1
        break
      case 'INSUFFICIENT_EVIDENCE':
        insufficient += 1
        break
      case 'NOT_ASSESSED':
        break
    }
  }

  return {
    totalTopics: states.length,
    topicsWithEvidence: withEvidence,
    topicsWithoutEvidence: states.length - withEvidence,
    topicsWithInsufficientEvidence: insufficient,
    topicsLearning: learning,
    topicsDeveloping: developing,
    topicsStrong: strong,
    topicsNeedsRevision: needsRevision,
    totalDistinctEvidence,
    weightedAccuracyPct: totalDistinctEvidence > 0 ? Math.round((totalCorrectDistinct / totalDistinctEvidence) * 100) : null,
    truncated: opts.truncated ?? false,
  }
}

// ─── Topic evidence level + deterministic next step ─────────────────────────────

export function evidenceLevelOf(state: Pick<GraphTopicStateDTO, 'distinctEvidence' | 'masteryStatus'>): GraphTopicStateDTO['evidenceLevel'] {
  if (state.distinctEvidence <= 0) return 'NO_EVIDENCE'
  if (state.masteryStatus === 'NOT_ASSESSED' || state.masteryStatus === 'INSUFFICIENT_EVIDENCE') return 'BELOW_BAND_THRESHOLD'
  return 'BANDED'
}

/**
 * Deterministic next step for a topic. Order: due revision first (the ladder is
 * time-sensitive), then repeat mistakes, then the mastery band, then honest
 * availability. Never suggests work the verified bank cannot support.
 */
export interface NextStepOptions {
  /** The exam catalogue has the diagnostic route; the academic one does not. */
  diagnostics?: boolean
  /** Verified questions needed before practice can start (both catalogues: 4). */
  practiceMinBank?: number
}

export function nextStepFor(
  state: Pick<GraphTopicStateDTO, 'masteryStatus' | 'distinctEvidence' | 'revision' | 'openMistakes' | 'repeatGapMistakes' | 'refId'>,
  verifiedBank: number,
  opts: NextStepOptions = {},
): GraphNextStepDTO {
  const diagnostics = opts.diagnostics ?? true
  const practiceMin = opts.practiceMinBank ?? PRACTICE_MIN_QUESTIONS
  const canPractice = verifiedBank >= practiceMin
  const canDiagnose = diagnostics && verifiedBank >= DIAGNOSTIC_MIN_BANK
  const topicHref = `#/topic/${state.refId}`

  if (state.revision && (state.revision.dueState === 'OVERDUE' || state.revision.dueState === 'DUE_TODAY')) {
    return {
      kind: 'REVISE',
      label: state.revision.dueState === 'OVERDUE' ? 'Revise this topic — it is due now' : 'Revise this topic — due today',
      reason: `Spaced revision is ${state.revision.dueState === 'OVERDUE' ? 'overdue' : 'due today'} (next due ${state.revision.nextDueAt ?? 'unknown'}).`,
      href: topicHref,
    }
  }

  if (state.repeatGapMistakes > 0) {
    return {
      kind: 'REVIEW_MISTAKES',
      label: 'Review the mistakes you have repeated here',
      reason: `${state.repeatGapMistakes} repeat-gap mistake${state.repeatGapMistakes === 1 ? '' : 's'} recorded for this topic.`,
      href: topicHref,
    }
  }

  switch (state.masteryStatus) {
    case 'NEEDS_REVISION':
      if (canPractice)
        return { kind: 'PRACTICE', label: 'Rebuild this topic with practice', reason: 'The latest results regressed below the revision line.', href: topicHref }
      break
    case 'LEARNING':
      if (canPractice)
        return { kind: 'PRACTICE', label: 'Practice this topic to strengthen it', reason: 'Accuracy is below the developing line with enough distinct answers to judge.', href: topicHref }
      break
    case 'DEVELOPING':
      if (canPractice)
        return { kind: 'PRACTICE', label: 'Keep practising to reach strong', reason: 'Accuracy sits in the developing band — more distinct answers consolidate it.', href: topicHref }
      break
    case 'STRONG':
      if (canPractice)
        return { kind: 'PRACTICE', label: 'Stay sharp with another practice set', reason: 'Accuracy is strong — periodic practice keeps the band honest.', href: topicHref }
      break
    case 'INSUFFICIENT_EVIDENCE':
      if (canDiagnose)
        return {
          kind: 'DIAGNOSTIC',
          label: 'Run a diagnostic to establish your baseline',
          reason: `Only ${state.distinctEvidence} distinct question${state.distinctEvidence === 1 ? '' : 's'} answered — a diagnostic of at least ${DIAGNOSTIC_MIN_BANK} questions reaches the evidence threshold.`,
          href: topicHref,
        }
      if (canPractice)
        return { kind: 'PRACTICE', label: 'Practice this topic', reason: 'Not enough distinct answers yet, and the verified bank is below the diagnostic minimum.', href: topicHref }
      break
    case 'NOT_ASSESSED':
      if (canDiagnose)
        return {
          kind: 'DIAGNOSTIC',
          label: 'Run a diagnostic to establish your baseline',
          reason: `No evidence yet and ${verifiedBank} verified questions are available — a diagnostic is the honest first step.`,
          href: topicHref,
        }
      if (canPractice)
        return { kind: 'PRACTICE', label: 'Practice this topic', reason: 'No evidence yet; the verified bank is below the diagnostic minimum.', href: topicHref }
      break
  }

  return {
    kind: 'NONE',
    label: verifiedBank > 0 ? 'Not enough verified questions to practise yet' : 'No practice material for this topic yet',
    reason:
      verifiedBank > 0
        ? `Only ${verifiedBank} verified question${verifiedBank === 1 ? '' : 's'} exist here — practice needs at least ${practiceMin}. Nothing is suggested because nothing can be practised yet.`
        : 'The verified question bank for this topic is empty — nothing is suggested because nothing can be practised.',
    href: null,
  }
}

// ─── Tree assembly ──────────────────────────────────────────────────────────────

export interface AssembleTreeInput {
  exam: {
    id: string
    slug: string
    name: string
    syllabusStatus: string
    contentNote: string | null
  }
  stages: { id: string; slug: string; name: string; order: number; examId: string }[]
  subjects: { id: string; slug: string; name: string; order: number; stageId: string }[]
  units: { id: string; slug: string; name: string; order: number; subjectId: string }[]
  topics: { id: string; slug: string; name: string; order: number; unitId: string }[]
  /** Learner state keyed by catalogue Topic.id (only rows that exist). */
  topicStateByRefId: Map<string, Omit<GraphTopicStateDTO, 'nodeId' | 'refId' | 'label'>>
  /** Catalogue truth keyed by Topic.id: count of VERIFIED questions per topic. */
  verifiedBankByRefId?: Map<string, number>
  /** Hard node cap (defensive; seeded exams stay far below). */
  maxNodes?: number
}

export interface AssembleTreeResult {
  tree: GraphBranchNodeDTO | null
  edges: GraphEdgeDTO[]
  skippedMalformedSlugs: number
  unresolvedTopicStateRefs: number
  truncated: boolean
}

function baseState(topic: { id: string; name?: string; title?: string }, nodeId: string, verifiedBank: number): GraphTopicStateDTO {
  return {
    nodeId,
    refId: topic.id,
    label: topic.name ?? topic.title ?? '',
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

/**
 * Assemble the exam subtree with CONTAINS edges and coverage aggregation.
 * Deterministic ordering: real `order` columns first, then name — identical
 * inputs always produce an identical tree. Node ids are pure functions of the
 * slug chain, so edges are collected directly while building bottom-up.
 */
export function assembleExamTree(input: AssembleTreeInput): AssembleTreeResult {
  const maxNodes = input.maxNodes ?? 2000
  let skippedMalformedSlugs = 0
  let nodeCount = 1 // the exam node itself

  const examNodeId = buildExamNodeId({ exam: input.exam.slug })
  if (!examNodeId) {
    return { tree: null, edges: [], skippedMalformedSlugs: 1, unresolvedTopicStateRefs: 0, truncated: false }
  }

  const stages = [...input.stages].sort((a, b) => a.order - b.order || compare(a.name, b.name))
  const subjects = [...input.subjects].sort((a, b) => a.order - b.order || compare(a.name, b.name))
  const units = [...input.units].sort((a, b) => a.order - b.order || compare(a.name, b.name))
  const topics = [...input.topics].sort((a, b) => a.order - b.order || compare(a.name, b.name))

  const subjectById = new Map(subjects.map(s => [s.id, s]))
  const stageById = new Map(stages.map(s => [s.id, s]))

  const unresolvedTopicStateRefs = countUnresolved(input.topicStateByRefId, topics)

  // topics grouped per unit (already globally sorted → per-unit order preserved)
  const topicsByUnit = new Map<string, typeof topics>()
  for (const t of topics) {
    const list = topicsByUnit.get(t.unitId)
    if (list) list.push(t)
    else topicsByUnit.set(t.unitId, [t])
  }

  const edges: GraphEdgeDTO[] = []
  let truncated = false

  interface UnitBuild {
    node: GraphBranchNodeDTO
    states: CoverageInput[]
  }

  const buildUnitNode = (unitId: string, subject: { id: string; slug: string; name: string }, stage: { id: string; slug: string; name: string }): UnitBuild | null => {
    const unit = units.find(u => u.id === unitId)
    if (!unit) return null
    const unitNodeId = buildExamNodeId({ exam: input.exam.slug, stage: stage.slug, subject: subject.slug, unit: unit.slug })
    if (!unitNodeId || !isValidSlugSegment(unit.slug)) {
      skippedMalformedSlugs += 1
      return null
    }
    nodeCount += 1
    const unitTopics = topicsByUnit.get(unitId) ?? []
    const topicNodes: GraphTopicNodeDTO[] = []
    const states: CoverageInput[] = []
    let unitTruncated = false
    for (const topic of unitTopics) {
      if (nodeCount >= maxNodes) {
        unitTruncated = true
        truncated = true
        break
      }
      const topicNodeId = buildExamNodeId({
        exam: input.exam.slug,
        stage: stage.slug,
        subject: subject.slug,
        unit: unit.slug,
        topic: topic.slug,
      })
      if (!topicNodeId || !isValidSlugSegment(topic.slug)) {
        skippedMalformedSlugs += 1
        continue
      }
      nodeCount += 1
      const persisted = input.topicStateByRefId.get(topic.id)
      const bank = input.verifiedBankByRefId?.get(topic.id) ?? 0
      const state: GraphTopicStateDTO = persisted
        ? { ...persisted, nodeId: topicNodeId, refId: topic.id, label: topic.name }
        : baseState(topic, topicNodeId, bank)
      states.push({ status: state.masteryStatus, distinctEvidence: state.distinctEvidence, correctDistinct: state.correctDistinct })
      topicNodes.push({ nodeType: 'TOPIC', nodeId: topicNodeId, kind: 'TOPIC', refId: topic.id, label: topic.name, state })
      edges.push({ fromNodeId: unitNodeId, toNodeId: topicNodeId, kind: 'CONTAINS' })
    }
    const node: GraphBranchNodeDTO = {
      nodeType: 'BRANCH',
      nodeId: unitNodeId,
      kind: 'UNIT',
      refId: unit.id,
      label: unit.name,
      curriculumHref: null,
      coverage: computeCoverage(states, { truncated: unitTruncated }),
      children: topicNodes,
    }
    return { node, states }
  }

  interface SubjectBuild {
    node: GraphBranchNodeDTO
    states: CoverageInput[]
  }

  const stageNodes = new Map<string, GraphBranchNodeDTO>()
  const stageStates = new Map<string, CoverageInput[]>()

  for (const stage of stages) {
    if (!isValidSlugSegment(stage.slug)) {
      skippedMalformedSlugs += 1
      continue
    }
    const stageNodeId = buildExamNodeId({ exam: input.exam.slug, stage: stage.slug })
    if (!stageNodeId) {
      skippedMalformedSlugs += 1
      continue
    }
    nodeCount += 1
    const stageSubjects = subjects.filter(s => s.stageId === stage.id)
    const children: GraphBranchNodeDTO[] = []
    const allStates: CoverageInput[] = []

    for (const subject of stageSubjects) {
      if (!isValidSlugSegment(subject.slug)) {
        skippedMalformedSlugs += 1
        continue
      }
      const subjectNodeId = buildExamNodeId({ exam: input.exam.slug, stage: stage.slug, subject: subject.slug })
      if (!subjectNodeId) {
        skippedMalformedSlugs += 1
        continue
      }
      nodeCount += 1
      const subjectUnits = units.filter(u => u.subjectId === subject.id)
      const subjectChildren: GraphBranchNodeDTO[] = []
      const subjectStates: CoverageInput[] = []

      for (const unit of subjectUnits) {
        const built = buildUnitNode(unit.id, subject, stage)
        if (!built) continue
        subjectChildren.push(built.node)
        subjectStates.push(...built.states)
        edges.push({ fromNodeId: subjectNodeId, toNodeId: built.node.nodeId, kind: 'CONTAINS' })
      }

      const subjectNode: GraphBranchNodeDTO = {
        nodeType: 'BRANCH',
        nodeId: subjectNodeId,
        kind: 'SUBJECT',
        refId: subject.id,
        label: subject.name,
        curriculumHref: null,
        coverage: computeCoverage(subjectStates),
        children: subjectChildren,
      }
      children.push(subjectNode)
      allStates.push(...subjectStates)
      edges.push({ fromNodeId: stageNodeId, toNodeId: subjectNodeId, kind: 'CONTAINS' })
    }

    const stageNode: GraphBranchNodeDTO = {
      nodeType: 'BRANCH',
      nodeId: stageNodeId,
      kind: 'STAGE',
      refId: stage.id,
      label: stage.name,
      curriculumHref: null,
      coverage: computeCoverage(allStates),
      children,
    }
    stageNodes.set(stage.id, stageNode)
    stageStates.set(stage.id, allStates)
    edges.push({ fromNodeId: examNodeId, toNodeId: stageNodeId, kind: 'CONTAINS' })
  }

  const examStates: CoverageInput[] = []
  for (const stage of stages) examStates.push(...(stageStates.get(stage.id) ?? []))

  const examNode: GraphBranchNodeDTO = {
    nodeType: 'BRANCH',
    nodeId: examNodeId,
    kind: 'EXAM',
    refId: input.exam.id,
    label: input.exam.name,
    curriculumHref: null,
    coverage: computeCoverage(examStates, { truncated }),
    children: stages.map(s => stageNodes.get(s.id)).filter((c): c is GraphBranchNodeDTO => Boolean(c)),
  }

  edges.sort((a, b) => (a.fromNodeId === b.fromNodeId ? compare(a.toNodeId, b.toNodeId) : compare(a.fromNodeId, b.fromNodeId)))
  return { tree: examNode, edges, skippedMalformedSlugs, unresolvedTopicStateRefs, truncated }
}

/** Mastery rows whose topicId no longer exists in the catalogue — honest absence. */
function countUnresolved(topicStateByRefId: Map<string, unknown>, topics: { id: string }[]): number {
  const known = new Set(topics.map(t => t.id))
  let unresolved = 0
  for (const refId of topicStateByRefId.keys()) if (!known.has(refId)) unresolved += 1
  return unresolved
}

// ─── Unmapped document activity shaping ─────────────────────────────────────────

export const UNMAPPED_DOCUMENT_PROVENANCE =
  'RIISHE document test label — a free-text label from your own uploaded documents, not a curriculum concept.'

export function shapeUnmappedDocumentActivity(
  raw: { label: string; attemptCount: number; correctCount: number; lastActivityAt: string | null }[],
  max = 8,
): GraphUnmappedDocumentActivityDTO[] {
  return [...raw]
    .sort((a, b) => b.attemptCount - a.attemptCount || compare(a.label, b.label))
    .slice(0, max)
    .map(r => ({
      label: r.label,
      attemptCount: r.attemptCount,
      correctCount: r.correctCount,
      lastActivityAt: r.lastActivityAt,
      provenance: UNMAPPED_DOCUMENT_PROVENANCE,
    }))
}

// ─── Shared semantics copy (single source of truth for API + UI) ────────────────

export const GRAPH_SEMANTICS: KnowledgeMapDTO['semantics'] = {
  edges: 'CONTAINS edges only — they record what the published curriculum actually contains. No prerequisite or similarity edges are generated because the catalogue does not carry them.',
  masterySource: 'Mastery states are the existing Phase 3B rows (distinct answered questions, latest answer wins, 5-question threshold). The graph never recomputes or overrides them.',
  parentAggregation: 'Parent numbers are coverage counters. The only parent percentage is evidence-weighted (total correct / total distinct answers) — never the average of topic percentages — and parents never receive a mastery band.',
  documentLabels: 'Document-derived topic labels are shown separately with provenance. They are never merged into curriculum concepts and never establish mastery.',
}

// ─── Academic tree assembly (LEARNING-INTELLIGENCE-FOUNDATION-1) ───────────────

export interface AssembleAcademicTreeInput {
  course: { id: string; slug: string; title: string }
  semesters: { id: string; semesterNumber: number; label: string | null }[]
  papers: { id: string; semesterId: string; title: string; paperCode: string | null; order: number }[]
  units: { id: string; paperId: string; title: string; order: number }[]
  topics: { id: string; title: string; order: number; unitId: string }[]
  topicStateByRefId: Map<string, Omit<GraphTopicStateDTO, 'nodeId' | 'refId' | 'label'>>
  verifiedBankByRefId?: Map<string, number>
  maxNodes?: number
}

/**
 * Assemble the academic course subtree. Same honesty rules as the exam tree:
 * CONTAINS-only edges, evidence-weighted coverage, no parent band, honest
 * NOT_ASSESSED for untouched topics, dangling references counted, deterministic
 * ordering (semesterNumber / order columns, then title).
 */
export function assembleAcademicTree(input: AssembleAcademicTreeInput): AssembleTreeResult {
  const maxNodes = input.maxNodes ?? 2000
  let skippedMalformedSlugs = 0
  let nodeCount = 1

  const courseNodeId = buildAcademicNodeId({
    course: input.course.slug,
    semester: '0', // placeholder — replaced per semester below
    paper: '0',
    unit: '0',
    topic: '0',
  })
  // The course node id is the two-segment prefix; build it directly.
  const courseIdSegment = input.course.slug
  const rootId = isValidSlugSegment(courseIdSegment) ? `${ACADEMIC_DOMAIN_PREFIX}:${courseIdSegment}` : null
  void courseNodeId
  if (!rootId) {
    return { tree: null, edges: [], skippedMalformedSlugs: 1, unresolvedTopicStateRefs: 0, truncated: false }
  }

  const semesters = [...input.semesters].sort((a, b) => a.semesterNumber - b.semesterNumber)
  const papers = [...input.papers].sort((a, b) => a.order - b.order || compare(a.title, b.title))
  const units = [...input.units].sort((a, b) => a.order - b.order || compare(a.title, b.title))
  const topics = [...input.topics].sort((a, b) => a.order - b.order || compare(a.title, b.title))

  const unresolvedTopicStateRefs = countUnresolved(input.topicStateByRefId, topics)

  const edges: GraphEdgeDTO[] = []
  let truncated = false

  const paperBySemester = new Map<string, typeof papers>()
  for (const p of papers) {
    const list = paperBySemester.get(p.semesterId)
    if (list) list.push(p)
    else paperBySemester.set(p.semesterId, [p])
  }
  const unitByPaper = new Map<string, typeof units>()
  for (const u of units) {
    const list = unitByPaper.get(u.paperId)
    if (list) list.push(u)
    else unitByPaper.set(u.paperId, [u])
  }
  const topicsByUnit = new Map<string, typeof topics>()
  for (const t of topics) {
    const list = topicsByUnit.get(t.unitId)
    if (list) list.push(t)
    else topicsByUnit.set(t.unitId, [t])
  }

  const semesterNodes: GraphBranchNodeDTO[] = []
  const courseStates: CoverageInput[] = []

  for (const semester of semesters) {
    const semesterNodePrefix = `${rootId}:${semester.semesterNumber}`
    const children: GraphBranchNodeDTO[] = []
    const semesterStates: CoverageInput[] = []

    for (const paper of paperBySemester.get(semester.id) ?? []) {
      const paperPrefix = `${semesterNodePrefix}:${paper.id}`
      if (!isValidSlugSegment(paper.id)) {
        skippedMalformedSlugs += 1
        continue
      }
      nodeCount += 1
      const paperChildren: GraphBranchNodeDTO[] = []
      const paperStates: CoverageInput[] = []

      for (const unit of unitByPaper.get(paper.id) ?? []) {
        const unitPrefix = `${paperPrefix}:${unit.id}`
        if (!isValidSlugSegment(unit.id)) {
          skippedMalformedSlugs += 1
          continue
        }
        nodeCount += 1
        const topicNodes: GraphTopicNodeDTO[] = []
        const unitStates: CoverageInput[] = []
        let unitTruncated = false

        for (const topic of topicsByUnit.get(unit.id) ?? []) {
          if (nodeCount >= maxNodes) {
            unitTruncated = true
            truncated = true
            break
          }
          const topicNodeId = `${unitPrefix}:${topic.id}`
          if (!isValidSlugSegment(topic.id)) {
            skippedMalformedSlugs += 1
            continue
          }
          nodeCount += 1
          const persisted = input.topicStateByRefId.get(topic.id)
          const bank = input.verifiedBankByRefId?.get(topic.id) ?? 0
          const state: GraphTopicStateDTO = persisted
            ? { ...persisted, nodeId: topicNodeId, refId: topic.id, label: topic.title }
            : baseState(topic, topicNodeId, bank)
          unitStates.push({ status: state.masteryStatus, distinctEvidence: state.distinctEvidence, correctDistinct: state.correctDistinct })
          topicNodes.push({ nodeType: 'TOPIC', nodeId: topicNodeId, kind: 'ACADEMIC_TOPIC', refId: topic.id, label: topic.title, state })
          edges.push({ fromNodeId: unitPrefix, toNodeId: topicNodeId, kind: 'CONTAINS' })
        }

        const unitNode: GraphBranchNodeDTO = {
          nodeType: 'BRANCH',
          nodeId: unitPrefix,
          kind: 'ACADEMIC_UNIT',
          refId: unit.id,
          label: unit.title,
          curriculumHref: null,
          coverage: computeCoverage(unitStates, { truncated: unitTruncated }),
          children: topicNodes,
        }
        paperChildren.push(unitNode)
        paperStates.push(...unitStates)
        edges.push({ fromNodeId: paperPrefix, toNodeId: unitPrefix, kind: 'CONTAINS' })
      }

      const paperNode: GraphBranchNodeDTO = {
        nodeType: 'BRANCH',
        nodeId: paperPrefix,
        kind: 'PAPER',
        refId: paper.id,
        label: paper.paperCode ? `${paper.title} (${paper.paperCode})` : paper.title,
        curriculumHref: null,
        coverage: computeCoverage(paperStates),
        children: paperChildren,
      }
      children.push(paperNode)
      semesterStates.push(...paperStates)
      edges.push({ fromNodeId: semesterNodePrefix, toNodeId: paperPrefix, kind: 'CONTAINS' })
    }

    const semesterNode: GraphBranchNodeDTO = {
      nodeType: 'BRANCH',
      nodeId: semesterNodePrefix,
      kind: 'SEMESTER',
      refId: semester.id,
      label: semester.label ?? `Semester ${semester.semesterNumber}`,
      curriculumHref: null,
      coverage: computeCoverage(semesterStates),
      children,
    }
    semesterNodes.push(semesterNode)
    courseStates.push(...semesterStates)
    edges.push({ fromNodeId: rootId, toNodeId: semesterNodePrefix, kind: 'CONTAINS' })
  }

  const courseNode: GraphBranchNodeDTO = {
    nodeType: 'BRANCH',
    nodeId: rootId,
    kind: 'ACADEMIC_COURSE',
    refId: input.course.id,
    label: input.course.title,
    curriculumHref: null,
    coverage: computeCoverage(courseStates, { truncated }),
    children: semesterNodes,
  }

  edges.sort((a, b) => (a.fromNodeId === b.fromNodeId ? compare(a.toNodeId, b.toNodeId) : compare(a.fromNodeId, b.fromNodeId)))
  return { tree: courseNode, edges, skippedMalformedSlugs, unresolvedTopicStateRefs, truncated }
}
