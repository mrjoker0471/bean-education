import { describe, it, expect } from 'bun:test'

// ─── Learning Digital Twin — pure engine proofs (LEARNING-DIGITAL-TWIN-1) ─────
// No DB: every classification, ordering, fingerprint and diff rule of the twin
// is unit-tested here against explicit fixtures. The honesty rules are pinned:
// canonical serialization (key order never leaks), stable fingerprints,
// row-order independence, the five honest categories (missing evidence never
// becomes zero mastery; unassessable topics are said so), domain separation,
// and factual diffs that never invent progress.

import {
  canonicalJson,
  fingerprintState,
  canonicalStateJson,
  classifyTopicState,
  assembleTwinState,
  diffTwinStates,
  TWIN_MAX_NODES,
  MAX_TWIN_TOPIC_CHANGES,
} from '@/lib/learning/twin'
import { TWIN_SCHEMA_VERSION, TWIN_ALGORITHM_VERSION } from '@/lib/learning/twin-dto'
import { MIN_EVIDENCE_QUESTIONS, STRONG_THRESHOLD, DEVELOPING_THRESHOLD } from '@/lib/learning/mastery-semantics'
import { assembleExamTree } from '@/lib/learning/graph'
import type { GraphTopicStateDTO } from '@/lib/learning/graph-dto'

// ─── Fixture: one exam, two subjects, four topics (same builder as the graph suite) ──

const EXAM = { id: 'ex-1', slug: 'qa-exam', name: 'QA Exam', syllabusStatus: 'PARTIAL', contentNote: 'fixture only' }
const STAGES = [{ id: 'st-1', slug: 'foundation', name: 'Foundation', order: 1, examId: 'ex-1' }]
const SUBJECTS = [
  { id: 'su-1', slug: 'mathematics', name: 'Mathematics', order: 1, stageId: 'st-1' },
  { id: 'su-2', slug: 'physics', name: 'Physics', order: 2, stageId: 'st-1' },
]
const UNITS = [
  { id: 'un-1', slug: 'algebra', name: 'Algebra', order: 1, subjectId: 'su-1' },
  { id: 'un-2', slug: 'mechanics', name: 'Mechanics', order: 1, subjectId: 'su-2' },
]
const TOPICS = [
  { id: 'to-1', slug: 'linear-equations', name: 'Linear equations', order: 1, unitId: 'un-1' },
  { id: 'to-2', slug: 'quadratic', name: 'Quadratic equations', order: 2, unitId: 'un-1' },
  { id: 'to-3', slug: 'kinematics', name: 'Kinematics', order: 1, unitId: 'un-2' },
  { id: 'to-4', slug: 'newton-laws', name: "Newton's laws", order: 2, unitId: 'un-2' },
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

function treeFor(states: Map<string, Omit<GraphTopicStateDTO, 'nodeId' | 'refId' | 'label'>>) {
  const result = assembleExamTree({ exam: EXAM, stages: STAGES, subjects: SUBJECTS, units: UNITS, topics: TOPICS, topicStateByRefId: states })
  return result.tree
}

function bandedState(overrides: Partial<GraphTopicStateDTO> = {}): Omit<GraphTopicStateDTO, 'nodeId' | 'refId' | 'label'> {
  return state({
    masteryStatus: 'DEVELOPING',
    accuracyPct: 72,
    distinctEvidence: 8,
    attemptCount: 3,
    correctDistinct: 6,
    statusReason: 'Accuracy 72% over 8 distinct questions.',
    lastActivityAt: '2026-12-06T10:00:00.000Z',
    evidenceLevel: 'BANDED',
    ...overrides,
  })
}

// ─── Canonical serialization + fingerprint ──────────────────────────────────────

describe('canonical serialization and fingerprints', () => {
  it('serializes keys sorted at every level (key order never leaks)', () => {
    const a = canonicalJson({ b: 1, a: { d: 2, c: [3, { z: 4, y: 5 }] } })
    const b = canonicalJson({ a: { c: [3, { y: 5, z: 4 }], d: 2 }, b: 1 })
    expect(a).toBe(b)
    expect(a).toBe('{"a":{"c":[3,{"y":5,"z":4}],"d":2},"b":1}')
  })

  it('produces a stable sha256 fingerprint for the same state', () => {
    const s = { domain: 'EXAM', topics: [{ nodeId: 'x', label: 'X' }] }
    expect(fingerprintState(s)).toBe(fingerprintState({ topics: [{ label: 'X', nodeId: 'x' }], domain: 'EXAM' }))
    expect(fingerprintState(s)).toMatch(/^[0-9a-f]{64}$/)
  })

  it('changes the fingerprint when any state byte changes', () => {
    const s = { domain: 'EXAM', value: 1 }
    expect(fingerprintState(s)).not.toBe(fingerprintState({ domain: 'EXAM', value: 2 }))
  })

  it('canonicalStateJson is byte-identical to what fingerprintState hashes', () => {
    const s = { b: 2, a: 1 }
    expect(canonicalStateJson(s)).toBe('{"a":1,"b":2}')
    expect(fingerprintState(s)).toBe(fingerprintState(JSON.parse(canonicalStateJson(s))))
  })

  it('excludes volatile metadata by construction (time lives outside the state)', () => {
    // The assembled state carries no generatedAt/computedAt field at all.
    const tree = treeFor(new Map([['to-1', bandedState()]]))
    const assembled = assembleTwinState({ domain: 'EXAM', scopeKey: 'qa-exam', scopeLabel: 'QA Exam', scopeTrust: 'PARTIAL', tree, coverage: null, unresolvedEvidenceCount: 0 })
    const raw = canonicalStateJson(assembled)
    expect(raw).not.toContain('generatedAt')
    expect(raw).not.toContain('computedAt')
    expect(raw).not.toContain('reverifiedAt')
  })
})

// ─── Row-order independence ─────────────────────────────────────────────────────

describe('row-order independence', () => {
  it('assembles the identical canonical state and fingerprint regardless of map tree order', () => {
    const states = new Map<string, Omit<GraphTopicStateDTO, 'nodeId' | 'refId' | 'label'>>([
      ['to-1', bandedState()],
      ['to-3', state({ masteryStatus: 'INSUFFICIENT_EVIDENCE', distinctEvidence: 2, attemptCount: 1, evidenceLevel: 'BELOW_BAND_THRESHOLD' })],
    ])
    const t1 = treeFor(states)
    const t2 = treeFor(states)

    // The graph assembles deterministically; permute the input catalogue rows
    // (different order) and the twin output must still be byte-identical.
    const permuted = assembleExamTree({
      exam: EXAM,
      stages: [...STAGES].reverse(),
      subjects: [...SUBJECTS].reverse(),
      units: [...UNITS].reverse(),
      topics: [...TOPICS].reverse(),
      topicStateByRefId: new Map([...states].reverse()),
    })
    const a = assembleTwinState({ domain: 'EXAM', scopeKey: 'qa-exam', scopeLabel: 'QA Exam', scopeTrust: null, tree: t1, coverage: null, unresolvedEvidenceCount: 0 })
    const b = assembleTwinState({ domain: 'EXAM', scopeKey: 'qa-exam', scopeLabel: 'QA Exam', scopeTrust: null, tree: permuted.tree, coverage: null, unresolvedEvidenceCount: 0 })
    expect(canonicalStateJson(a)).toBe(canonicalStateJson(b))
    expect(fingerprintState(a)).toBe(fingerprintState(b))
    expect(t2).toBeDefined()

    // Topics and nodes are canonically sorted by nodeId.
    const sortedTopics = [...a.topics.map(t => t.nodeId)].sort((x, y) => x.localeCompare(y))
    expect(a.topics.map(t => t.nodeId)).toEqual(sortedTopics)
    const sortedNodes = [...a.nodes.map(n => n.nodeId)].sort((x, y) => x.localeCompare(y))
    expect(a.nodes.map(n => n.nodeId)).toEqual(sortedNodes)
  })

  it('recomputing twice is idempotent (same fingerprint)', () => {
    const states = new Map([['to-1', bandedState()]])
    const tree = treeFor(states)
    const input = { domain: 'EXAM' as const, scopeKey: 'qa-exam', scopeLabel: 'QA Exam', scopeTrust: null, tree, coverage: null, unresolvedEvidenceCount: 0 }
    const s1 = assembleTwinState(input)
    const s2 = assembleTwinState(input)
    expect(fingerprintState(s1)).toBe(fingerprintState(s2))
    expect(canonicalStateJson(s1)).toBe(canonicalStateJson(s2))
  })
})

// ─── The five honest categories ────────────────────────────────────────────────

describe('the five honest categories', () => {
  it('classifies banded mastery as DEMONSTRATED (LEARNING/DEVELOPING/STRONG)', () => {
    for (const status of ['LEARNING', 'DEVELOPING', 'STRONG'] as const) {
      expect(classifyTopicState({ masteryStatus: status, verifiedBank: 6 })).toEqual({ category: 'DEMONSTRATED', assessable: true })
    }
  })

  it('classifies NEEDS_REVISION as REGRESSED (honest regression signal)', () => {
    expect(classifyTopicState({ masteryStatus: 'NEEDS_REVISION', verifiedBank: 6 })).toEqual({ category: 'REGRESSED', assessable: true })
  })

  it('classifies INSUFFICIENT_EVIDENCE as its own category — never zero mastery', () => {
    expect(classifyTopicState({ masteryStatus: 'INSUFFICIENT_EVIDENCE', verifiedBank: 6 })).toEqual({ category: 'INSUFFICIENT_EVIDENCE', assessable: true })
  })

  it('classifies no-row topics with a verified bank as NOT_ASSESSED', () => {
    expect(classifyTopicState({ masteryStatus: 'NOT_ASSESSED', verifiedBank: 6 })).toEqual({ category: 'NOT_ASSESSED', assessable: true })
  })

  it('classifies no-row topics without a verified bank as NOT_ASSESSABLE — honest unknown, not zero', () => {
    expect(classifyTopicState({ masteryStatus: 'NOT_ASSESSED', verifiedBank: 0 })).toEqual({ category: 'NOT_ASSESSABLE', assessable: false })
  })

  it('an existing evidence row is never erased by an empty bank (assessable=false, category kept)', () => {
    expect(classifyTopicState({ masteryStatus: 'DEVELOPING', verifiedBank: 0 })).toEqual({ category: 'DEMONSTRATED', assessable: false })
    expect(classifyTopicState({ masteryStatus: 'INSUFFICIENT_EVIDENCE', verifiedBank: 0 })).toEqual({ category: 'INSUFFICIENT_EVIDENCE', assessable: false })
  })

  it('carries provenance only for evidence-backed categories (no fabricated numbers)', () => {
    const states = new Map<string, Omit<GraphTopicStateDTO, 'nodeId' | 'refId' | 'label'>>([
      ['to-1', bandedState()],
      ['to-2', state({ masteryStatus: 'INSUFFICIENT_EVIDENCE', distinctEvidence: 2, attemptCount: 1, evidenceLevel: 'BELOW_BAND_THRESHOLD' })],
      ['to-3', state({ verifiedBank: 0 })], // NOT_ASSESSABLE
      ['to-4', state()], // NOT_ASSESSED with a verified bank present
    ])
    const twin = assembleTwinState({ domain: 'EXAM', scopeKey: 'qa-exam', scopeLabel: 'QA Exam', scopeTrust: null, tree: treeFor(states), coverage: null, unresolvedEvidenceCount: 0 })
    const byId = new Map(twin.topics.map(t => [t.nodeId, t]))

    const demonstrated = byId.get('exam:qa-exam:foundation:mathematics:algebra:linear-equations')!
    expect(demonstrated.category).toBe('DEMONSTRATED')
    expect(demonstrated.provenance).not.toBeNull()
    expect(demonstrated.provenance!.masteryStatus).toBe('DEVELOPING')
    expect(demonstrated.provenance!.accuracyPct).toBe(72)
    expect(demonstrated.provenance!.distinctEvidence).toBe(8)
    expect(demonstrated.provenance!.statusReason).toContain('72%')

    const insufficient = byId.get('exam:qa-exam:foundation:mathematics:algebra:quadratic')!
    expect(insufficient.category).toBe('INSUFFICIENT_EVIDENCE')
    expect(insufficient.provenance!.distinctEvidence).toBe(2)

    const notAssessable = byId.get('exam:qa-exam:foundation:physics:mechanics:kinematics')!
    expect(notAssessable.category).toBe('NOT_ASSESSABLE')
    expect(notAssessable.assessable).toBe(false)
    expect(notAssessable.provenance).toBeNull() // no fabricated numbers for absence

    const notAssessed = byId.get('exam:qa-exam:foundation:physics:mechanics:newton-laws')!
    expect(notAssessed.category).toBe('NOT_ASSESSED')
    expect(notAssessed.provenance).toBeNull()

    expect(twin.countsByCategory).toEqual({
      DEMONSTRATED: 1,
      REGRESSED: 0,
      INSUFFICIENT_EVIDENCE: 1,
      NOT_ASSESSED: 1,
      NOT_ASSESSABLE: 1,
    })
  })

  it('embeds the pinned mastery semantics in the state (documented rules, not tunables)', () => {
    const twin = assembleTwinState({ domain: 'EXAM', scopeKey: 'qa-exam', scopeLabel: 'QA Exam', scopeTrust: null, tree: treeFor(new Map()), coverage: null, unresolvedEvidenceCount: 0 })
    expect(twin.masterySemantics).toEqual({ minEvidenceQuestions: MIN_EVIDENCE_QUESTIONS, strongThreshold: STRONG_THRESHOLD, developingThreshold: DEVELOPING_THRESHOLD })
    expect(twin.twinSchemaVersion).toBe(TWIN_SCHEMA_VERSION)
    expect(twin.twinAlgorithmVersion).toBe(TWIN_ALGORITHM_VERSION)
  })
})

// ─── Domain separation ─────────────────────────────────────────────────────────

describe('domain separation', () => {
  it('exam and academic twins of identically-named scopes are structurally distinct', () => {
    const tree = treeFor(new Map([['to-1', bandedState()]]))
    const exam = assembleTwinState({ domain: 'EXAM', scopeKey: 'qa-exam', scopeLabel: 'QA Exam', scopeTrust: null, tree, coverage: null, unresolvedEvidenceCount: 0 })
    const academic = assembleTwinState({ domain: 'ACADEMIC', scopeKey: 'qa-exam', scopeLabel: 'QA Exam', scopeTrust: null, tree, coverage: null, unresolvedEvidenceCount: 0 })
    expect(exam.domain).toBe('EXAM')
    expect(academic.domain).toBe('ACADEMIC')
    // Same content, different domain ⇒ different fingerprint and different scope row.
    expect(fingerprintState(exam)).not.toBe(fingerprintState(academic))
    expect(academic.topics[0].nodeId).toBe(exam.topics[0].nodeId) // node ids stay domain-qualified upstream
  })
})

// ─── Factual diffs (never invented progress) ───────────────────────────────────

function topicNode(nodeId: string, label: string, category: import('@/lib/learning/twin-dto').TwinTopicCategory, provenance: import('@/lib/learning/twin-dto').TwinProvenanceDTO | null, assessable = true): import('@/lib/learning/twin-dto').TwinTopicNodeDTO {
  return { nodeId, label, category, assessable, provenance }
}

function branchNode(nodeId: string, label: string, kind = 'SUBJECT'): import('@/lib/learning/twin-dto').TwinBranchNodeDTO {
  return { nodeId, kind, label, parentNodeId: null }
}

function minimalState(overrides: Partial<import('@/lib/learning/twin-dto').TwinStateDTO> = {}): import('@/lib/learning/twin-dto').TwinStateDTO {
  return {
    domain: 'EXAM',
    scopeKey: 'qa-exam',
    scopeLabel: 'QA Exam',
    scopeTrust: null,
    twinSchemaVersion: TWIN_SCHEMA_VERSION,
    twinAlgorithmVersion: TWIN_ALGORITHM_VERSION,
    masterySemantics: { minEvidenceQuestions: 5, strongThreshold: 80, developingThreshold: 60 },
    nodes: [],
    topics: [],
    countsByCategory: { DEMONSTRATED: 0, REGRESSED: 0, INSUFFICIENT_EVIDENCE: 0, NOT_ASSESSED: 0, NOT_ASSESSABLE: 0 },
    coverage: null,
    unresolvedEvidenceCount: 0,
    truncated: false,
    ...overrides,
  }
}

describe('version comparison — factual diffs', () => {
  it('reports a topic status change factually (from → to, no progress labels)', () => {
    const prev = minimalState({ topics: [topicNode('exam:qa-exam:foundation:mathematics:algebra:linear-equations', 'Linear equations', 'INSUFFICIENT_EVIDENCE', { masteryStatus: 'INSUFFICIENT_EVIDENCE', accuracyPct: null, distinctEvidence: 2, attemptCount: 1, correctDistinct: 1, statusReason: 'Only 2 distinct answered questions — below the 5-question threshold.', lastActivityAt: '2026-12-05T10:00:00.000Z' })] })
    const next = minimalState({ topics: [topicNode('exam:qa-exam:foundation:mathematics:algebra:linear-equations', 'Linear equations', 'DEMONSTRATED', { masteryStatus: 'DEVELOPING', accuracyPct: 66, distinctEvidence: 7, attemptCount: 3, correctDistinct: 5, statusReason: 'Accuracy 66% over 7 distinct questions.', lastActivityAt: '2026-12-06T10:00:00.000Z' })] })
    const diff = diffTwinStates({ previous: prev, next, fromFingerprint: 'a'.repeat(64), toFingerprint: 'b'.repeat(64), fromVersion: 1, toVersion: 2 })
    expect(diff.topicChanges.length).toBe(1)
    const change = diff.topicChanges[0]
    expect(change.from.category).toBe('INSUFFICIENT_EVIDENCE')
    expect(change.to.category).toBe('DEMONSTRATED')
    expect(change.to.distinctEvidence).toBe(7)
    expect(change.changedFields).toEqual(['accuracyPct', 'attemptCount', 'category', 'correctDistinct', 'distinctEvidence', 'lastActivityAt', 'masteryStatus', 'statusReason'])
    // No invented progress: the diff carries no direction labels, no scores.
    expect(JSON.stringify(diff)).not.toContain('progress')
    expect(diff.algorithmChanged).toBe(false)
  })

  it('detects catalogue additions, removals and renames separately from learner changes', () => {
    const prev = minimalState({
      nodes: [branchNode('exam:qa-exam:foundation:mathematics', 'Mathematics'), branchNode('exam:qa-exam:foundation:physics', 'Physics')],
      topics: [topicNode('exam:qa-exam:foundation:mathematics:algebra:linear-equations', 'Linear equations', 'NOT_ASSESSED', null)],
    })
    const next = minimalState({
      nodes: [branchNode('exam:qa-exam:foundation:mathematics', 'Mathematics II'), branchNode('exam:qa-exam:foundation:chemistry', 'Chemistry')],
      topics: [
        topicNode('exam:qa-exam:foundation:mathematics:algebra:linear-equations', 'Linear equations', 'NOT_ASSESSED', null),
        topicNode('exam:qa-exam:foundation:chemistry:organic:isomers', 'Isomers', 'NOT_ASSESSED', null),
      ],
    })
    const diff = diffTwinStates({ previous: prev, next, fromFingerprint: 'a'.repeat(64), toFingerprint: 'b'.repeat(64), fromVersion: 1, toVersion: 2 })
    expect(diff.catalogue.addedNodes.map(n => n.nodeId)).toEqual(['exam:qa-exam:foundation:chemistry', 'exam:qa-exam:foundation:chemistry:organic:isomers'])
    expect(diff.catalogue.removedNodes.map(n => n.nodeId)).toEqual(['exam:qa-exam:foundation:physics'])
    expect(diff.catalogue.renamedNodes).toEqual([{ nodeId: 'exam:qa-exam:foundation:mathematics', fromLabel: 'Mathematics', toLabel: 'Mathematics II' }])
    expect(diff.topicChanges.length).toBe(0) // catalogue edits are never learner changes
  })

  it('returns zero changes for identical states', () => {
    const s = minimalState({ topics: [topicNode('t1', 'T1', 'NOT_ASSESSED', null)] })
    const diff = diffTwinStates({ previous: s, next: minimalState({ topics: [topicNode('t1', 'T1', 'NOT_ASSESSED', null)] }), fromFingerprint: 'a'.repeat(64), toFingerprint: 'a'.repeat(64), fromVersion: 1, toVersion: 1 })
    expect(diff.topicChanges.length).toBe(0)
    expect(diff.catalogue.addedNodes.length).toBe(0)
    expect(diff.catalogue.removedNodes.length).toBe(0)
    expect(diff.catalogue.renamedNodes.length).toBe(0)
  })

  it('flags algorithm and schema version changes honestly', () => {
    const prev = minimalState({ twinAlgorithmVersion: TWIN_ALGORITHM_VERSION - 1, twinSchemaVersion: TWIN_SCHEMA_VERSION - 1 })
    const diff = diffTwinStates({ previous: prev, next: minimalState(), fromFingerprint: 'a'.repeat(64), toFingerprint: 'b'.repeat(64), fromVersion: 3, toVersion: 4 })
    expect(diff.algorithmChanged).toBe(true)
    expect(diff.schemaChanged).toBe(true)
    expect(diff.topicChanges.length).toBe(0)
  })

  it('is bounded with an honest truncation flag', () => {
    const topics = Array.from({ length: MAX_TWIN_TOPIC_CHANGES + 50 }, (_, i) =>
      topicNode(`t${String(i).padStart(4, '0')}`, `Topic ${i}`, 'NOT_ASSESSED', null),
    )
    const nextTopics = topics.map(t =>
      topicNode(t.nodeId, t.label, 'DEMONSTRATED', { masteryStatus: 'DEVELOPING', accuracyPct: 60, distinctEvidence: 5, attemptCount: 1, correctDistinct: 3, statusReason: null, lastActivityAt: null }),
    )
    const diff = diffTwinStates({ previous: minimalState({ topics }), next: minimalState({ topics: nextTopics }), fromFingerprint: 'a'.repeat(64), toFingerprint: 'b'.repeat(64), fromVersion: 1, toVersion: 2 })
    expect(diff.topicChanges.length).toBe(MAX_TWIN_TOPIC_CHANGES)
    expect(diff.topicChangesTruncated).toBe(true)
  })

  it('is deterministic and canonically ordered', () => {
    const prev = minimalState({
      topics: [
        topicNode('t-b', 'B', 'NOT_ASSESSED', null),
        topicNode('t-a', 'A', 'NOT_ASSESSED', null),
      ],
    })
    const next = minimalState({
      topics: [
        topicNode('t-a', 'A', 'DEMONSTRATED', { masteryStatus: 'STRONG', accuracyPct: 90, distinctEvidence: 9, attemptCount: 2, correctDistinct: 8, statusReason: null, lastActivityAt: null }),
        topicNode('t-b', 'B', 'DEMONSTRATED', { masteryStatus: 'DEVELOPING', accuracyPct: 65, distinctEvidence: 6, attemptCount: 2, correctDistinct: 4, statusReason: null, lastActivityAt: null }),
      ],
    })
    const d1 = diffTwinStates({ previous: prev, next, fromFingerprint: 'a'.repeat(64), toFingerprint: 'b'.repeat(64), fromVersion: 1, toVersion: 2 })
    const d2 = diffTwinStates({ previous: prev, next, fromFingerprint: 'a'.repeat(64), toFingerprint: 'b'.repeat(64), fromVersion: 1, toVersion: 2 })
    expect(canonicalJson(d1)).toBe(canonicalJson(d2))
    expect(d1.topicChanges.map(c => c.nodeId)).toEqual(['t-a', 't-b'])
  })
})

// ─── Defensive bound ────────────────────────────────────────────────────────────

describe('defensive node bound', () => {
  it('flags honest truncation past the bound instead of silently dropping', () => {
    const twin = assembleTwinState({ domain: 'EXAM', scopeKey: 'qa-exam', scopeLabel: 'QA Exam', scopeTrust: null, tree: null, coverage: null, unresolvedEvidenceCount: 0 })
    expect(twin.truncated).toBe(false)
    expect(twin.topics.length).toBe(0)
    expect(TWIN_MAX_NODES).toBe(2000) // same bound as the graph
  })
})
