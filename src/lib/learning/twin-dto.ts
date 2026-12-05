// ─── Learning Digital Twin DTOs (LEARNING-DIGITAL-TWIN-1) ─────────────────────
// The twin is a reproducible, versioned representation of a learner's actual
// educational state, derived from the existing Learning Intelligence Graph and
// the learner's genuine persisted evidence. It NEVER re-derives mastery: the
// existing deterministic engines (TopicMastery / AcademicTopicMastery semantics)
// remain the single source of truth, and the twin classifies their output into
// honest, explainable categories.
//
// Versioning contract:
//   • TWIN_SCHEMA_VERSION — the shape of the persisted canonical state. Bump
//     when the state schema changes incompatibly.
//   • TWIN_ALGORITHM_VERSION — the computation semantics. Bump when the
//     classification/assembly rules change.
//   Both are part of the canonical state, so a version bump honestly produces a
//   new fingerprint even when every topic state is unchanged — the diff then
//   reports an algorithm upgrade with zero learner changes instead of silently
//   pretending nothing happened.
//
// Determinism contract: same source evidence + same algorithm version ⇒ the
// same canonical state and the same fingerprint, regardless of database row
// order or request order. Volatile metadata (computation time) lives OUTSIDE
// the canonical state and never enters the fingerprint.

import type {
  AcademicCourseSummaryDTO,
  GraphCoverageDTO,
  GraphDomain,
  GraphExamSummaryDTO,
} from './graph-dto'
import type { MasteryStatus } from './dto'

/** Shape of the persisted canonical twin state. */
export const TWIN_SCHEMA_VERSION = 1

/** Semantics of the twin computation (classification + assembly + diff). */
export const TWIN_ALGORITHM_VERSION = 1

export type TwinDomain = GraphDomain

/**
 * The five honest categories of the twin. Every catalogue topic in scope is
 * EXACTLY one of these — derived deterministically from the existing mastery
 * state, never from an LLM, never from reading/page-view/AI-conversation
 * activity, and never by turning missing evidence into zero mastery.
 */
export type TwinTopicCategory =
  | 'DEMONSTRATED' // banded mastery backed by >= MIN_EVIDENCE_QUESTIONS distinct answers
  | 'REGRESSED' // previously banded; latest attempt fell below the developing threshold (NEEDS_REVISION)
  | 'INSUFFICIENT_EVIDENCE' // some evidence exists but below the 5-distinct-question threshold
  | 'NOT_ASSESSED' // no evidence gathered at all (no mastery row exists)
  | 'NOT_ASSESSABLE' // no verified bank questions exist — the current instruments cannot assess it

/**
 * Evidence provenance for one topic state. Every value originates from the
 * learner's real persisted evidence (mastery rows computed by the existing
 * deterministic engines). Null provenance means exactly that: no evidence row
 * exists (NOT_ASSESSED / NOT_ASSESSABLE) — absence is stated, never zeroed.
 */
export interface TwinProvenanceDTO {
  masteryStatus: MasteryStatus
  /** 0-100 over DISTINCT answered questions; null when no evidence exists. */
  accuracyPct: number | null
  distinctEvidence: number
  attemptCount: number
  correctDistinct: number
  statusReason: string | null
  lastActivityAt: string | null
}

export interface TwinTopicNodeDTO {
  nodeId: string
  label: string
  category: TwinTopicCategory
  /**
   * False when the verified bank holds no questions for this topic — the
   * system has no instrument to assess it today. Stated honestly; never
   * treated as ability zero.
   */
  assessable: boolean
  provenance: TwinProvenanceDTO | null
}

export interface TwinBranchNodeDTO {
  nodeId: string
  kind: string
  label: string
  parentNodeId: string | null
}

/** The deterministic canonical state of one twin scope. */
export interface TwinStateDTO {
  domain: TwinDomain
  /** exam slug (EXAM) or course slug (ACADEMIC). */
  scopeKey: string
  scopeLabel: string
  /** Catalogue trust metadata for the scope (exam syllabus status / course publication state). */
  scopeTrust: string | null
  twinSchemaVersion: number
  twinAlgorithmVersion: number
  /** The pinned mastery semantics this twin is built on (documented constants, not tunables). */
  masterySemantics: {
    minEvidenceQuestions: number
    strongThreshold: number
    developingThreshold: number
  }
  /** Catalogue inventory (branch structure), sorted canonically by nodeId. */
  nodes: TwinBranchNodeDTO[]
  /** Topic states, sorted canonically by nodeId. */
  topics: TwinTopicNodeDTO[]
  countsByCategory: Record<TwinTopicCategory, number>
  /** Evidence-weighted coverage over the scope (reused verbatim from the graph). */
  coverage: GraphCoverageDTO | null
  /** Mastery rows referencing topics the current catalogue no longer contains. */
  unresolvedEvidenceCount: number
  /** True when the defensive node bound was hit (honest truncation, never silent). */
  truncated: boolean
}

/** Field-level factual change for one topic between two verified versions. */
export interface TwinTopicChangeDTO {
  nodeId: string
  label: string
  from: {
    category: TwinTopicCategory
    masteryStatus: MasteryStatus
    accuracyPct: number | null
    distinctEvidence: number
    attemptCount: number
    correctDistinct: number
    statusReason: string | null
    lastActivityAt: string | null
  }
  to: {
    category: TwinTopicCategory
    masteryStatus: MasteryStatus
    accuracyPct: number | null
    distinctEvidence: number
    attemptCount: number
    correctDistinct: number
    statusReason: string | null
    lastActivityAt: string | null
  }
  /** Sorted list of the provenance fields that genuinely differ. */
  changedFields: string[]
}

export interface TwinCatalogueChangeDTO {
  addedNodes: { nodeId: string; label: string; kind: string }[]
  removedNodes: { nodeId: string; label: string; kind: string }[]
  renamedNodes: { nodeId: string; fromLabel: string; toLabel: string }[]
}

/**
 * The factual diff recorded when one verified state supersedes another.
 * Deliberately carries NO progress score, no direction labels and no
 * predictions — only what the evidence actually shows.
 */
export interface TwinChangeSummaryDTO {
  fromFingerprint: string
  toFingerprint: string
  fromVersion: number
  toVersion: number
  /** True when the computation algorithm version changed between the two states. */
  algorithmChanged: boolean
  /** True when the state schema version changed between the two states. */
  schemaChanged: boolean
  catalogue: TwinCatalogueChangeDTO
  topicChanges: TwinTopicChangeDTO[]
  topicChangesTruncated: boolean
}

/**
 * What a twin read returns. `state` + `fingerprint` are the deterministic core;
 * everything else is volatile metadata or transition records that never enter
 * the fingerprint.
 */
export interface LearningTwinDTO {
  state: TwinStateDTO
  /** sha256 over the canonical state JSON — reproducible across requests and time. */
  fingerprint: string
  /** Increments ONLY when the fingerprint genuinely changes. */
  version: number
  previousFingerprint: string | null
  /** Volatile: when this verified version was recorded. */
  computedAt: string
  /** Volatile: when this read freshly re-verified the state against source evidence. */
  reverifiedAt: string
  /**
   * True when the fresh recomputation byte-matched the stored verified state —
   * the reproducibility proof. False for a first computation or after the
   * source evidence genuinely changed.
   */
  reproduced: boolean
  /** Factual diff vs the previous verified version; null for version 1. */
  changes: TwinChangeSummaryDTO | null
  /** Honest note when no field-level comparison was possible (incompatible previous schema). */
  changeUnavailableReason: string | null
}

/** Scope options for the twin selector (reused verbatim from the graph lists). */
export interface LearningTwinResponseDTO {
  twin: LearningTwinDTO
  /** Exam scope options (EXAM domain); null otherwise. */
  exams: GraphExamSummaryDTO[] | null
  /** Academic course scope options (ACADEMIC domain); null otherwise. */
  courses: AcademicCourseSummaryDTO[] | null
}

/** Honest computation disclosure — rendered verbatim in the UI. */
export const TWIN_SEMANTICS = {
  source: 'The twin is derived from the existing Learning Intelligence Graph and the learner\u2019s real persisted evidence. Mastery truth comes only from the existing deterministic engines (distinct answered questions, latest answer per question wins, 5-question threshold). No language model ever assigns mastery, scores or learner state.',
  categories: 'Every topic in scope is exactly one of five categories: demonstrated (banded mastery backed by enough distinct answers), regressed (previously banded, latest attempt below the developing threshold), insufficient evidence (some answers but below the 5-question threshold), not assessed (no evidence gathered), and not assessable (no verified questions exist, so no instrument can assess it). Missing evidence is never turned into zero mastery.',
  evidence: 'Reading documents, page views, AI conversations and generated content are never treated as mastery evidence. Only real submitted attempts over verified catalogue questions establish demonstrated knowledge.',
  fingerprint: 'The state fingerprint is a SHA-256 hash over a canonical serialization of the deterministic state. The same source evidence with the same algorithm version always produces the same fingerprint \u2014 computation time is kept outside the fingerprint.',
  changes: 'Version changes are recorded as factual field-level diffs only. The twin never labels a change as progress, never predicts ability or potential, and never invents prerequisites or equivalences.',
} as const
