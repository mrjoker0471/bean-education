// ─── BEAN FuturePath — pure deterministic engine (BEAN-FUTUREPATH-1) ───────────
// DB-free and time-free: everything here is a pure function of its inputs, so
// the same requirements + the same source evidence + the same algorithm version
// always produce the same canonical state and the same fingerprint, regardless
// of database row order or request order. Reuses the twin's canonical-JSON /
// sha256 fingerprint recipe verbatim (src/lib/learning/twin.ts).
//
// Non-negotiable truth rules (docs/BEAN-FUTUREPATH-1-AUDIT.md §4):
//   • Requirement evidence state is classified ONLY from the existing mastery
//     tables through the existing twin classifier — this engine never computes
//     mastery and never invents a score, percentage, date or probability.
//   • Requirements are learner-stated. Unresolved nodes stay UNMAPPED — the
//     engine never invents equivalences, prerequisites or replacement targets.
//   • Sequencing follows evidence discipline only (repair → establish →
//     strengthen → demonstrate). The graph has no prerequisite edges and none
//     are fabricated here.
//   • Learner controls (dismissals, within-stage ordering) survive
//     recomputation and are explained in the change summary.
//   • Unknown stays unknown: NOT_ASSESSED ≠ zero, INSUFFICIENT_EVIDENCE ≠ weak,
//     NOT_ASSESSABLE means no instrument exists yet.

import { fingerprintState, canonicalStateJson } from './twin'
import {
  FP_ALGORITHM_VERSION,
  FP_SCHEMA_VERSION,
  FP_STAGE_DEFS,
  FUTUREPATH_SEMANTICS,
  type FuturePathChangeSummaryDTO,
  type FuturePathCoverageDTO,
  type FuturePathDomain,
  type FuturePathGapKind,
  type FuturePathRequirementStateDTO,
  type FuturePathStageNumber,
  type FuturePathStepDTO,
  type FuturePathStepKind,
  type FuturePathTrajectoryStateDTO,
} from './futurepath-dto'
import { classifyTopicState } from './twin'
import { DIAGNOSTIC_MIN_BANK } from './diagnostics'
import { PRACTICE_MIN_QUESTIONS } from '../exam-coverage'
import { MIN_EVIDENCE_QUESTIONS } from './mastery-semantics'

/** Same defensive bound as the twin diff (MAX_TWIN_TOPIC_CHANGES = 200). */
const MAX_SUMMARY_ENTRIES = 200

/** Defensive bound on requirements processed per trajectory (matches the DB cap). */
const MAX_REQUIREMENTS = 24

// ─── Inputs ─────────────────────────────────────────────────────────────────────

/**
 * Verified learner state for one resolved requirement — the shape the existing
 * graph loaders produce (loadLearnerTopicState / loadAcademicLearnerState rows).
 */
export interface FuturePathEngineStateInput {
  masteryStatus: string
  accuracyPct: number | null
  distinctEvidence: number
  attemptCount: number
  correctDistinct: number
  statusReason: string | null
  lastActivityAt: string | null
  revisionDue: 'OVERDUE' | 'DUE_TODAY' | null
  repeatGapMistakes: number
  verifiedBank: number
}

export interface FuturePathEngineRequirementInput {
  requirementId: string
  nodeId: string
  /** Resolved catalogue topic id (null = the node no longer resolves). */
  refId: string | null
  /** Resolved catalogue label (null = unresolved). */
  label: string | null
}

/** Learner step controls carried over from the previous trajectory version. */
export interface FuturePathEngineControl {
  dismissed: boolean
  learnerOrder: number | null
}

export interface FuturePathEngineInput {
  goalId: string
  domain: FuturePathDomain
  scopeKey: string
  /** href of the existing learning surface the goal's domain deep-links into. */
  courseHref: string | null
  requirements: FuturePathEngineRequirementInput[]
  /** state per resolved refId (absent = no mastery row — honest NOT_ASSESSED basis). */
  stateByRefId: Map<string, FuturePathEngineStateInput>
  /** nodeIds with an ACTIVE proof of mastery (the existing proof flow). */
  proofedNodeIds: ReadonlySet<string>
  /** carried learner controls keyed by step key. */
  controls: ReadonlyMap<string, FuturePathEngineControl>
}

// ─── Gap classification (deterministic, evidence-first) ────────────────────────

interface GapClassification {
  gapKind: FuturePathGapKind
  category: FuturePathRequirementStateDTO['category']
  stepKind: FuturePathStepKind | null
  stage: FuturePathStageNumber | null
}

/**
 * Classify one RESOLVED requirement's honest gap and (optionally) its next
 * step. Order matters and is deliberate:
 *   due revision → repeat gaps → regression → evidence gap → strengthen →
 *   demonstrate. Bank gates mirror nextStepFor exactly (practice ≥ 4 verified
 *   questions, diagnostics ≥ 6, diagnostics exam-only).
 */
export function classifyRequirementGap(
  input: FuturePathEngineStateInput,
  domain: FuturePathDomain,
  hasActiveProof: boolean,
): GapClassification {
  const canPractice = input.verifiedBank >= PRACTICE_MIN_QUESTIONS
  const canDiagnose = domain === 'EXAM' && input.verifiedBank >= DIAGNOSTIC_MIN_BANK

  // The twin classifier stays the single truth for the category.
  const { category } = classifyTopicState({
    masteryStatus: input.masteryStatus,
    verifiedBank: input.verifiedBank,
  })

  // NOT_ASSESSABLE = no evidence row AND no verified bank — no instrument
  // exists to assess the topic, so nothing is actionable and nothing is
  // claimed. This check must come BEFORE the evidence-gap branch: a missing
  // instrument is not an evidence gap, it is an honest absence of tools.
  if (category === 'NOT_ASSESSABLE') {
    return { gapKind: 'NO_INSTRUMENT', category, stepKind: null, stage: null }
  }

  if (input.revisionDue) {
    return { gapKind: 'REVISION_DUE', category, stepKind: 'REVISE', stage: 1 }
  }
  if (input.repeatGapMistakes > 0) {
    return { gapKind: 'REPEAT_GAPS', category, stepKind: 'REVIEW_MISTAKES', stage: 1 }
  }
  if (input.masteryStatus === 'NEEDS_REVISION') {
    return { gapKind: 'REGRESSED', category, stepKind: canPractice ? 'PRACTICE' : null, stage: 1 }
  }
  if (input.masteryStatus === 'INSUFFICIENT_EVIDENCE' || input.masteryStatus === 'NOT_ASSESSED') {
    const stepKind: FuturePathStepKind | null = canDiagnose ? 'DIAGNOSTIC' : canPractice ? 'PRACTICE' : null
    return { gapKind: 'EVIDENCE_GAP', category, stepKind, stage: 2 }
  }
  if (input.masteryStatus === 'LEARNING' || input.masteryStatus === 'DEVELOPING') {
    return { gapKind: 'STRENGTHEN', category, stepKind: canPractice ? 'PRACTICE' : null, stage: 3 }
  }
  if (input.masteryStatus === 'STRONG') {
    if (hasActiveProof) return { gapKind: 'MAINTAINED', category, stepKind: null, stage: null }
    // The PROVE step deep-links the EXISTING proof flow, whose eligibility
    // requires at least one verified bank question — recommending an action
    // that will honestly refuse would be a bad recommendation, so gate here on
    // the same visibility (never a second eligibility rule with new numbers).
    if (input.verifiedBank < 1) return { gapKind: 'DEMONSTRATED', category, stepKind: null, stage: null }
    return { gapKind: 'DEMONSTRATED', category, stepKind: 'PROVE', stage: 4 }
  }
  return { gapKind: 'NO_INSTRUMENT', category, stepKind: null, stage: null }
}

/** Honest, factual reason for one step — derived only from the shown state. */
function reasonFor(kind: FuturePathStepKind, input: FuturePathEngineStateInput, domain: FuturePathDomain): string {
  const questions = input.distinctEvidence === 1 ? 'question' : 'questions'
  switch (kind) {
    case 'REVISE':
      return input.revisionDue === 'OVERDUE'
        ? `Spaced revision for this topic is overdue.`
        : `Spaced revision for this topic is due today.`
    case 'REVIEW_MISTAKES':
      return `${input.repeatGapMistakes} repeat-gap mistake${input.repeatGapMistakes === 1 ? '' : 's'} recorded on this topic.`
    case 'DIAGNOSTIC':
      return input.masteryStatus === 'NOT_ASSESSED'
        ? `No evidence yet and ${input.verifiedBank} verified questions are available — a diagnostic is the honest first step.`
        : `Only ${input.distinctEvidence} distinct ${questions} answered — a diagnostic of at least ${DIAGNOSTIC_MIN_BANK} questions reaches the evidence threshold.`
    case 'PRACTICE':
      if (input.masteryStatus === 'NEEDS_REVISION')
        return 'The latest results regressed below the revision line — practice rebuilds the topic.'
      if (input.masteryStatus === 'INSUFFICIENT_EVIDENCE')
        return `Not enough distinct answers yet (${input.distinctEvidence}) — practice builds toward the ${MIN_EVIDENCE_QUESTIONS}-question evidence threshold.`
      if (input.masteryStatus === 'NOT_ASSESSED')
        return 'No evidence yet; the verified bank is below the diagnostic minimum, so practice is the honest first step.'
      return 'Accuracy sits below the strong band — more distinct answers consolidate it.'
    case 'PROVE':
      return `Accuracy is strong across ${input.distinctEvidence} distinct ${questions} — you can issue a proof of mastery for this topic from your proofs surface.`
  }
}

function hrefFor(kind: FuturePathStepKind, refId: string, domain: FuturePathDomain, courseHref: string | null): string | null {
  if (kind === 'PROVE') return '#/learning' // the existing ProofsSection surface
  if (domain === 'EXAM') return `#/topic/${refId}`
  return courseHref ?? '#/learning' // academic practice lives on the course page
}

function stepLabel(kind: FuturePathStepKind, input: FuturePathEngineStateInput): string {
  switch (kind) {
    case 'REVISE':
      return input.revisionDue === 'OVERDUE' ? 'Revise this topic — it is due now' : 'Revise this topic — due today'
    case 'REVIEW_MISTAKES':
      return 'Review the mistakes you have repeated here'
    case 'DIAGNOSTIC':
      return 'Run a diagnostic to establish your baseline'
    case 'PROVE':
      return 'Issue your proof of mastery for this topic'
    case 'PRACTICE':
      if (input.masteryStatus === 'NEEDS_REVISION') return 'Rebuild this topic with practice'
      if (input.masteryStatus === 'LEARNING' || input.masteryStatus === 'DEVELOPING') return 'Practice this topic to strengthen it'
      return 'Practice this topic'
  }
}

function stepKeyOf(nodeId: string, kind: FuturePathStepKind): string {
  return `${nodeId}|${kind}`
}

// ─── Canonical state assembly ───────────────────────────────────────────────────

/**
 * Build the canonical trajectory state. Deterministic: requirements are sorted
 * by nodeId, steps are sorted by (stage, learnerOrder ?? default-position,
 * requirement insertion order, nodeId, kind) BEFORE serialization.
 */
export function buildTrajectoryState(input: FuturePathEngineInput): FuturePathTrajectoryStateDTO {
  const requirements: FuturePathRequirementStateDTO[] = []
  const steps: FuturePathStepDTO[] = []

  const bounded = [...input.requirements].slice(0, MAX_REQUIREMENTS)

  for (const req of bounded) {
    if (!req.refId) {
      // UNRESOLVED: the node no longer exists in the catalogue. Honest unknown —
      // no state is inferred, no step is proposed, nothing is renamed.
      requirements.push({
        requirementId: req.requirementId,
        nodeId: req.nodeId,
        refId: null,
        label: null,
        source: 'LEARNER_STATED',
        mapping: 'UNRESOLVED',
        category: null,
        gapKind: 'UNMAPPED',
        masteryStatus: null,
        accuracyPct: null,
        distinctEvidence: 0,
        correctDistinct: 0,
        attemptCount: 0,
        verifiedBank: 0,
        statusReason: null,
        lastActivityAt: null,
        revisionDue: null,
        repeatGapMistakes: 0,
        hasActiveProof: false,
        step: null,
      })
      continue
    }

    const state = input.stateByRefId.get(req.refId)
    const hasActiveProof = input.proofedNodeIds.has(req.nodeId)

    if (!state) {
      // Resolved in the catalogue but no mastery row exists: NOT_ASSESSED basis
      // with the real verified-bank count (the loaders return absent = no row).
      const synthetic: FuturePathEngineStateInput = {
        masteryStatus: 'NOT_ASSESSED',
        accuracyPct: null,
        distinctEvidence: 0,
        attemptCount: 0,
        correctDistinct: 0,
        statusReason: null,
        lastActivityAt: null,
        revisionDue: null,
        repeatGapMistakes: 0,
        verifiedBank: 0,
      }
      const classification = classifyRequirementGap(synthetic, input.domain, hasActiveProof)
      const requirement = assembleRequirement(req, synthetic, classification, hasActiveProof, input, steps)
      requirements.push(requirement)
      continue
    }

    const classification = classifyRequirementGap(state, input.domain, hasActiveProof)
    const requirement = assembleRequirement(req, state, classification, hasActiveProof, input, steps)
    requirements.push(requirement)
  }

  // Deterministic step ordering: stage asc → learner-set order first (asc) →
  // deterministic default (requirement nodeId + kind) for equal/absent orders.
  const defaultOrder = new Map<string, number>()
  requirements.forEach((r, i) => defaultOrder.set(r.nodeId, i))
  const ordered = [...steps].sort((a, b) => {
    if (a.stage !== b.stage) return a.stage - b.stage
    const ao = a.learnerOrder
    const bo = b.learnerOrder
    if (ao !== null && bo !== null && ao !== bo) return ao - bo
    if (ao !== null && bo === null) return -1
    if (ao === null && bo !== null) return 1
    const da = defaultOrder.get(a.nodeId) ?? Number.MAX_SAFE_INTEGER
    const db = defaultOrder.get(b.nodeId) ?? Number.MAX_SAFE_INTEGER
    if (da !== db) return da - db
    return a.key < b.key ? -1 : a.key > b.key ? 1 : 0
  })

  const coverage = coverageOf(requirements, ordered)

  return {
    schemaVersion: FP_SCHEMA_VERSION,
    algorithmVersion: FP_ALGORITHM_VERSION,
    goal: { goalId: input.goalId, domain: input.domain, scopeKey: input.scopeKey },
    requirements: [...requirements].sort((a, b) => (a.nodeId < b.nodeId ? -1 : a.nodeId > b.nodeId ? 1 : 0)),
    coverage,
    stages: ordered,
    notes: [
      FUTUREPATH_SEMANTICS.statedNote,
      FUTUREPATH_SEMANTICS.requirementNote,
      FUTUREPATH_SEMANTICS.evidenceNote,
      FUTUREPATH_SEMANTICS.unknownNote,
      FUTUREPATH_SEMANTICS.sequenceNote,
      FUTUREPATH_SEMANTICS.controlNote,
      FUTUREPATH_SEMANTICS.progressNote,
    ],
  }
}

function assembleRequirement(
  req: FuturePathEngineRequirementInput,
  state: FuturePathEngineStateInput,
  classification: GapClassification,
  hasActiveProof: boolean,
  input: FuturePathEngineInput,
  steps: FuturePathStepDTO[],
): FuturePathRequirementStateDTO {
  let step: FuturePathStepDTO | null = null
  if (classification.stepKind && classification.stage) {
    const key = stepKeyOf(req.nodeId, classification.stepKind)
    const control = input.controls.get(key)
    step = {
      key,
      nodeId: req.nodeId,
      requirementId: req.requirementId,
      kind: classification.stepKind,
      label: stepLabel(classification.stepKind, state),
      reason: reasonFor(classification.stepKind, state, input.domain),
      href: hrefFor(classification.stepKind, req.refId as string, input.domain, input.courseHref),
      stage: classification.stage,
      // Learner controls carried across recomputation: a dismissed step stays
      // dismissed (with its reason recorded in the version that dismissed it),
      // and a learner-set order survives until the learner changes it.
      status: control?.dismissed ? 'DISMISSED' : 'PROPOSED',
      learnerOrder: control?.learnerOrder ?? null,
    }
    steps.push(step)
  }

  return {
    requirementId: req.requirementId,
    nodeId: req.nodeId,
    refId: req.refId,
    label: req.label,
    source: 'LEARNER_STATED',
    mapping: 'RESOLVED',
    category: classification.category,
    gapKind: classification.gapKind,
    masteryStatus: state.masteryStatus,
    accuracyPct: state.accuracyPct,
    distinctEvidence: state.distinctEvidence,
    correctDistinct: state.correctDistinct,
    attemptCount: state.attemptCount,
    verifiedBank: state.verifiedBank,
    statusReason: state.statusReason,
    lastActivityAt: state.lastActivityAt,
    revisionDue: state.revisionDue,
    repeatGapMistakes: state.repeatGapMistakes,
    hasActiveProof,
    step,
  }
}

function coverageOf(requirements: FuturePathRequirementStateDTO[], steps: FuturePathStepDTO[]): FuturePathCoverageDTO {
  const coverage: FuturePathCoverageDTO = {
    requirements: requirements.length,
    resolved: 0,
    unresolved: 0,
    demonstrated: 0,
    regressed: 0,
    insufficientEvidence: 0,
    notAssessed: 0,
    notAssessable: 0,
    stepsProposed: 0,
    stepsDismissed: 0,
  }
  for (const r of requirements) {
    if (r.mapping === 'UNRESOLVED') {
      coverage.unresolved += 1
      continue
    }
    coverage.resolved += 1
    if (r.category === 'DEMONSTRATED') coverage.demonstrated += 1
    else if (r.category === 'REGRESSED') coverage.regressed += 1
    else if (r.category === 'INSUFFICIENT_EVIDENCE') coverage.insufficientEvidence += 1
    else if (r.category === 'NOT_ASSESSED') coverage.notAssessed += 1
    else if (r.category === 'NOT_ASSESSABLE') coverage.notAssessable += 1
  }
  for (const s of steps) {
    if (s.status === 'DISMISSED') coverage.stepsDismissed += 1
    else coverage.stepsProposed += 1
  }
  return coverage
}

/** Extract the learner controls a new computation must carry forward. */
export function extractControls(state: FuturePathTrajectoryStateDTO | null): Map<string, FuturePathEngineControl> {
  const controls = new Map<string, FuturePathEngineControl>()
  if (!state) return controls
  for (const step of state.stages) {
    controls.set(step.key, { dismissed: step.status === 'DISMISSED', learnerOrder: step.learnerOrder })
  }
  return controls
}

// ─── Factual change summary ──────────────────────────────────────────────────────

/**
 * Field-level factual diff between two canonical states (the diffTwinStates
 * discipline): transitions only, no progress labels, no predictions, bounded.
 */
export function diffTrajectoryStates(
  from: FuturePathTrajectoryStateDTO | null,
  to: FuturePathTrajectoryStateDTO,
  learnerActions: { dismissed: string[]; restored: string[]; reordered: string[] } = { dismissed: [], restored: [], reordered: [] },
  fromVersion: number | null = null,
  toVersion: number = 0,
): FuturePathChangeSummaryDTO {
  const summary: FuturePathChangeSummaryDTO = {
    fromVersion,
    toVersion,
    requirementsAdded: [],
    requirementsRemoved: [],
    stateChanges: [],
    stepsAdded: [],
    stepsRemoved: [],
    dismissedByLearner: learnerActions.dismissed,
    restoredByLearner: learnerActions.restored,
    reorderedByLearner: learnerActions.reordered,
    twinSnapshotVersionFrom: null,
    twinSnapshotVersionTo: null,
    algorithmVersionFrom: from?.algorithmVersion ?? null,
    algorithmVersionTo: to.algorithmVersion,
    truncated: false,
  }

  const prevById = new Map((from?.requirements ?? []).map(r => [r.nodeId, r]))
  const nextById = new Map(to.requirements.map(r => [r.nodeId, r]))

  const push = <T>(arr: T[], value: T) => {
    if (arr.length < MAX_SUMMARY_ENTRIES) arr.push(value)
    else summary.truncated = true
  }

  for (const [nodeId, next] of nextById) {
    const prev = prevById.get(nodeId)
    if (!prev) {
      push(summary.requirementsAdded, { nodeId, label: next.label })
      continue
    }
    const fromCat: FuturePathChangeSummaryDTO['stateChanges'][number]['from'] = prev.mapping === 'UNRESOLVED' ? 'UNMAPPED' : (prev.category ?? 'UNMAPPED')
    const toCat: FuturePathChangeSummaryDTO['stateChanges'][number]['to'] = next.mapping === 'UNRESOLVED' ? 'UNMAPPED' : (next.category ?? 'UNMAPPED')
    if (fromCat !== toCat) push(summary.stateChanges, { nodeId, from: fromCat, to: toCat })
  }
  for (const [nodeId, prev] of prevById) {
    if (!nextById.has(nodeId)) {
      push(summary.requirementsRemoved, { nodeId, label: prev.label })
    }
  }

  const prevSteps = new Map((from?.stages ?? []).map(s => [s.key, s]))
  for (const s of to.stages) {
    const prev = prevSteps.get(s.key)
    if (!prev) push(summary.stepsAdded, { key: s.key, kind: s.kind })
  }
  for (const [key, prev] of prevSteps) {
    if (!to.stages.some(s => s.key === key)) push(summary.stepsRemoved, { key, kind: prev.kind })
  }

  return summary
}

// ─── Persistence-facing helpers ─────────────────────────────────────────────────

export interface FuturePathReconcileResult {
  state: FuturePathTrajectoryStateDTO
  stateJson: string
  stateFingerprint: string
  changed: boolean
}

/** Compute, fingerprint and canonically serialize — the exact bytes to store. */
export function computeTrajectory(input: FuturePathEngineInput): FuturePathReconcileResult {
  const state = buildTrajectoryState(input)
  const stateJson = canonicalStateJson(state)
  const stateFingerprint = fingerprintState(state)
  return { state, stateJson, stateFingerprint, changed: true }
}

export { FP_STAGE_DEFS, FP_SCHEMA_VERSION, FP_ALGORITHM_VERSION }
