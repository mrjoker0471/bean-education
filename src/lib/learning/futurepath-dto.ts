// ─── BEAN FuturePath DTOs (BEAN-FUTUREPATH-1) ──────────────────────────────────
// The learner-controlled goal-trajectory system:
//   CURRENT VERIFIED LEARNING STATE → LEARNER-STATED TARGET → HONEST GAP →
//   REALISTIC SEQUENCE → ACTIONABLE NEXT STEPS.
//
// Versioning contract (same discipline as the twin):
//   • FP_SCHEMA_VERSION — the shape of the persisted canonical trajectory
//     state. Bump when the state schema changes incompatibly.
//   • FP_ALGORITHM_VERSION — the classification/sequencing semantics. Bump
//     when the rules change.
//   Both are part of the canonical state, so a version bump honestly produces
//   a new fingerprint even when every requirement state is unchanged.
//
// Determinism contract: same requirements + same source evidence + same
// algorithm version ⇒ the same canonical state and the same fingerprint,
// regardless of database row order or request order. Volatile metadata
// (computation time) lives OUTSIDE the canonical state and never enters the
// fingerprint.
//
// Honesty contract (docs/BEAN-FUTUREPATH-1-AUDIT.md §4):
//   • Requirement evidence state is classified ONLY by the existing twin
//     classifier over the existing mastery tables — FuturePath never computes
//     mastery and never stores a score of its own.
//   • No percentages of goal completion, no readiness scores, no predicted
//     dates, no success probabilities, no invented prerequisites.
//   • Unresolved requirements stay UNMAPPED; unknown evidence stays unknown.

import { z } from 'zod'
import type { TwinTopicCategory } from './twin-dto'
import { TWIN_ALGORITHM_VERSION, TWIN_SCHEMA_VERSION } from './twin-dto'

/** Shape of the persisted canonical trajectory state. */
export const FP_SCHEMA_VERSION = 1

/** Semantics of the trajectory computation (classification + sequencing). */
export const FP_ALGORITHM_VERSION = 1

export type FuturePathDomain = 'EXAM' | 'ACADEMIC'

export type FuturePathGoalStatus = 'ACTIVE' | 'PAUSED' | 'COMPLETED' | 'ARCHIVED'

/**
 * Where the requirement's evidence stands, classified deterministically from
 * verified states only. These are goal-level gap kinds — they never reuse or
 * redefine mastery bands, they route existing bands into an honest next action.
 */
export type FuturePathGapKind =
  | 'REVISION_DUE' // spaced revision overdue/due today (exam domain)
  | 'REPEAT_GAPS' // repeat-gap mistakes recorded on the topic
  | 'REGRESSED' // previously banded; latest results fell below the revision line
  | 'EVIDENCE_GAP' // NOT_ASSESSED or INSUFFICIENT_EVIDENCE — establish a baseline first
  | 'STRENGTHEN' // LEARNING / DEVELOPING — consolidate toward strong
  | 'DEMONSTRATED' // STRONG — a proof of mastery can be issued through the existing flow
  | 'MAINTAINED' // STRONG with an already-active proof — demonstrated and proven
  | 'NO_INSTRUMENT' // no verified bank — nothing can be practised or assessed here yet
  | 'UNMAPPED' // the referenced node no longer resolves in the catalogue

/** Trajectory step kinds. Every kind maps to an EXISTING learning experience. */
export type FuturePathStepKind =
  | 'REVISE' // spaced revision surface (#/topic/<id>)
  | 'REVIEW_MISTAKES' // mistake-ledger review (#/topic/<id>)
  | 'PRACTICE' // verified practice bank (#/topic/<id> or the course page)
  | 'DIAGNOSTIC' // established diagnostic route (exam domain, #/topic/<id>)
  | 'PROVE' // the EXISTING Proof-of-Mastery flow (#/learning) — no second proof system

/** Evidence-discipline stages. Dependencies are made visible, never invented. */
export type FuturePathStageNumber = 1 | 2 | 3 | 4

export interface FuturePathStageDef {
  stage: FuturePathStageNumber
  title: string
  description: string
}

/**
 * Deterministic stage definitions — the explainable sequencing skeleton. A
 * step's stage follows from verified evidence state only (no prerequisite
 * edges exist in the graph, and none are invented here).
 */
export const FP_STAGE_DEFS: ReadonlyArray<FuturePathStageDef> = [
  {
    stage: 1,
    title: 'Repair',
    description:
      'Fix what is currently failing before anything else: revision that is due, repeated mistakes, and topics whose latest results regressed below the revision line.',
  },
  {
    stage: 2,
    title: 'Establish evidence',
    description:
      'Turn unknowns into honest evidence: run diagnostics or first practice on required topics that have not been assessed yet or do not have enough distinct answers to judge.',
  },
  {
    stage: 3,
    title: 'Strengthen',
    description: 'Consolidate required topics that are learning or developing toward the strong band.',
  },
  {
    stage: 4,
    title: 'Demonstrate',
    description:
      'For required topics already at strong mastery, issue a proof of mastery through the existing proof flow — the honest final step of the trajectory.',
  },
]

/** One recommended next action for one requirement (from verified state only). */
export interface FuturePathStepDTO {
  /** Stable across versions: `${nodeId}|${kind}` — learner controls attach to this key. */
  key: string
  nodeId: string
  requirementId: string
  kind: FuturePathStepKind
  label: string
  reason: string
  href: string | null
  stage: FuturePathStageNumber
  status: 'PROPOSED' | 'DISMISSED'
  /** Learner-set position inside the stage (null = deterministic default order). */
  learnerOrder: number | null
}

/** The canonical per-requirement state embedded in every trajectory version. */
export interface FuturePathRequirementStateDTO {
  requirementId: string
  nodeId: string
  /** Resolved catalogue topic id at computation time (null = unresolved). */
  refId: string | null
  /** Resolved catalogue label at computation time (null = unresolved). */
  label: string | null
  source: 'LEARNER_STATED'
  mapping: 'RESOLVED' | 'UNRESOLVED'
  /** Twin category of the requirement's current evidence state (null when unresolved). */
  category: TwinTopicCategory | null
  gapKind: FuturePathGapKind
  /** Honest provenance numbers (null when no evidence row exists — never zeroed). */
  masteryStatus: string | null
  accuracyPct: number | null
  distinctEvidence: number
  correctDistinct: number
  attemptCount: number
  verifiedBank: number
  statusReason: string | null
  lastActivityAt: string | null
  revisionDue: 'OVERDUE' | 'DUE_TODAY' | null
  repeatGapMistakes: number
  /** Whether an ACTIVE proof of mastery already exists for this node. */
  hasActiveProof: boolean
  /** The recommended next step (null when nothing actionable exists — honest absence). */
  step: FuturePathStepDTO | null
}

/** Factual counts — deliberately NOT percentages and never a goal-level score. */
export interface FuturePathCoverageDTO {
  requirements: number
  resolved: number
  unresolved: number
  demonstrated: number
  regressed: number
  insufficientEvidence: number
  notAssessed: number
  notAssessable: number
  stepsProposed: number
  stepsDismissed: number
}

/**
 * The canonical trajectory state. Arrays are sorted canonically BEFORE
 * serialization (twin recipe), so array order is itself deterministic.
 */
export interface FuturePathTrajectoryStateDTO {
  schemaVersion: number
  algorithmVersion: number
  goal: { goalId: string; domain: FuturePathDomain; scopeKey: string }
  requirements: FuturePathRequirementStateDTO[]
  coverage: FuturePathCoverageDTO
  /** Deterministically ordered actionable steps across all stages. */
  stages: FuturePathStepDTO[]
  /** Verbatim semantics notes carried inside every version. */
  notes: string[]
}

/** The volative envelope AROUND a trajectory version (never fingerprinted). */
export interface FuturePathTrajectoryMetaDTO {
  version: number
  stateFingerprint: string
  previousFingerprint: string | null
  twinSchemaVersion: number
  twinAlgorithmVersion: number
  twinSnapshotVersion: number | null
  twinStateFingerprint: string | null
  computedAt: string
  reproduced: boolean
  changeSummary: FuturePathChangeSummaryDTO | null
}

export interface FuturePathTrajectoryDTO extends FuturePathTrajectoryMetaDTO {
  state: FuturePathTrajectoryStateDTO
}

/**
 * Factual change summary recorded when one version supersedes another.
 * Bounded like the twin diff — never a progress label, never a prediction.
 */
export interface FuturePathChangeSummaryDTO {
  fromVersion: number | null
  toVersion: number
  requirementsAdded: Array<{ nodeId: string; label: string | null }>
  requirementsRemoved: Array<{ nodeId: string; label: string | null }>
  /** Per-requirement honest category transitions (bounded). */
  stateChanges: Array<{ nodeId: string; from: TwinTopicCategory | 'UNMAPPED'; to: TwinTopicCategory | 'UNMAPPED' }>
  stepsAdded: Array<{ key: string; kind: FuturePathStepKind }>
  stepsRemoved: Array<{ key: string; kind: FuturePathStepKind }>
  dismissedByLearner: string[]
  restoredByLearner: string[]
  reorderedByLearner: string[]
  twinSnapshotVersionFrom: number | null
  twinSnapshotVersionTo: number | null
  algorithmVersionFrom: number | null
  algorithmVersionTo: number
  truncated: boolean
}

/** Goal summary for the list surface (batched, bounded, no per-goal N+1). */
export interface FuturePathGoalSummaryDTO {
  id: string
  title: string
  status: FuturePathGoalStatus
  motivation: string | null
  outcomeNote: string | null
  targetDate: string | null
  domain: FuturePathDomain | null
  scopeKey: string | null
  scopeLabel: string | null
  createdAt: string
  updatedAt: string
  requirementCount: number
  /** Latest trajectory version summary (null = never computed). */
  trajectory: { version: number; stateFingerprint: string; computedAt: string; coverage: FuturePathCoverageDTO } | null
}

/** One append-only goal event. */
export interface FuturePathGoalEventDTO {
  id: string
  kind: string
  detail: Record<string, unknown> | null
  createdAt: string
}

/** Full goal detail returned by GET /api/learning/futurepath/[goalId]. */
export interface FuturePathGoalDetailDTO {
  goal: {
    id: string
    title: string
    status: FuturePathGoalStatus
    motivation: string | null
    outcomeNote: string | null
    targetDate: string | null
    domain: FuturePathDomain | null
    scopeKey: string | null
    scopeLabel: string | null
    createdAt: string
    updatedAt: string
  }
  trajectory: FuturePathTrajectoryDTO | null
  /** Latest verified twin snapshot anchor for the goal's scope (may be null). */
  twinAnchor: { version: number; stateFingerprint: string; twinSchemaVersion: number } | null
  events: FuturePathGoalEventDTO[]
  stages: ReadonlyArray<FuturePathStageDef>
  semantics: typeof FUTUREPATH_SEMANTICS
}

// ─── Semantics disclosure (rendered verbatim in the UI, pinned by tests) ───────

export const FUTUREPATH_SEMANTICS = {
  statedNote:
    'Goals, motivations, outcome notes and deadlines are what you stated. BEAN never infers your preferences, ambition, ability or plans.',
  requirementNote:
    'Requirements are concepts you chose from the real curriculum catalogues. The system never invents equivalences or prerequisites.',
  evidenceNote:
    'Requirement states come only from your recorded attempts through the same deterministic engines that power your knowledge map and digital twin. Reading, AI conversations, studio activity and simulations never establish mastery.',
  unknownNote:
    'Topics with no attempts are NOT ASSESSED — not zero. Topics with too few distinct answers are INSUFFICIENT EVIDENCE. Topics with no verified practice material are NOT ASSESSABLE. Unknown stays unknown.',
  sequenceNote:
    'The sequence follows evidence discipline: repair what is failing, establish evidence for unknowns, strengthen developing topics, then demonstrate. There are no predicted dates and no success probabilities.',
  controlNote:
    'You control the path: reorder steps inside a stage, dismiss steps you do not want, pause, resume, revise or delete the goal at any time. Every material change is recorded with an explanation.',
  progressNote:
    'Progress here is factual counting of evidence states, never a percentage of your goal and never a prediction.',
} as const

export const FUTUREPATH_STATUS_META: Record<FuturePathGoalStatus, { label: string; tone: string }> = {
  ACTIVE: { label: 'Active', tone: 'text-foreground' },
  PAUSED: { label: 'Paused', tone: 'text-muted-foreground' },
  COMPLETED: { label: 'Completed', tone: 'text-foreground' },
  ARCHIVED: { label: 'Archived', tone: 'text-muted-foreground' },
}

// ─── Validation schemas (route bodies) ─────────────────────────────────────────

const SLUG_PATTERN = /^[a-z0-9][a-z0-9-_]{0,127}$/

export const FUTUREPATH_GOAL_CAP = 12 // non-archived FuturePath goals per learner
export const FUTUREPATH_REQUIREMENT_CAP = 24 // requirements per goal
export const FUTUREPATH_EVENT_LIMIT = 30 // events returned on the detail surface
export const FUTUREPATH_LIST_CAP = 60 // goals returned on the list surface
export const FUTUREPATH_MAX_TITLE = 140
export const FUTUREPATH_MAX_TEXT = 600

export const futurePathCreateSchema = z.object({
  guestId: z.string().min(8).max(64),
  title: z.string().trim().min(3).max(FUTUREPATH_MAX_TITLE),
  motivation: z.string().trim().max(FUTUREPATH_MAX_TEXT).optional().nullable(),
  outcomeNote: z.string().trim().max(FUTUREPATH_MAX_TEXT).optional().nullable(),
  targetDate: z.string().datetime({ offset: true }).optional().nullable(),
  domain: z.enum(['EXAM', 'ACADEMIC']).optional().nullable(),
  scopeKey: z.string().regex(SLUG_PATTERN).max(128).optional().nullable(),
})

export const futurePathUpdateSchema = z.object({
  guestId: z.string().min(8).max(64),
  title: z.string().trim().min(3).max(FUTUREPATH_MAX_TITLE).optional(),
  motivation: z.string().trim().max(FUTUREPATH_MAX_TEXT).optional().nullable(),
  outcomeNote: z.string().trim().max(FUTUREPATH_MAX_TEXT).optional().nullable(),
  targetDate: z.string().datetime({ offset: true }).optional().nullable(),
  status: z.enum(['ACTIVE', 'PAUSED', 'COMPLETED', 'ARCHIVED']).optional(),
})

export const futurePathRequirementAddSchema = z.object({
  guestId: z.string().min(8).max(64),
  nodeId: z.string().min(1).max(400),
})

export const futurePathRequirementRemoveSchema = z.object({
  guestId: z.string().min(8).max(64),
  requirementId: z.string().min(1).max(64),
})

export const futurePathStepControlSchema = z.object({
  guestId: z.string().min(8).max(64),
  action: z.enum(['DISMISS', 'RESTORE', 'MOVE']),
  stepKey: z.string().min(1).max(420),
  /** MOVE: the learner-set position inside the stage (1..99). */
  position: z.number().int().min(1).max(99).optional(),
})

export { TWIN_SCHEMA_VERSION, TWIN_ALGORITHM_VERSION }
