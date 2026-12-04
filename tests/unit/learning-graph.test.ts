import { describe, it, expect } from 'bun:test'

// ─── Learning Intelligence Graph — pure engine proofs ─────────────────────────
// No DB: every identity, edge, aggregation and next-step rule of the graph is
// unit-tested here against explicit fixtures. The honesty rules are pinned:
// domain-qualified ids that cannot collide across catalogues, CONTAINS-only
// edges (no invented prerequisites), evidence-weighted parent math (never an
// average of topic percentages), no parent mastery band, honest absence for
// topics without records, and deterministic next steps that never suggest work
// the verified bank cannot support.

import {
  buildExamNodeId,
  parseExamNodeId,
  buildAcademicNodeId,
  parseAcademicNodeId,
  isValidSlugSegment,
  buildContainsEdges,
  computeCoverage,
  nextStepFor,
  assembleExamTree,
  assembleAcademicTree,
  shapeUnmappedDocumentActivity,
  UNMAPPED_DOCUMENT_PROVENANCE,
  GRAPH_SEMANTICS,
  EXAM_DOMAIN_PREFIX,
} from '@/lib/learning/graph'
import type { GraphTopicStateDTO } from '@/lib/learning/graph-dto'

// ─── Fixture: one exam, two stages, three subjects, four units, six topics ────

const EXAM = { id: 'ex-1', slug: 'qa-exam', name: 'QA Exam', syllabusStatus: 'PARTIAL', contentNote: 'fixture only' }

const STAGES = [
  { id: 'st-1', slug: 'foundation', name: 'Foundation', order: 1, examId: 'ex-1' },
  { id: 'st-2', slug: 'advanced', name: 'Advanced', order: 2, examId: 'ex-1' },
]

const SUBJECTS = [
  { id: 'su-1', slug: 'mathematics', name: 'Mathematics', order: 1, stageId: 'st-1' },
  { id: 'su-2', slug: 'physics', name: 'Physics', order: 2, stageId: 'st-1' },
  { id: 'su-3', slug: 'chemistry', name: 'Chemistry', order: 1, stageId: 'st-2' },
]

const UNITS = [
  { id: 'un-1', slug: 'algebra', name: 'Algebra', order: 1, subjectId: 'su-1' },
  { id: 'un-2', slug: 'geometry', name: 'Geometry', order: 2, subjectId: 'su-1' },
  { id: 'un-3', slug: 'mechanics', name: 'Mechanics', order: 1, subjectId: 'su-2' },
  { id: 'un-4', slug: 'organic', name: 'Organic', order: 1, subjectId: 'su-3' },
]

const TOPICS = [
  { id: 'to-1', slug: 'linear-equations', name: 'Linear equations', order: 1, unitId: 'un-1' },
  { id: 'to-2', slug: 'quadratic', name: 'Quadratic equations', order: 2, unitId: 'un-1' },
  { id: 'to-3', slug: 'circles', name: 'Circles', order: 1, unitId: 'un-2' },
  { id: 'to-4', slug: 'kinematics', name: 'Kinematics', order: 1, unitId: 'un-3' },
  { id: 'to-5', slug: 'newton-laws', name: "Newton's laws", order: 2, unitId: 'un-3' },
  { id: 'to-6', slug: 'isomers', name: 'Isomers', order: 1, unitId: 'un-4' },
]

function state(overrides: Partial<GraphTopicStateDTO> & { refId: string }): Omit<GraphTopicStateDTO, 'nodeId' | 'refId' | 'label'> {
  const { refId: _refId, ...rest } = {
    masteryStatus: 'NOT_ASSESSED' as const,
    accuracyPct: null,
    distinctEvidence: 0,
    attemptCount: 0,
    correctDistinct: 0,
    statusReason: null,
    lastActivityAt: null,
    revision: null,
    openMistakes: 0,
    repeatGapMistakes: 0,
    verifiedBank: 6,
    evidenceLevel: 'NO_EVIDENCE' as const,
    ...overrides,
  }
  return rest
}

function buildTree(
  topicStates: Map<string, Omit<GraphTopicStateDTO, 'nodeId' | 'refId' | 'label'>> = new Map(),
  opts: { maxNodes?: number; units?: typeof UNITS; topics?: typeof TOPICS } = {},
) {
  return assembleExamTree({
    exam: EXAM,
    stages: STAGES,
    subjects: SUBJECTS,
    units: opts.units ?? UNITS,
    topics: opts.topics ?? TOPICS,
    topicStateByRefId: topicStates,
    maxNodes: opts.maxNodes,
  })
}

// ─── Node identity ──────────────────────────────────────────────────────────────

describe('domain-qualified node identity', () => {
  it('round-trips the full exam chain', () => {
    const id = buildExamNodeId({ exam: 'qa-exam', stage: 'foundation', subject: 'mathematics', unit: 'algebra', topic: 'linear-equations' })
    expect(id).toBe('exam:qa-exam:foundation:mathematics:algebra:linear-equations')
    const parsed = parseExamNodeId(id!)
    expect(parsed).toEqual({ exam: 'qa-exam', stage: 'foundation', subject: 'mathematics', unit: 'algebra', topic: 'linear-equations' })
  })

  it('builds every prefix depth', () => {
    expect(buildExamNodeId({ exam: 'x' })).toBe('exam:x')
    expect(buildExamNodeId({ exam: 'x', stage: 'a' })).toBe('exam:x:a')
    expect(buildExamNodeId({ exam: 'x', stage: 'a', subject: 'b' })).toBe('exam:x:a:b')
    expect(buildExamNodeId({ exam: 'x', stage: 'a', subject: 'b', unit: 'c' })).toBe('exam:x:a:b:c')
  })

  it('rejects foreign domains and malformed ids', () => {
    expect(parseExamNodeId('academic:somewhere')).toBeNull()
    expect(parseExamNodeId('other:x')).toBeNull()
    expect(parseExamNodeId('exam')).toBeNull()
    expect(parseExamNodeId('exam:a:b:c:d:e:f')).toBeNull() // six segments = too deep
    expect(parseExamNodeId('exam:Bad Slug')).toBeNull()
    expect(buildExamNodeId({ exam: 'has space' })).toBeNull()
    expect(buildExamNodeId({ exam: 'UPPER' })).toBeNull()
    expect(buildExamNodeId({ exam: 'a:b' })).toBeNull()
    expect(isValidSlugSegment('ok-slug_1')).toBe(true)
    expect(isValidSlugSegment('')).toBe(false)
  })

  it('makes identical ids across catalogues structurally impossible', () => {
    // Even if a future academic catalogue contained a course literally named
    // 'exam', its nodes would carry the academic: prefix — collision impossible.
    const examNode = buildExamNodeId({ exam: 'exam' })
    expect(examNode).toBe('exam:exam')
    expect(parseExamNodeId(examNode!)!.exam).toBe('exam')
    expect(EXAM_DOMAIN_PREFIX).toBe('exam')
    // The academic prefix is reserved (no builder function exists for it yet).
    expect(parseExamNodeId('academic:exam')).toBeNull()
  })

  it('two same-named topics under different units never share a node id', () => {
    const idA = buildExamNodeId({ exam: 'qa-exam', stage: 'foundation', subject: 'mathematics', unit: 'geometry', topic: 'circles' })
    const idB = buildExamNodeId({ exam: 'qa-exam', stage: 'foundation', subject: 'physics', unit: 'trig', topic: 'circles' })
    expect(idA).not.toBe(idB)
  })
})

// ─── CONTAINS edges ─────────────────────────────────────────────────────────────

describe('structural CONTAINS edges', () => {
  it('generates exactly one CONTAINS edge per parented node and nothing else', () => {
    const result = buildTree()
    expect(result.tree).not.toBeNull()
    // 2 stages + 3 subjects + 4 units + 6 topics = 15 non-root nodes
    expect(result.edges.length).toBe(15)
    expect(result.edges.every(e => e.kind === 'CONTAINS')).toBe(true)
    const stageEdges = result.edges.filter(e => e.fromNodeId === 'exam:qa-exam')
    expect(stageEdges.map(e => e.toNodeId).sort()).toEqual(['exam:qa-exam:advanced', 'exam:qa-exam:foundation'])
    const topicEdges = result.edges.filter(e => e.toNodeId.endsWith(':linear-equations'))
    expect(topicEdges).toEqual([
      { fromNodeId: 'exam:qa-exam:foundation:mathematics:algebra', toNodeId: 'exam:qa-exam:foundation:mathematics:algebra:linear-equations', kind: 'CONTAINS' },
    ])
  })

  it('the edge vocabulary carries no prerequisite or similarity edges', () => {
    const result = buildTree()
    const kinds = new Set(result.edges.map(e => e.kind))
    expect([...kinds]).toEqual(['CONTAINS'])
  })

  it('edges are deterministically ordered', () => {
    const a = buildTree()
    const b = buildTree()
    expect(a.edges).toEqual(b.edges)
  })
})

// ─── Tree assembly ──────────────────────────────────────────────────────────────

describe('tree assembly', () => {
  it('builds the full hierarchy with deterministic ordering', () => {
    const { tree } = buildTree()
    expect(tree!.label).toBe('QA Exam')
    expect(tree!.children.map(c => c.label)).toEqual(['Foundation', 'Advanced'])
    const foundation = tree!.children[0] as GraphBranchNodeDTO
    expect(foundation.children.map(c => c.label)).toEqual(['Mathematics', 'Physics'])
    const mathematics = foundation.children[0] as GraphBranchNodeDTO
    expect(mathematics.children.map(c => c.label)).toEqual(['Algebra', 'Geometry'])
    const algebra = mathematics.children[0] as GraphBranchNodeDTO
    expect(algebra.children.map(c => c.label)).toEqual(['Linear equations', 'Quadratic equations'])
  })

  it('attaches learner state to topics and honest NOT_ASSESSED to untouched ones', () => {
    const states = new Map([
      ['to-1', state({ refId: 'to-1', masteryStatus: 'INSUFFICIENT_EVIDENCE', distinctEvidence: 4, correctDistinct: 3, accuracyPct: 75, evidenceLevel: 'BELOW_BAND_THRESHOLD' })],
    ])
    const { tree } = buildTree(states)
    const foundation = tree!.children[0] as GraphBranchNodeDTO
    const mathematics = foundation.children[0] as GraphBranchNodeDTO
    const algebra = mathematics.children[0] as GraphBranchNodeDTO
    const [linear, quadratic] = algebra.children
    expect(linear.nodeType).toBe('TOPIC')
    expect((linear as GraphTopicNodeDTO).state.masteryStatus).toBe('INSUFFICIENT_EVIDENCE')
    expect((linear as GraphTopicNodeDTO).state.distinctEvidence).toBe(4)
    expect((quadratic as GraphTopicNodeDTO).state.masteryStatus).toBe('NOT_ASSESSED')
    expect((quadratic as GraphTopicNodeDTO).state.evidenceLevel).toBe('NO_EVIDENCE')
  })

  it('counts dangling learner references as honest absence (never fabricated topics)', () => {
    const states = new Map([
      ['ghost-topic', state({ refId: 'ghost-topic', masteryStatus: 'LEARNING', distinctEvidence: 7, correctDistinct: 4, evidenceLevel: 'BANDED' })],
    ])
    const result = buildTree(states)
    expect(result.unresolvedTopicStateRefs).toBe(1)
    // The tree contains only the six real catalogue topics.
    const countTopics = (n: ReturnType<typeof buildTree>['tree']): number =>
      n ? (n.nodeType === 'TOPIC' ? 1 : n.children.reduce((s, c) => s + countTopics(c), 0)) : 0
    expect(countTopics(result.tree)).toBe(6)
  })

  it('skips malformed slugs and reports them', () => {
    const badTopics = [...TOPICS, { id: 'to-bad', slug: 'bad:slug', name: 'Bad', order: 9, unitId: 'un-1' }]
    const result = buildTree(new Map(), { topics: badTopics })
    expect(result.skippedMalformedSlugs).toBe(1)
    const badTopics2 = [...TOPICS, { id: 'to-bad2', slug: 'BadSlug', name: 'Bad2', order: 9, unitId: 'un-1' }]
    expect(buildTree(new Map(), { topics: badTopics2 }).skippedMalformedSlugs).toBe(1)
  })

  it('honours the defensive node cap and flags truncation honestly', () => {
    const result = buildTree(new Map(), { maxNodes: 4 })
    expect(result.truncated).toBe(true)
    // The cap gates topic addition: all 10 branch nodes build, zero topics fit.
    const countNodes = (n: ReturnType<typeof buildTree>['tree']): number => (n ? 1 + (n.nodeType === 'BRANCH' ? n.children.reduce((s, c) => s + countNodes(c), 0) : 0) : 0)
    expect(countNodes(result.tree)).toBe(10)
    const countTopics = (n: ReturnType<typeof buildTree>['tree']): number => (n ? (n.nodeType === 'TOPIC' ? 1 : n.children.reduce((s, c) => s + countTopics(c), 0)) : 0)
    expect(countTopics(result.tree)).toBe(0)
    expect(result.tree!.coverage.truncated).toBe(true)
  })

  it('is fully deterministic for identical inputs', () => {
    const states = new Map([['to-1', state({ refId: 'to-1', masteryStatus: 'STRONG', distinctEvidence: 9, correctDistinct: 8, accuracyPct: 89, evidenceLevel: 'BANDED' })]])
    expect(buildTree(states)).toEqual(buildTree(states))
  })
})

// ─── Coverage aggregation ───────────────────────────────────────────────────────

describe('evidence-weighted coverage aggregation', () => {
  it('weights by real evidence counts and never averages percentages', () => {
    // Topic A: 4/5 distinct correct (80%); Topic B: 9/10 (90%).
    // Weighted: 13/15 = 86.67 → 87. A naive average would be 85.
    const coverage = computeCoverage([
      { status: 'STRONG', distinctEvidence: 5, correctDistinct: 4 },
      { status: 'STRONG', distinctEvidence: 10, correctDistinct: 9 },
    ])
    expect(coverage.weightedAccuracyPct).toBe(87)
    expect(coverage.weightedAccuracyPct).not.toBe(85)
    expect(coverage.totalDistinctEvidence).toBe(15)
    expect(coverage.topicsStrong).toBe(2)
  })

  it('counts INSUFFICIENT_EVIDENCE topics as evidence-holding, not empty', () => {
    const coverage = computeCoverage([
      { status: 'INSUFFICIENT_EVIDENCE', distinctEvidence: 3, correctDistinct: 1 },
      { status: 'NOT_ASSESSED', distinctEvidence: 0, correctDistinct: 0 },
    ])
    expect(coverage.totalTopics).toBe(2)
    expect(coverage.topicsWithEvidence).toBe(1)
    expect(coverage.topicsWithoutEvidence).toBe(1)
    expect(coverage.topicsWithInsufficientEvidence).toBe(1)
    expect(coverage.weightedAccuracyPct).toBe(33)
  })

  it('returns null weighted accuracy — not a fabricated zero — for untouched curricula', () => {
    const coverage = computeCoverage([])
    expect(coverage.totalTopics).toBe(0)
    expect(coverage.topicsWithEvidence).toBe(0)
    expect(coverage.weightedAccuracyPct).toBeNull()
    expect(coverage.truncated).toBe(false)
  })

  it('aggregates all status counters exactly', () => {
    const coverage = computeCoverage([
      { status: 'STRONG', distinctEvidence: 8, correctDistinct: 8 },
      { status: 'DEVELOPING', distinctEvidence: 7, correctDistinct: 5 },
      { status: 'LEARNING', distinctEvidence: 6, correctDistinct: 2 },
      { status: 'NEEDS_REVISION', distinctEvidence: 5, correctDistinct: 1 },
      { status: 'INSUFFICIENT_EVIDENCE', distinctEvidence: 2, correctDistinct: 2 },
      { status: 'NOT_ASSESSED', distinctEvidence: 0, correctDistinct: 0 },
    ])
    expect(coverage.topicsStrong).toBe(1)
    expect(coverage.topicsDeveloping).toBe(1)
    expect(coverage.topicsLearning).toBe(1)
    expect(coverage.topicsNeedsRevision).toBe(1)
    expect(coverage.topicsWithInsufficientEvidence).toBe(1)
    expect(coverage.topicsWithEvidence).toBe(5)
    expect(coverage.topicsWithoutEvidence).toBe(1)
    expect(coverage.totalDistinctEvidence).toBe(28)
    expect(coverage.weightedAccuracyPct).toBe(Math.round((18 / 28) * 100))
  })

  it('branch nodes carry coverage only — no mastery band exists to average', () => {
    const { tree } = buildTree(
      new Map([['to-1', state({ refId: 'to-1', masteryStatus: 'STRONG', distinctEvidence: 9, correctDistinct: 9, accuracyPct: 100, evidenceLevel: 'BANDED' })]]),
    )
    const foundation = tree!.children[0] as GraphBranchNodeDTO
    // Type-level guarantee: GraphBranchNodeDTO has no status/band field.
    expect(Object.keys(foundation).sort()).toEqual(['children', 'coverage', 'curriculumHref', 'kind', 'label', 'nodeId', 'nodeType', 'refId'])
  })
})

// ─── Next-step determinism ──────────────────────────────────────────────────────

describe('deterministic next steps', () => {
  const base = { refId: 'to-1', openMistakes: 0, repeatGapMistakes: 0, revision: null }

  it('prioritises a due revision above everything else', () => {
    const step = nextStepFor(
      { ...base, masteryStatus: 'STRONG', distinctEvidence: 10, revision: { dueState: 'OVERDUE', nextDueAt: '2026-12-01T00:00:00.000Z', intervalDays: 7, repetitions: 2, lapses: 0, lastOutcome: 'SUCCESS', misconceptionFlag: false } },
      10,
    )
    expect(step.kind).toBe('REVISE')
    expect(step.href).toBe('#/topic/to-1')
    expect(step.reason).toContain('overdue')
  })

  it('surfaces repeated mistakes before band-based advice', () => {
    const step = nextStepFor({ ...base, masteryStatus: 'STRONG', distinctEvidence: 10, repeatGapMistakes: 2 }, 10)
    expect(step.kind).toBe('REVIEW_MISTAKES')
    expect(step.reason).toContain('2 repeat-gap')
  })

  it('maps mastery bands to honest practice advice', () => {
    expect(nextStepFor({ ...base, masteryStatus: 'NEEDS_REVISION', distinctEvidence: 6 }, 4).kind).toBe('PRACTICE')
    expect(nextStepFor({ ...base, masteryStatus: 'NEEDS_REVISION', distinctEvidence: 6 }, 4).reason).toContain('regressed')
    expect(nextStepFor({ ...base, masteryStatus: 'LEARNING', distinctEvidence: 6 }, 4).kind).toBe('PRACTICE')
    expect(nextStepFor({ ...base, masteryStatus: 'STRONG', distinctEvidence: 6 }, 4).kind).toBe('PRACTICE')
  })

  it('gates practice on the real minimum verified bank (both catalogues need 4)', () => {
    const learning = { ...base, masteryStatus: 'LEARNING' as const, distinctEvidence: 6 }
    expect(nextStepFor(learning, 3).kind).toBe('NONE')
    expect(nextStepFor(learning, 3).reason).toContain('at least 4')
    expect(nextStepFor(learning, 4).kind).toBe('PRACTICE')
  })

  it('the academic domain gets practice advice but never a diagnostic', () => {
    const untouched = { ...base, masteryStatus: 'NOT_ASSESSED' as const, distinctEvidence: 0 }
    const academicOpts = { diagnostics: false } as const
    expect(nextStepFor(untouched, 8, academicOpts).kind).toBe('PRACTICE')
    expect(nextStepFor(untouched, 8, academicOpts).kind).not.toBe('DIAGNOSTIC')
    const thin = { ...base, masteryStatus: 'INSUFFICIENT_EVIDENCE' as const, distinctEvidence: 3 }
    expect(nextStepFor(thin, 6, academicOpts).kind).toBe('PRACTICE')
    expect(nextStepFor(thin, 3, academicOpts).kind).toBe('NONE')
  })

  it('recommends a diagnostic only when the verified bank supports it', () => {
    const thin = { ...base, masteryStatus: 'INSUFFICIENT_EVIDENCE' as const, distinctEvidence: 3 }
    expect(nextStepFor(thin, 6).kind).toBe('DIAGNOSTIC')
    expect(nextStepFor(thin, 6).reason).toContain('evidence threshold')
    expect(nextStepFor(thin, 5).kind).toBe('PRACTICE') // bank below the diagnostic minimum
    const untouched = { ...base, masteryStatus: 'NOT_ASSESSED' as const, distinctEvidence: 0 }
    expect(nextStepFor(untouched, 8).kind).toBe('DIAGNOSTIC')
    expect(nextStepFor(untouched, 8).reason).toContain('honest first step')
  })

  it('suggests nothing when nothing honest can be suggested', () => {
    const step = nextStepFor({ ...base, masteryStatus: 'NOT_ASSESSED', distinctEvidence: 0 }, 0)
    expect(step.kind).toBe('NONE')
    expect(step.href).toBeNull()
    expect(step.reason).toContain('bank')
  })
})

// ─── Academic node identity + tree assembly ────────────────────────────────────

const ACADEMIC_CATALOGUE = {
  course: { id: 'ac-1', slug: 'intro-computer-science', title: 'Intro to Computer Science' },
  semesters: [
    { id: 'asem-1', semesterNumber: 1, label: 'Odd Semester 2025' },
    { id: 'asem-2', semesterNumber: 2, label: null },
  ],
  papers: [
    { id: 'apap-1', semesterId: 'asem-1', title: 'Data Structures', paperCode: 'CS201', order: 1 },
    { id: 'apap-2', semesterId: 'asem-2', title: 'Algorithms', paperCode: null, order: 1 },
  ],
  units: [
    { id: 'aun-1', paperId: 'apap-1', title: 'Linear structures', order: 1 },
    { id: 'aun-2', paperId: 'apap-1', title: 'Trees', order: 2 },
    { id: 'aun-3', paperId: 'apap-2', title: 'Sorting', order: 1 },
  ],
  topics: [
    { id: 'atop-1', title: 'Linked lists', order: 1, unitId: 'aun-1' },
    { id: 'atop-2', title: 'Stacks and queues', order: 2, unitId: 'aun-1' },
    { id: 'atop-3', title: 'Binary trees', order: 1, unitId: 'aun-2' },
    { id: 'atop-4', title: 'Merge sort', order: 1, unitId: 'aun-3' },
  ],
}

function buildAcademicTree(
  topicStates: Map<string, Omit<GraphTopicStateDTO, 'nodeId' | 'refId' | 'label'>> = new Map(),
) {
  return assembleAcademicTree({
    course: ACADEMIC_CATALOGUE.course,
    semesters: ACADEMIC_CATALOGUE.semesters,
    papers: ACADEMIC_CATALOGUE.papers,
    units: ACADEMIC_CATALOGUE.units,
    topics: ACADEMIC_CATALOGUE.topics,
    topicStateByRefId: topicStates,
  })
}

describe('academic node identity', () => {
  it('round-trips the academic chain (course slug + semester number + catalogue ids)', () => {
    const id = buildAcademicNodeId({ course: 'intro-computer-science', semester: '1', paper: 'apap-1', unit: 'aun-1', topic: 'atop-1' })
    expect(id).toBe('academic:intro-computer-science:1:apap-1:aun-1:atop-1')
    expect(parseAcademicNodeId(id!)).toEqual({ course: 'intro-computer-science', semester: '1', paper: 'apap-1', unit: 'aun-1', topic: 'atop-1' })
  })

  it('rejects foreign domains, bad segments and non-numeric semesters', () => {
    expect(parseAcademicNodeId('exam:x')).toBeNull()
    expect(parseAcademicNodeId('academic:course')).toBeNull()
    expect(buildAcademicNodeId({ course: 'c', semester: 'first', paper: 'p', unit: 'u', topic: 't' })).toBeNull()
    expect(buildAcademicNodeId({ course: 'Bad Slug', semester: '1', paper: 'p', unit: 'u', topic: 't' })).toBeNull()
  })

  it('exam and academic node ids can never collide', () => {
    const examId = buildExamNodeId({ exam: 'x', stage: '1', subject: '2', unit: '3', topic: '4' })!
    const academicId = buildAcademicNodeId({ course: 'x', semester: '1', paper: '2', unit: '3', topic: '4' })!
    expect(examId.startsWith('exam:')).toBe(true)
    expect(academicId.startsWith('academic:')).toBe(true)
    expect(examId.slice('exam:'.length)).toBe(academicId.slice('academic:'.length)) // same segments, different domains
    expect(examId).not.toBe(academicId)
  })
})

describe('academic tree assembly', () => {
  it('builds course → semesters → papers → units → topics with CONTAINS edges', () => {
    const { tree, edges } = buildAcademicTree()
    expect(tree!.nodeId).toBe('academic:intro-computer-science')
    expect(tree!.children.map(c => c.label)).toEqual(['Odd Semester 2025', 'Semester 2'])
    const sem1 = tree!.children[0] as GraphBranchNodeDTO
    expect(sem1.children.map(c => c.label)).toEqual(['Data Structures (CS201)'])
    const ds = sem1.children[0] as GraphBranchNodeDTO
    expect(ds.children.map(c => c.label)).toEqual(['Linear structures', 'Trees'])
    const sem2 = tree!.children[1] as GraphBranchNodeDTO
    expect(sem2.children.map(c => c.label)).toEqual(['Algorithms'])
    // 2 semesters + 2 papers + 3 units + 4 topics = 11 non-root nodes
    expect(edges.length).toBe(11)
    expect(edges.every(e => e.kind === 'CONTAINS')).toBe(true)
  })

  it('attaches academic learner state and honest NOT_ASSESSED', () => {
    const states = new Map([
      ['atop-1', state({ refId: 'atop-1', masteryStatus: 'DEVELOPING', distinctEvidence: 9, correctDistinct: 7, accuracyPct: 78, evidenceLevel: 'BANDED' })],
    ])
    const { tree } = buildAcademicTree(states)
    const sem1 = tree!.children[0] as GraphBranchNodeDTO
    const ds = sem1.children[0] as GraphBranchNodeDTO
    const linear = ds.children[0] as GraphBranchNodeDTO
    const first = linear.children[0] as GraphTopicNodeDTO
    expect(first.state.masteryStatus).toBe('DEVELOPING')
    const second = linear.children[1] as GraphTopicNodeDTO
    expect(second.state.masteryStatus).toBe('NOT_ASSESSED')
    expect(second.state.evidenceLevel).toBe('NO_EVIDENCE')
  })

  it('aggregates academic coverage with the same weighted rule', () => {
    const states = new Map([
      ['atop-1', state({ refId: 'atop-1', masteryStatus: 'STRONG', distinctEvidence: 5, correctDistinct: 4, accuracyPct: 80, evidenceLevel: 'BANDED' })],
      ['atop-2', state({ refId: 'atop-2', masteryStatus: 'STRONG', distinctEvidence: 10, correctDistinct: 9, accuracyPct: 90, evidenceLevel: 'BANDED' })],
    ])
    const { tree } = buildAcademicTree(states)
    expect(tree!.coverage.weightedAccuracyPct).toBe(87) // 13/15, not the average of 80/90
    expect(tree!.coverage.totalTopics).toBe(4)
  })
})

// ─── Unmapped document activity ─────────────────────────────────────────────────

describe('unmapped document activity shaping', () => {
  it('sorts by activity, caps the list and stamps provenance on every row', () => {
    const shaped = shapeUnmappedDocumentActivity([
      { label: 'Algebra basics', attemptCount: 2, correctCount: 3, lastActivityAt: '2026-12-01T00:00:00.000Z' },
      { label: 'Photosynthesis', attemptCount: 5, correctCount: 4, lastActivityAt: null },
      { label: 'Zzz', attemptCount: 1, correctCount: 0, lastActivityAt: null },
    ])
    expect(shaped.map(s => s.label)).toEqual(['Photosynthesis', 'Algebra basics', 'Zzz'])
    expect(shaped.every(s => s.provenance === UNMAPPED_DOCUMENT_PROVENANCE)).toBe(true)
    expect(UNMAPPED_DOCUMENT_PROVENANCE).toContain('not a curriculum concept')
  })

  it('caps at eight entries deterministically', () => {
    const raw = Array.from({ length: 12 }, (_, i) => ({ label: `label-${String(i).padStart(2, '0')}`, attemptCount: 12 - i, correctCount: 0, lastActivityAt: null }))
    const shaped = shapeUnmappedDocumentActivity(raw)
    expect(shaped.length).toBe(8)
    expect(shaped[0].label).toBe('label-00')
  })
})

// ─── Semantics copy ─────────────────────────────────────────────────────────────

describe('shared semantics copy', () => {
  it('states the honesty contract verbatim', () => {
    expect(GRAPH_SEMANTICS.edges).toContain('CONTAINS')
    expect(GRAPH_SEMANTICS.edges).toContain('No prerequisite')
    expect(GRAPH_SEMANTICS.masterySource).toContain('never recomputes')
    expect(GRAPH_SEMANTICS.parentAggregation).toContain('never the average')
    expect(GRAPH_SEMANTICS.parentAggregation).toContain('mastery band')
    expect(GRAPH_SEMANTICS.documentLabels).toContain('never merged')
  })
})
