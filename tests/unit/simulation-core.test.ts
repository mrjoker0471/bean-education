import { describe, it, expect } from 'bun:test'

// ─── Simulation Universe — pure engine + registry integrity (SIMULATION-UNIVERSE-1) ──
// Everything here is DB-free: the registry validates at load (schema shape,
// structural integrity, topic-depth graph grammar), the engine sanitizes
// strictly (no tier/feedback/consequence ever reaches a runner payload),
// progression is strict-sequence with idempotent replay, and evaluation is
// deterministic with honest SKIPPED gaps and NO mastery vocabulary anywhere.

import { SIMULATION_SCENARIOS, getScenarioDefinition, listScenarioDefinitions } from '@/lib/simulation/scenarios'
import {
  checkDecisionRecord,
  decisionQualityLabel,
  definitionIntegrityViolations,
  evaluateScenarioRun,
  nextUndecidedDecision,
  parseRecordedDecisions,
  sanitizeDecisionPoint,
} from '@/lib/simulation/engine'
import { parseExamNodeId, parseAcademicNodeId } from '@/lib/learning/graph'
import { SIMULATION_SEMANTICS_NOTE, SIMULATION_UNPROVEN_NOTE } from '@/lib/simulation/dto'

const FIRST = SIMULATION_SCENARIOS[0]

/** Malformed definitions used to prove the registry would reject them. */
function brokenDefinition(): Parameters<typeof definitionIntegrityViolations>[0] {
  return {
    ...FIRST,
    decisionPoints: FIRST.decisionPoints.map((d, i) =>
      i === 0 ? { ...d, options: d.options.map(o => ({ ...o, tier: 'MODEL' as const })) } : d,
    ),
  }
}

describe('simulation registry — validation at load', () => {
  it('loads exactly three validated scenarios', () => {
    expect(SIMULATION_SCENARIOS.length).toBe(3)
    expect(listScenarioDefinitions().length).toBe(3)
  })

  it('every scenario passes structural integrity (unique ids, one MODEL option, criteria coverage)', () => {
    for (const def of SIMULATION_SCENARIOS) {
      expect(definitionIntegrityViolations(def)).toEqual([])
    }
  })

  it('every scenario has 3–8 decision points with 2–5 options', () => {
    for (const def of SIMULATION_SCENARIOS) {
      expect(def.decisionPoints.length).toBeGreaterThanOrEqual(3)
      expect(def.decisionPoints.length).toBeLessThanOrEqual(8)
      for (const d of def.decisionPoints) {
        expect(d.options.length).toBeGreaterThanOrEqual(2)
        expect(d.options.length).toBeLessThanOrEqual(5)
      }
    }
  })

  it('every alignment is a topic-depth node in the graph grammar (no second grammar)', () => {
    for (const def of SIMULATION_SCENARIOS) {
      for (const a of def.alignments) {
        if (a.domain === 'EXAM') {
          const parsed = parseExamNodeId(a.nodeId)
          expect(parsed).not.toBeNull()
          expect(parsed!.topic).toBeDefined()
          expect(parsed!.unit).toBeDefined()
          expect(parsed!.subject).toBeDefined()
          expect(parsed!.stage).toBeDefined()
        } else {
          const parsed = parseAcademicNodeId(a.nodeId)
          expect(parsed).not.toBeNull()
        }
      }
    }
  })

  it('every scenario carries explicit BEAN_ORIGINAL provenance', () => {
    for (const def of SIMULATION_SCENARIOS) {
      expect(def.provenance.kind).toBe('BEAN_ORIGINAL')
      expect(def.provenance.note.length).toBeGreaterThan(8)
    }
  })

  it('tier positions never follow a fixed pattern (position must not leak quality)', () => {
    // Collect the MODEL option index per decision; the three scenarios together
    // must exercise more than one position per scenario index.
    for (const def of SIMULATION_SCENARIOS) {
      const positions = def.decisionPoints.map(d => d.options.findIndex(o => o.tier === 'MODEL'))
      expect(new Set(positions).size).toBeGreaterThan(1)
    }
  })

  it('getScenarioDefinition resolves by id and pins version', () => {
    expect(getScenarioDefinition(FIRST.id)).not.toBeNull()
    expect(getScenarioDefinition(FIRST.id, FIRST.version)).not.toBeNull()
    expect(getScenarioDefinition(FIRST.id, FIRST.version + 1)).toBeNull()
    expect(getScenarioDefinition('su1-does-not-exist')).toBeNull()
  })

  it('integrity violations are detected on a deliberately broken definition', () => {
    const violations = definitionIntegrityViolations(brokenDefinition())
    expect(violations.length).toBeGreaterThan(0)
    expect(violations.some(v => v.includes('exactly one MODEL option'))).toBe(true)
  })
})

describe('simulation engine — sanitization (rubric secrecy)', () => {
  it('runner payloads carry option ids and labels only', () => {
    const d = FIRST.decisionPoints[0]
    const s = sanitizeDecisionPoint(d, 0)
    expect(s.id).toBe(d.id)
    expect(s.index).toBe(0)
    expect(s.prompt).toBe(d.prompt)
    expect(s.options.length).toBe(d.options.length)
    const json = JSON.stringify(s)
    for (const o of d.options) {
      expect(json).not.toContain(o.feedback)
      expect(json).not.toContain(o.consequence)
      expect(json).not.toContain(o.tier)
    }
  })

  it('parseRecordedDecisions ignores malformed evidence (never crashes on tampered JSON)', () => {
    expect(parseRecordedDecisions(null)).toEqual({})
    expect(parseRecordedDecisions('not-json')).toEqual({})
    expect(parseRecordedDecisions('[1,2]')).toEqual({})
    expect(parseRecordedDecisions('{"d1":{"optionId":"x"}}')).toEqual({}) // missing recordedAt
    const ok = parseRecordedDecisions('{"d1":{"optionId":"x","recordedAt":"2026-01-01T00:00:00.000Z"}}')
    expect(ok.d1?.optionId).toBe('x')
  })
})

describe('simulation engine — progression (strict sequence, immutable commits)', () => {
  const def = FIRST

  it('the next undecided decision is the first point without a record', () => {
    const next = nextUndecidedDecision(def, {})
    expect(next?.decision.id).toBe(def.decisionPoints[0].id)
    const recorded = { [def.decisionPoints[0].id]: { optionId: def.decisionPoints[0].options[0].id, recordedAt: '2026-01-01T00:00:00.000Z' } }
    expect(nextUndecidedDecision(def, recorded)?.decision.id).toBe(def.decisionPoints[1].id)
  })

  it('rejects unknown decisions and unknown options', () => {
    expect(checkDecisionRecord(def, {}, 'nope', 'x').ok).toBe(false)
    const d0 = def.decisionPoints[0]
    expect(checkDecisionRecord(def, {}, d0.id, 'nope').ok).toBe(false)
  })

  it('enforces strict sequence: a future decision gets NOT_NEXT with the expected id', () => {
    const future = def.decisionPoints[1]
    const check = checkDecisionRecord(def, {}, future.id, future.options[0].id)
    expect(check.ok).toBe(false)
    if (!check.ok) {
      expect(check.reason).toBe('NOT_NEXT')
      expect(check.expectedDecisionId).toBe(def.decisionPoints[0].id)
    }
  })

  it('an already-committed decision cannot be changed (never overwritten)', () => {
    const d0 = def.decisionPoints[0]
    const recorded = { [d0.id]: { optionId: d0.options[0].id, recordedAt: '2026-01-01T00:00:00.000Z' } }
    const check = checkDecisionRecord(def, recorded, d0.id, d0.options[1].id)
    expect(check.ok).toBe(false)
    if (!check.ok) expect(check.reason).toBe('NOT_NEXT')
  })
})

describe('simulation engine — deterministic evaluation', () => {
  const def = SIMULATION_SCENARIOS[2] // survey-numbers: 5 decisions
  const modelChoices = def.decisionPoints.map(d => ({
    [d.id]: { optionId: d.options.find(o => o.tier === 'MODEL')!.id, recordedAt: '2026-01-01T00:00:00.000Z' },
  })).reduce((a, b) => ({ ...a, ...b }), {})

  const meta = { runId: 'run-x', completedAt: '2026-01-01T00:00:00.000Z', alignments: [] as never[] }

  it('all-model choices produce all MODEL counts and the consistent label', () => {
    const a = evaluateScenarioRun(def, modelChoices, meta)
    expect(a.tierCounts.MODEL).toBe(5)
    expect(a.tierCounts.ACCEPTABLE).toBe(0)
    expect(a.tierCounts.POOR).toBe(0)
    expect(a.tierCounts.SKIPPED).toBe(0)
    expect(a.decidedCount).toBe(5)
    expect(a.skippedCount).toBe(0)
    expect(a.decisionQualityLabel).toContain('Consistently sound decisions')
    expect(a.decisionQualityLabel).toContain('model band')
  })

  it('evaluation is deterministic: same inputs, same output bytes', () => {
    const a = evaluateScenarioRun(def, modelChoices, meta)
    const b = evaluateScenarioRun(def, modelChoices, meta)
    expect(JSON.stringify(a)).toBe(JSON.stringify(b))
  })

  it('partial runs submit with honest SKIPPED gaps (never fabricated feedback)', () => {
    const onlyFirst = { [def.decisionPoints[0].id]: modelChoices[def.decisionPoints[0].id] }
    const out = evaluateScenarioRun(def, onlyFirst, meta)
    expect(out.tierCounts.SKIPPED).toBe(4)
    expect(out.skippedCount).toBe(4)
    expect(out.decidedCount).toBe(1)
    const skipped = out.perDecision.filter(p => p.tier === 'SKIPPED')
    expect(skipped.length).toBe(4)
    for (const p of skipped) {
      expect(p.chosenOptionId).toBeNull()
      expect(p.feedback).toBeNull()
      expect(p.consequence).toBeNull()
    }
  })

  it('per-decision review carries the model-band reference for honest comparison', () => {
    const out = evaluateScenarioRun(def, modelChoices, meta)
    for (const p of out.perDecision) {
      const decision = def.decisionPoints.find(d => d.id === p.decisionId)!
      const modelOption = decision.options.find(o => o.tier === 'MODEL')!
      expect(p.modelFeedback).toBe(modelOption.feedback)
    }
  })

  it('criteria roll-ups match the decisions that probe them', () => {
    const out = evaluateScenarioRun(def, modelChoices, meta)
    for (const c of out.criteriaSummary) {
      const probed = def.decisionPoints.filter(d => d.criteria.includes(c.criteriaId))
      expect(c.model + c.acceptable + c.poor + c.skipped).toBe(probed.length)
    }
  })

  it('no mastery vocabulary appears in any outcome label or note', () => {
    const banned = ['mastered', 'mastery level', 'STRONG band', 'certified', 'you have mastered', 'grade', 'pass rate']
    const out = evaluateScenarioRun(FIRST, modelChoices, meta)
    const text = `${out.decisionQualityLabel} ${out.unprovenNote}`.toLowerCase()
    for (const word of banned) {
      expect(text.includes(word.toLowerCase())).toBe(false)
    }
  })

  it('every outcome embeds the exact non-mastery disclosure', () => {
    const out = evaluateScenarioRun(FIRST, {}, meta)
    expect(out.unprovenNote).toBe(SIMULATION_UNPROVEN_NOTE)
    expect(out.unprovenNote.toLowerCase()).toContain('does not prove mastery')
  })

  it('the zero-decision label is honest about participation', () => {
    expect(decisionQualityLabel({ MODEL: 0, ACCEPTABLE: 0, POOR: 0, SKIPPED: 5 }, 0)).toContain('No decisions recorded')
    expect(decisionQualityLabel({ MODEL: 0, ACCEPTABLE: 0, POOR: 0, SKIPPED: 5 }, 0)).toContain('honest gap')
  })

  it('mixed distributions produce the mixed label naming the bands', () => {
    const def = SIMULATION_SCENARIOS[0]
    const choices: Record<string, { optionId: string; recordedAt: string }> = {}
    def.decisionPoints.forEach((d, i) => {
      const tier = i === 0 ? 'MODEL' : i === 1 ? 'POOR' : 'ACCEPTABLE'
      const opt = d.options.find(o => o.tier === tier) ?? d.options[0]
      choices[d.id] = { optionId: opt.id, recordedAt: '2026-01-01T00:00:00.000Z' }
    })
    const out = evaluateScenarioRun(def, choices, meta)
    expect(out.tierCounts.MODEL).toBe(1)
    expect(out.tierCounts.POOR).toBe(1)
    expect(out.tierCounts.ACCEPTABLE).toBe(3)
    expect(out.decisionQualityLabel).toContain('Mixed decisions')
  })
})

describe('simulation semantics disclosure', () => {
  it('the rendered note distinguishes scenario outcomes from mastery', () => {
    expect(SIMULATION_SEMANTICS_NOTE.toLowerCase()).toContain('not mastery')
    expect(SIMULATION_SEMANTICS_NOTE.toLowerCase()).toContain('answered questions')
  })
})
