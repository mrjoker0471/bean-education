// ─── Learning Digital Twin — pure deterministic engine (LEARNING-DIGITAL-TWIN-1) ──
// DB-free and time-free: everything here is a pure function of its inputs, so
// the same source evidence + the same algorithm version always produces the
// same canonical state and the same fingerprint, regardless of database row
// order or request order.
//
// Non-negotiable truth rules (milestone §4):
//   • The twin NEVER re-derives mastery — it classifies the output of the
//     existing deterministic engines (TopicMastery / AcademicTopicMastery).
//   • No LLM assigns mastery, scores, ability or learner state anywhere.
//   • Missing evidence is never turned into zero mastery or negative ability:
//     NOT_ASSESSED and INSUFFICIENT_EVIDENCE stay distinct, and topics with no
//     verified bank questions are NOT_ASSESSABLE, not zero.
//   • Changes between versions are factual field-level diffs — never labelled
//     progress, never predictions.

import { createHash } from 'crypto'
import {
  TWIN_ALGORITHM_VERSION,
  TWIN_SCHEMA_VERSION,
  type TwinBranchNodeDTO,
  type TwinChangeSummaryDTO,
  type TwinProvenanceDTO,
  type TwinStateDTO,
  type TwinTopicCategory,
  type TwinTopicChangeDTO,
  type TwinTopicNodeDTO,
} from './twin-dto'
import { MIN_EVIDENCE_QUESTIONS, STRONG_THRESHOLD, DEVELOPING_THRESHOLD } from './mastery-semantics'
import type { MasteryStatus } from './dto'
import type {
  AcademicKnowledgeMapDTO,
  GraphBranchNodeDTO,
  GraphTopicNodeDTO,
  GraphTreeNodeDTO,
  KnowledgeMapDTO,
} from './graph-dto'

// ─── Canonical serialization + fingerprint ──────────────────────────────────────
// Recursive key-sorted JSON (the in-repo precedent is the CI domain-pack
// checksum in src/lib/ci/fleet/domain-packs.ts — same algorithm, applied to the
// twin state). Arrays keep their order; the twin sorts its arrays canonically
// BEFORE serialization, so array order is itself deterministic.

export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(v => canonicalJson(v)).join(',')}]`
  if (value !== null && typeof value === 'object') {
    const obj = value as Record<string, unknown>
    return `{${Object.keys(obj)
      .sort()
      .map(k => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`)
      .join(',')}}`
  }
  return JSON.stringify(value)
}

/** sha256 hex over the canonical serialization — the reproducible state fingerprint. */
export function fingerprintState(state: unknown): string {
  return createHash('sha256').update(canonicalJson(state), 'utf8').digest('hex')
}

/**
 * The exact canonical string the fingerprint is computed over. Persistence
 * MUST store this string (not ad-hoc JSON.stringify) so the stored state and
 * the stored fingerprint are byte-consistent by construction.
 */
export function canonicalStateJson(state: unknown): string {
  return canonicalJson(state)
}

// ─── Classification (TWIN_ALGORITHM_VERSION 1) ─────────────────────────────────

const BANDED: ReadonlySet<string> = new Set(['LEARNING', 'DEVELOPING', 'STRONG'])

/**
 * Map the existing mastery state onto the five honest twin categories.
 *
 * Input is the graph's GraphTopicStateDTO-like shape (masteryStatus +
 * verifiedBank). The mastery row is the only truth source; `verifiedBank === 0`
 * never erases an existing evidence row — it only marks a topic without any
 * evidence row as NOT_ASSESSABLE (no instrument exists to assess it).
 */
export function classifyTopicState(state: {
  masteryStatus: string
  verifiedBank: number
}): { category: TwinTopicCategory; assessable: boolean } {
  const assessable = state.verifiedBank > 0
  const status = state.masteryStatus
  if (BANDED.has(status)) return { category: 'DEMONSTRATED', assessable }
  if (status === 'NEEDS_REVISION') return { category: 'REGRESSED', assessable }
  if (status === 'INSUFFICIENT_EVIDENCE') return { category: 'INSUFFICIENT_EVIDENCE', assessable }
  // No mastery row exists (NOT_ASSESSED): without a verified bank there is no
  // instrument to assess the topic at all — honest unknown, never zero ability.
  if (!assessable) return { category: 'NOT_ASSESSABLE', assessable }
  return { category: 'NOT_ASSESSED', assessable }
}

function provenanceOf(topic: GraphTopicNodeDTO): TwinProvenanceDTO | null {
  const s = topic.state
  const hasRow =
    s.masteryStatus === 'INSUFFICIENT_EVIDENCE' ||
    s.masteryStatus === 'LEARNING' ||
    s.masteryStatus === 'DEVELOPING' ||
    s.masteryStatus === 'STRONG' ||
    s.masteryStatus === 'NEEDS_REVISION'
  if (!hasRow) return null // honest absence — NOT_ASSESSED / NOT_ASSESSABLE carry no fabricated numbers
  return {
    masteryStatus: s.masteryStatus,
    accuracyPct: s.accuracyPct,
    distinctEvidence: s.distinctEvidence,
    attemptCount: s.attemptCount,
    correctDistinct: s.correctDistinct,
    statusReason: s.statusReason,
    lastActivityAt: s.lastActivityAt,
  }
}

// ─── Assembly from the existing graph DTO ───────────────────────────────────────

/** Same defensive bound as the graph tree (graph-service MAX_TREE_NODES = 2000), honestly flagged. */
export const TWIN_MAX_NODES = 2000

export interface AssembleTwinStateInput {
  domain: 'EXAM' | 'ACADEMIC'
  scopeKey: string
  scopeLabel: string
  scopeTrust: string | null
  tree: GraphBranchNodeDTO | null
  coverage: KnowledgeMapDTO['examCoverage'] | AcademicKnowledgeMapDTO['courseCoverage']
  unresolvedEvidenceCount: number
}

interface WalkResult {
  branches: TwinBranchNodeDTO[]
  topics: TwinTopicNodeDTO[]
  truncated: boolean
  visited: number
}

function walkTree(tree: GraphTreeNodeDTO | null, parentNodeId: string | null, walk: WalkResult): void {
  if (!tree) return
  walk.visited++
  if (walk.visited > TWIN_MAX_NODES) {
    walk.truncated = true
    return
  }
  if (tree.nodeType === 'BRANCH') {
    const branch: GraphBranchNodeDTO = tree
    walk.branches.push({ nodeId: branch.nodeId, kind: branch.kind, label: branch.label, parentNodeId })
    for (const child of branch.children) walkTree(child, branch.nodeId, walk)
    return
  }
  const topic: GraphTopicNodeDTO = tree
  const { category, assessable } = classifyTopicState(topic.state)
  walk.topics.push({
    nodeId: topic.nodeId,
    label: topic.label,
    category,
    assessable,
    provenance: provenanceOf(topic),
  })
}

/**
 * Assemble the canonical twin state from the existing graph map DTO.
 * Canonical ordering: every array is sorted by nodeId (then kind/label for
 * determinism on duplicate keys) BEFORE serialization — the tree's own order
 * and the database's row order never leak into the fingerprint.
 */
export function assembleTwinState(input: AssembleTwinStateInput): TwinStateDTO {
  const walk: WalkResult = { branches: [], topics: [], truncated: false, visited: 0 }
  walkTree(input.tree, null, walk)

  const countsByCategory: Record<TwinTopicCategory, number> = {
    DEMONSTRATED: 0,
    REGRESSED: 0,
    INSUFFICIENT_EVIDENCE: 0,
    NOT_ASSESSED: 0,
    NOT_ASSESSABLE: 0,
  }
  for (const t of walk.topics) countsByCategory[t.category]++

  const branches = [...walk.branches].sort(
    (a, b) => a.nodeId.localeCompare(b.nodeId) || a.kind.localeCompare(b.kind) || a.label.localeCompare(b.label),
  )
  const topics = [...walk.topics].sort((a, b) => a.nodeId.localeCompare(b.nodeId) || a.label.localeCompare(b.label))

  return {
    domain: input.domain,
    scopeKey: input.scopeKey,
    scopeLabel: input.scopeLabel,
    scopeTrust: input.scopeTrust,
    twinSchemaVersion: TWIN_SCHEMA_VERSION,
    twinAlgorithmVersion: TWIN_ALGORITHM_VERSION,
    masterySemantics: {
      minEvidenceQuestions: MIN_EVIDENCE_QUESTIONS,
      strongThreshold: STRONG_THRESHOLD,
      developingThreshold: DEVELOPING_THRESHOLD,
    },
    nodes: branches,
    topics,
    countsByCategory,
    coverage: input.coverage ?? null,
    unresolvedEvidenceCount: input.unresolvedEvidenceCount,
    truncated: walk.truncated,
  }
}

// ─── Version comparison (factual diffs, never invented progress) ───────────────

export const MAX_TWIN_TOPIC_CHANGES = 200 // bounded diff with an honest truncation flag

interface ComparableProvenance {
  category: TwinTopicCategory
  masteryStatus: MasteryStatus
  accuracyPct: number | null
  distinctEvidence: number
  attemptCount: number
  correctDistinct: number
  statusReason: string | null
  lastActivityAt: string | null
}

function comparableOf(topic: TwinTopicNodeDTO): ComparableProvenance {
  const p = topic.provenance
  return {
    category: topic.category,
    masteryStatus: p?.masteryStatus ?? 'NOT_ASSESSED',
    accuracyPct: p?.accuracyPct ?? null,
    distinctEvidence: p?.distinctEvidence ?? 0,
    attemptCount: p?.attemptCount ?? 0,
    correctDistinct: p?.correctDistinct ?? 0,
    statusReason: p?.statusReason ?? null,
    lastActivityAt: p?.lastActivityAt ?? null,
  }
}

const COMPARABLE_FIELDS: (keyof ComparableProvenance)[] = [
  'category',
  'masteryStatus',
  'accuracyPct',
  'distinctEvidence',
  'attemptCount',
  'correctDistinct',
  'statusReason',
  'lastActivityAt',
]

function changedFieldsOf(from: ComparableProvenance, to: ComparableProvenance): string[] {
  // Alphabetically sorted — the DTO contract ("sorted list of the fields that
  // genuinely differ") makes the diff deterministic regardless of comparison order.
  return COMPARABLE_FIELDS.filter(f => from[f] !== to[f]).sort()
}

export interface DiffTwinStatesInput {
  previous: TwinStateDTO
  next: TwinStateDTO
  fromFingerprint: string
  toFingerprint: string
  fromVersion: number
  toVersion: number
}

/**
 * Compare two verified twin states factually. The result is deterministic and
 * canonically ordered; catalogue and learner changes are separated so a
 * curriculum edit can never be mistaken for learner progress.
 */
export function diffTwinStates(input: DiffTwinStatesInput): TwinChangeSummaryDTO {
  const { previous, next } = input

  const prevNodeById = new Map(previous.nodes.map(n => [n.nodeId, n]))
  const nextNodeById = new Map(next.nodes.map(n => [n.nodeId, n]))
  const prevTopicById = new Map(previous.topics.map(t => [t.nodeId, t]))
  const nextTopicById = new Map(next.topics.map(t => [t.nodeId, t]))

  const addedNodes: TwinChangeSummaryDTO['catalogue']['addedNodes'] = []
  const removedNodes: TwinChangeSummaryDTO['catalogue']['removedNodes'] = []
  const renamedNodes: TwinChangeSummaryDTO['catalogue']['renamedNodes'] = []

  // Branch inventory changes (catalogue structure).
  for (const [nodeId, node] of nextNodeById) {
    const prev = prevNodeById.get(nodeId)
    if (!prev) addedNodes.push({ nodeId, label: node.label, kind: node.kind })
    else if (prev.label !== node.label) renamedNodes.push({ nodeId, fromLabel: prev.label, toLabel: node.label })
  }
  for (const [nodeId, node] of prevNodeById) {
    if (!nextNodeById.has(nodeId)) removedNodes.push({ nodeId, label: node.label, kind: node.kind })
  }
  // Topic inventory changes — a topic appearing or disappearing is a catalogue
  // change (an added topic starts NOT_ASSESSED; it is never learner progress).
  for (const [nodeId, topic] of nextTopicById) {
    if (!prevTopicById.has(nodeId)) addedNodes.push({ nodeId, label: topic.label, kind: 'TOPIC' })
  }
  for (const [nodeId, topic] of prevTopicById) {
    if (!nextTopicById.has(nodeId)) removedNodes.push({ nodeId, label: topic.label, kind: 'TOPIC' })
  }
  // Topic renames (same id, new label) — catalogue truth changed.
  for (const [nodeId, topic] of nextTopicById) {
    const prev = prevTopicById.get(nodeId)
    if (prev && prev.label !== topic.label) renamedNodes.push({ nodeId, fromLabel: prev.label, toLabel: topic.label })
  }

  const byNodeId = (a: { nodeId: string }, b: { nodeId: string }) => a.nodeId.localeCompare(b.nodeId)
  addedNodes.sort(byNodeId)
  removedNodes.sort(byNodeId)
  renamedNodes.sort(byNodeId)

  const topicChanges: TwinTopicChangeDTO[] = []
  let topicChangesTruncated = false
  for (const [nodeId, nextTopic] of nextTopicById) {
    const prevTopic = prevTopicById.get(nodeId)
    if (!prevTopic) continue // added/removed topics are catalogue accounting, not state changes
    const from = comparableOf(prevTopic)
    const to = comparableOf(nextTopic)
    const changedFields = changedFieldsOf(from, to)
    if (changedFields.length === 0) continue
    if (topicChanges.length >= MAX_TWIN_TOPIC_CHANGES) {
      topicChangesTruncated = true
      break
    }
    topicChanges.push({ nodeId, label: nextTopic.label, from, to, changedFields })
  }
  topicChanges.sort(byNodeId)

  return {
    fromFingerprint: input.fromFingerprint,
    toFingerprint: input.toFingerprint,
    fromVersion: input.fromVersion,
    toVersion: input.toVersion,
    algorithmChanged: previous.twinAlgorithmVersion !== next.twinAlgorithmVersion,
    schemaChanged: previous.twinSchemaVersion !== next.twinSchemaVersion,
    catalogue: { addedNodes, removedNodes, renamedNodes },
    topicChanges,
    topicChangesTruncated,
  }
}
