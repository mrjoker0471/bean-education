// ─── Simulation Universe — DTO contracts and validation (SIMULATION-UNIVERSE-1) ─
// Contracts for the isolated scenario assessment contract. Scenario decisions
// are NEVER Attempt rows and NEVER mastery evidence: the only outputs of a run
// are decision-quality summaries (MODEL / ACCEPTABLE / POOR / SKIPPED) with an
// explicit "what this does not prove" disclosure. No mastery vocabulary
// ("mastered", "strong", "certified") may appear in any outcome label.
//
// Rubric secrecy: `tier`, `feedback` and `consequence` are server-side fields.
// The client receives them for an option only after the learner commits that
// option, and only for the chosen option; full review unlocks at completion.

import { z } from 'zod'

export const SIMULATION_SCHEMA_VERSION = 1
export const SIMULATION_ALGORITHM_VERSION = 1

/** Rubric tiers — a decision option's quality band, never a mastery band. */
export type ScenarioTier = 'MODEL' | 'ACCEPTABLE' | 'POOR'
export const SCENARIO_TIERS: readonly ScenarioTier[] = ['MODEL', 'ACCEPTABLE', 'POOR']
/** An undecided decision point is an honest gap, never a wrong answer. */
export type ScenarioOutcomeTier = ScenarioTier | 'SKIPPED'
export const SCENARIO_OUTCOME_TIERS: readonly ScenarioOutcomeTier[] = [...SCENARIO_TIERS, 'SKIPPED']

export const SIMULATION_RUN_STATUS = {
  IN_PROGRESS: 'IN_PROGRESS',
  COMPLETED: 'COMPLETED',
  ABANDONED: 'ABANDONED',
} as const
export type SimulationRunStatus = (typeof SIMULATION_RUN_STATUS)[keyof typeof SIMULATION_RUN_STATUS]

// ─── Definition validation ──────────────────────────────────────────────────────

const SLUG_ID = /^[a-z0-9][a-z0-9-]{1,63}$/

const scenarioProvenanceSchema = z.object({
  kind: z.literal('BEAN_ORIGINAL'),
  note: z.string().min(8).max(300),
})

const scenarioOptionSchema = z.object({
  id: z.string().regex(SLUG_ID),
  label: z.string().min(1).max(400),
  /** Contextual narrative: what happens next when this option is chosen. */
  consequence: z.string().min(1).max(1200),
  /** Rubric feedback: why this choice sits in its tier. */
  feedback: z.string().min(1).max(1200),
  tier: z.enum(['MODEL', 'ACCEPTABLE', 'POOR']),
})

const scenarioDecisionPointSchema = z.object({
  id: z.string().regex(SLUG_ID),
  prompt: z.string().min(1).max(1500),
  context: z.string().max(2000).optional(),
  options: z.array(scenarioOptionSchema).min(2).max(5),
  /** Subset of the scenario's criteria ids this decision probes. */
  criteria: z.array(z.string().regex(SLUG_ID)).min(1).max(4),
})

const scenarioCriterionSchema = z.object({
  id: z.string().regex(SLUG_ID),
  label: z.string().min(1).max(80),
  description: z.string().min(1).max(400),
})

const scenarioAlignmentSchema = z.object({
  domain: z.enum(['EXAM', 'ACADEMIC']),
  /** Topic-depth graph node id — grammar-validated against the graph parsers at load. */
  nodeId: z.string().min(5).max(200),
})

export const scenarioDefinitionSchema = z.object({
  id: z.string().regex(/^su1-[a-z0-9-]{3,60}$/),
  version: z.number().int().min(1),
  title: z.string().min(3).max(120),
  summary: z.string().min(10).max(600),
  estMinutes: z.number().int().min(3).max(45),
  difficulty: z.enum(['FOUNDATIONAL', 'APPLIED']),
  objectives: z.array(z.string().min(5).max(300)).min(2).max(6),
  criteria: z.array(scenarioCriterionSchema).min(2).max(6),
  alignments: z.array(scenarioAlignmentSchema).min(1).max(4),
  provenance: scenarioProvenanceSchema,
  decisionPoints: z.array(scenarioDecisionPointSchema).min(3).max(8),
})

export type ScenarioProvenance = z.infer<typeof scenarioProvenanceSchema>
export type ScenarioCriterion = z.infer<typeof scenarioCriterionSchema>
export type ScenarioAlignment = z.infer<typeof scenarioAlignmentSchema>
export type ScenarioDecisionOption = z.infer<typeof scenarioOptionSchema>
export type ScenarioDecisionPoint = z.infer<typeof scenarioDecisionPointSchema>
export type ScenarioDefinition = z.infer<typeof scenarioDefinitionSchema>

// ─── Client-facing DTOs ─────────────────────────────────────────────────────────

/** Discovery card — content only, no learner data, no decision content. */
export interface ScenarioSummaryDTO {
  id: string
  version: number
  title: string
  summary: string
  estMinutes: number
  difficulty: ScenarioDefinition['difficulty']
  objectivesCount: number
  decisionCount: number
  criteriaLabels: string[]
  alignments: ScenarioAlignmentResolutionDTO[]
  provenance: ScenarioProvenance
}

export interface ScenarioAlignmentResolutionDTO {
  domain: 'EXAM' | 'ACADEMIC'
  nodeId: string
  /** Resolved catalogue label at read time; null when unresolvable (honest absence). */
  label: string | null
  resolved: boolean
  /** Deep link into the existing experience for a resolved alignment
   *  (#/topic/<topicId> for exam topics — the topic view carries the practice
   *  and diagnostic entries; #/academic/course/<slug> for academic courses).
   *  Null when unresolvable — never a fabricated destination. */
  linkHref: string | null
}

/** Detail view — adds full objectives + transparent rubric; still no decision content. */
export interface ScenarioDetailDTO extends ScenarioSummaryDTO {
  objectives: string[]
  criteria: ScenarioCriterion[]
}

/** A decision point as the runner sees it — options carry ids and labels ONLY. */
export interface SanitizedDecisionPointDTO {
  id: string
  index: number // 0-based position in the scenario sequence
  prompt: string
  context?: string
  options: { id: string; label: string }[]
}

/** Returned after a committed choice — reveals rubric only for the chosen option. */
export interface DecisionCommittedDTO {
  decisionId: string
  optionId: string
  tier: ScenarioTier
  feedback: string
  consequence: string
  /** Set on a duplicate commit of the identical decision (idempotent replay). */
  duplicate?: boolean
  /** Set on 409: the decision the server actually expects next. */
  expectedDecisionId?: string
}

export interface ScenarioRunStateDTO {
  runId: string
  scenarioId: string
  scenarioVersion: number
  decisionCount: number
  recordedCount: number
  status: SimulationRunStatus
  /** The next undecided decision point (sanitized); null when every point is decided. */
  nextDecision: SanitizedDecisionPointDTO | null
  completedAt: string | null
  serverNow: number
}

export interface ScenarioRunSummaryDTO {
  runId: string
  scenarioId: string
  scenarioTitle: string
  scenarioVersion: number
  status: SimulationRunStatus
  recordedCount: number
  decisionCount: number
  startedAt: string
  completedAt: string | null
}

export interface ScenarioRunListDTO {
  runs: ScenarioRunSummaryDTO[]
  truncated: boolean
}

/** Per-decision review row — full rubric reveal, completion-gated. */
export interface ScenarioOutcomeDecisionDTO {
  decisionId: string
  index: number
  prompt: string
  chosenOptionId: string | null
  chosenOptionLabel: string | null
  tier: ScenarioOutcomeTier
  feedback: string | null
  consequence: string | null
  /** Rubric reference: the MODEL-tier option's feedback, for honest comparison. */
  modelFeedback: string
  criteria: string[]
}

export interface ScenarioCriterionSummaryDTO {
  criteriaId: string
  label: string
  model: number
  acceptable: number
  poor: number
  skipped: number
}

export interface ScenarioOutcomeDTO {
  runId: string
  scenarioId: string
  scenarioVersion: number
  scenarioTitle: string
  decidedCount: number
  skippedCount: number
  tierCounts: Record<ScenarioOutcomeTier, number>
  criteriaSummary: ScenarioCriterionSummaryDTO[]
  /** Honest decision-quality phrase — never mastery vocabulary. */
  decisionQualityLabel: string
  perDecision: ScenarioOutcomeDecisionDTO[]
  /** Explicit non-mastery disclosure rendered with every outcome. */
  unprovenNote: string
  alignments: ScenarioAlignmentResolutionDTO[]
  completedAt: string
}

/** Envelope for begin/resume. */
export interface ScenarioRunBeginDTO {
  runId: string
  scenarioId: string
  scenarioVersion: number
  resumed: boolean
  state: ScenarioRunStateDTO
}

// ─── Semantics disclosure (rendered verbatim in the UI) ────────────────────────

export const SIMULATION_SEMANTICS_NOTE =
  'Simulation scenarios are decision practice. Outcome summaries describe the quality of the decisions you made inside the scenario. They are not mastery, grades, or exam results — evidence of what you know comes only from answered questions in practice and diagnostics.'

/** The exact non-mastery sentence embedded in every outcome DTO. */
export const SIMULATION_UNPROVEN_NOTE =
  'This outcome does not prove mastery of the aligned topics. What remains unproven: whether you can answer verified exam questions on them — practice and diagnostics on the aligned topics are the instruments that establish that.'
