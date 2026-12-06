// ─── Simulation Universe — pure engine (SIMULATION-UNIVERSE-1) ─────────────────
// DB-free and time-free: every function here is a deterministic rule over its
// inputs, unit-testable in isolation. The service layer owns persistence; this
// module owns the rules:
//
//   • sanitization — runner payloads never carry tier/feedback/consequence
//   • progression — the next decision is the first undecided point in
//     definition order; committed decisions cannot be altered
//   • evaluation — deterministic rubric over recorded decisions; undecided
//     points are honest SKIPPED gaps; no mastery vocabulary anywhere
//
// This module NEVER imports the db and NEVER touches mastery/proof/graph-write
// machinery. Alignment uses only the graph node-id grammar validators.

import {
  SIMULATION_UNPROVEN_NOTE,
  type ScenarioCriterion,
  type ScenarioDecisionPoint,
  type ScenarioDefinition,
  type ScenarioOutcomeDecisionDTO,
  type ScenarioOutcomeDTO,
  type ScenarioOutcomeTier,
  type ScenarioRunStateDTO,
  type SanitizedDecisionPointDTO,
  type ScenarioTier,
} from './dto'

// ─── Recorded decision evidence shape (decisionsJson) ──────────────────────────

export interface RecordedDecision {
  optionId: string
  recordedAt: string // ISO timestamp of the recorded act
}

export type RecordedDecisionsMap = Record<string, RecordedDecision>

export function parseRecordedDecisions(json: string | null | undefined): RecordedDecisionsMap {
  if (!json) return {}
  try {
    const parsed: unknown = JSON.parse(json)
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const out: RecordedDecisionsMap = {}
    for (const [decisionId, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        const v = value as Record<string, unknown>
        if (typeof v.optionId === 'string' && typeof v.recordedAt === 'string') {
          out[decisionId] = { optionId: v.optionId, recordedAt: v.recordedAt }
        }
      }
    }
    return out
  } catch {
    return {}
  }
}

// ─── Sanitization (answer secrecy for rubric content) ──────────────────────────

/** Runner view of a decision point — options carry ids and labels ONLY. */
export function sanitizeDecisionPoint(
  decision: ScenarioDecisionPoint,
  index: number,
): SanitizedDecisionPointDTO {
  return {
    id: decision.id,
    index,
    prompt: decision.prompt,
    context: decision.context,
    options: decision.options.map(o => ({ id: o.id, label: o.label })),
  }
}

// ─── Progression ───────────────────────────────────────────────────────────────

/** First undecided decision point in definition order, or null when complete. */
export function nextUndecidedDecision(
  definition: Pick<ScenarioDefinition, 'decisionPoints'>,
  recorded: RecordedDecisionsMap,
): { decision: ScenarioDecisionPoint; index: number } | null {
  for (let i = 0; i < definition.decisionPoints.length; i++) {
    const d = definition.decisionPoints[i]
    if (!recorded[d.id]) return { decision: d, index: i }
  }
  return null
}

export type DecisionRecordCheck =
  | { ok: true; decision: ScenarioDecisionPoint; option: ScenarioDefinition['decisionPoints'][number]['options'][number] }
  | { ok: false; reason: 'UNKNOWN_DECISION' | 'UNKNOWN_OPTION' | 'ALREADY_DECIDED' | 'NOT_NEXT'; expectedDecisionId?: string }

/**
 * Validate a commit against progression rules:
 *   • the decision must exist in the pinned definition version
 *   • the option must exist for that decision
 *   • the decision must be the NEXT undecided point (strict sequence);
 *     replaying the identical already-recorded decision is idempotent-eligible
 *     (the service handles the replay shortcut before calling when a distinct
 *     option is rejected here).
 */
export function checkDecisionRecord(
  definition: Pick<ScenarioDefinition, 'decisionPoints'>,
  recorded: RecordedDecisionsMap,
  decisionId: string,
  optionId: string,
): DecisionRecordCheck {
  const decision = definition.decisionPoints.find(d => d.id === decisionId)
  if (!decision) return { ok: false, reason: 'UNKNOWN_DECISION' }
  const option = decision.options.find(o => o.id === optionId)
  if (!option) return { ok: false, reason: 'UNKNOWN_OPTION' }
  const next = nextUndecidedDecision(definition, recorded)
  const expectedId = next?.decision.id
  if (next && next.decision.id !== decisionId) {
    return { ok: false, reason: 'NOT_NEXT', expectedDecisionId: expectedId }
  }
  if (!next) {
    // Every point decided — the only acceptable replay is the LAST decision.
    const last = definition.decisionPoints[definition.decisionPoints.length - 1]
    if (last.id === decisionId) return { ok: true, decision, option }
    return { ok: false, reason: 'NOT_NEXT', expectedDecisionId: last.id }
  }
  return { ok: true, decision, option }
}

// ─── Deterministic evaluation ──────────────────────────────────────────────────

const EMPTY_TIER_COUNTS: Record<ScenarioOutcomeTier, number> = {
  MODEL: 0,
  ACCEPTABLE: 0,
  POOR: 0,
  SKIPPED: 0,
}

/**
 * Honest decision-quality phrase for the tier distribution. Deliberately
 * plain-language, participation-aware, and free of mastery vocabulary — the
 * banned-words scan in the tests pins this.
 */
export function decisionQualityLabel(counts: Record<ScenarioOutcomeTier, number>, decided: number): string {
  if (decided === 0) return 'No decisions recorded in this run — every decision point is an honest gap.'
  const total = decided
  const model = counts.MODEL
  if (model === total) return `Consistently sound decisions: all ${total} recorded decision${total === 1 ? '' : 's'} sat in the model band of the published rubric.`
  if (model >= Math.ceil(total / 2)) return `Mostly sound decisions: ${model} of ${total} recorded decision${total === 1 ? '' : 's'} sat in the model band, with the rest spread across acceptable or poor bands.`
  if (counts.POOR > 0 && counts.POOR >= counts.ACCEPTABLE) {
    return `Mixed decisions: ${model} of ${total} reached the model band and ${counts.POOR} landed in the poor band — the per-decision feedback below explains each judgement.`
  }
  return `Mixed decisions: ${model} of ${total} reached the model band; the rest were acceptable or poor — the per-decision feedback below explains each judgement.`
}

/**
 * Deterministic, server-authoritative evaluation of a run against the pinned
 * definition version. Undecided decision points are honest SKIPPED gaps with
 * no fabricated feedback. Ordering follows definition order (canonical).
 */
export function evaluateScenarioRun(
  definition: ScenarioDefinition,
  recorded: RecordedDecisionsMap,
  meta: { runId: string; completedAt: string; alignments: ScenarioOutcomeDTO['alignments'] },
): ScenarioOutcomeDTO {
  const tierCounts: Record<ScenarioOutcomeTier, number> = { ...EMPTY_TIER_COUNTS }
  const perCriteria = new Map<string, ScenarioOutcomeDTO['criteriaSummary'][number]>()
  for (const c of definition.criteria) {
    perCriteria.set(c.id, { criteriaId: c.id, label: c.label, model: 0, acceptable: 0, poor: 0, skipped: 0 })
  }

  const perDecision: ScenarioOutcomeDecisionDTO[] = definition.decisionPoints.map((decision, index) => {
    const rec = recorded[decision.id]
    const chosen = rec ? decision.options.find(o => o.id === rec.optionId) ?? null : null
    const tier: ScenarioOutcomeTier = chosen ? chosen.tier : 'SKIPPED'
    tierCounts[tier]++
    const modelOption = decision.options.find(o => o.tier === 'MODEL') ?? decision.options[0]
    for (const cid of decision.criteria) {
      const row = perCriteria.get(cid)
      if (row) {
        if (tier === 'SKIPPED') row.skipped++
        else row[tier === 'MODEL' ? 'model' : tier === 'ACCEPTABLE' ? 'acceptable' : 'poor']++
      }
    }
    return {
      decisionId: decision.id,
      index,
      prompt: decision.prompt,
      chosenOptionId: chosen?.id ?? null,
      chosenOptionLabel: chosen?.label ?? null,
      tier,
      feedback: chosen?.feedback ?? null,
      consequence: chosen?.consequence ?? null,
      modelFeedback: modelOption.feedback,
      criteria: [...decision.criteria],
    }
  })

  const decided = definition.decisionPoints.length - tierCounts.SKIPPED
  const criteriaSummary = definition.criteria.map(c => perCriteria.get(c.id)!).filter(Boolean)

  return {
    runId: meta.runId,
    scenarioId: definition.id,
    scenarioVersion: definition.version,
    scenarioTitle: definition.title,
    decidedCount: decided,
    skippedCount: tierCounts.SKIPPED,
    tierCounts,
    criteriaSummary,
    decisionQualityLabel: decisionQualityLabel(tierCounts, decided),
    perDecision,
    unprovenNote: SIMULATION_UNPROVEN_NOTE,
    alignments: meta.alignments,
    completedAt: meta.completedAt,
  }
}

// ─── Run-state assembly (sanitized) ────────────────────────────────────────────

export function assembleRunState(
  definition: ScenarioDefinition,
  recorded: RecordedDecisionsMap,
  meta: {
    runId: string
    status: ScenarioRunStateDTO['status']
    completedAt: Date | null
    serverNow: number
  },
): ScenarioRunStateDTO {
  const next = meta.status === 'IN_PROGRESS' ? nextUndecidedDecision(definition, recorded) : null
  return {
    runId: meta.runId,
    scenarioId: definition.id,
    scenarioVersion: definition.version,
    decisionCount: definition.decisionPoints.length,
    recordedCount: definition.decisionPoints.filter(d => !!recorded[d.id]).length,
    status: meta.status,
    nextDecision: next ? sanitizeDecisionPoint(next.decision, next.index) : null,
    completedAt: meta.completedAt ? meta.completedAt.toISOString() : null,
    serverNow: meta.serverNow,
  }
}

// ─── Definition integrity helpers (registry load-time) ────────────────────────

/**
 * Structural integrity checks beyond zod shape: unique decision/option/criteria
 * ids, every decision's criteria subset exists, every criterion is probed at
 * least once, and every decision has exactly one MODEL option (the review
 * reference). Returns a list of human-readable violations (empty = valid).
 */
export function definitionIntegrityViolations(def: ScenarioDefinition): string[] {
  const violations: string[] = []
  const seenDecisions = new Set<string>()
  for (const d of def.decisionPoints) {
    if (seenDecisions.has(d.id)) violations.push(`duplicate decision id ${d.id}`)
    seenDecisions.add(d.id)
    const seenOptions = new Set<string>()
    for (const o of d.options) {
      if (seenOptions.has(o.id)) violations.push(`decision ${d.id}: duplicate option id ${o.id}`)
      seenOptions.add(o.id)
    }
    const modelCount = d.options.filter(o => o.tier === 'MODEL').length
    if (modelCount !== 1) violations.push(`decision ${d.id}: exactly one MODEL option required, found ${modelCount}`)
    for (const cid of d.criteria) {
      if (!def.criteria.some(c => c.id === cid)) violations.push(`decision ${d.id}: unknown criteria id ${cid}`)
    }
  }
  const probed = new Set(def.decisionPoints.flatMap(d => d.criteria))
  for (const c of def.criteria) {
    if (!probed.has(c.id)) violations.push(`criterion ${c.id} is never probed by any decision`)
  }
  return violations
}

export type { ScenarioCriterion }
