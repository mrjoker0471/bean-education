import { describe, it, expect } from 'bun:test'
import {
  buildTrajectoryState,
  computeTrajectory,
  diffTrajectoryStates,
  extractControls,
  classifyRequirementGap,
  type FuturePathEngineInput,
  type FuturePathEngineStateInput,
  type FuturePathTrajectoryStateDTO,
} from '../../src/lib/learning/futurepath'
import { canonicalJson, fingerprintState } from '../../src/lib/learning/twin'

// ─── BEAN FuturePath — pure deterministic engine (BEAN-FUTUREPATH-1) ───────────
// Proves the honesty contract:
//   • classification comes only from the twin classifier over given states —
//     no score, percentage, readiness, predicted date or probability exists
//     anywhere in the canonical state;
//   • sequencing follows evidence discipline (repair → establish → strengthen
//     → demonstrate) with no invented prerequisites;
//   • bank gates mirror nextStepFor exactly (practice ≥ 4, diagnostics ≥ 6,
//     diagnostics exam-only);
//   • unresolved requirements stay UNMAPPED with no invented state;
//   • learner controls (dismissals, within-stage order) survive recomputation;
//   • same inputs ⇒ same canonical JSON and fingerprint (row-order independence);
//   • the change summary records factual transitions only, bounded.

const baseState = (over: Partial<FuturePathEngineStateInput> = {}): FuturePathEngineStateInput => ({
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
  ...over,
})

function input(over: Partial<FuturePathEngineInput> = {}): FuturePathEngineInput {
  return {
    goalId: 'goal-1',
    domain: 'EXAM',
    scopeKey: 'jee-main',
    courseHref: null,
    requirements: [],
    stateByRefId: new Map(),
    proofedNodeIds: new Set(),
    controls: new Map(),
    ...over,
  }
}

const NODE_A = 'exam:jee-main:stage:physics:kinematics'
const NODE_B = 'exam:jee-main:stage:physics:optics'

const reqs = [
  { requirementId: 'r1', nodeId: NODE_A, refId: 'topic-a', label: 'Kinematics' },
  { requirementId: 'r2', nodeId: NODE_B, refId: 'topic-b', label: 'Optics' },
]

describe('classifyRequirementGap — deterministic, evidence-first', () => {
  it('routes due revision to Stage 1 REVISE before anything else', () => {
    const c = classifyRequirementGap(baseState({ masteryStatus: 'LEARNING', revisionDue: 'OVERDUE', verifiedBank: 10 }), 'EXAM', false)
    expect(c.gapKind).toBe('REVISION_DUE')
    expect(c.stepKind).toBe('REVISE')
    expect(c.stage).toBe(1)
  })

  it('routes repeat-gap mistakes to Stage 1 REVIEW_MISTAKES', () => {
    const c = classifyRequirementGap(baseState({ masteryStatus: 'DEVELOPING', repeatGapMistakes: 2, verifiedBank: 10 }), 'EXAM', false)
    expect(c.gapKind).toBe('REPEAT_GAPS')
    expect(c.stepKind).toBe('REVIEW_MISTAKES')
    expect(c.stage).toBe(1)
  })

  it('routes regression to Stage 1 PRACTICE when the bank supports it', () => {
    const c = classifyRequirementGap(baseState({ masteryStatus: 'NEEDS_REVISION', verifiedBank: 10 }), 'EXAM', false)
    expect(c.gapKind).toBe('REGRESSED')
    expect(c.stepKind).toBe('PRACTICE')
    expect(c.stage).toBe(1)
  })

  it('offers DIAGNOSTIC for NOT_ASSESSED only when the bank reaches the diagnostic minimum', () => {
    const ok = classifyRequirementGap(baseState({ masteryStatus: 'NOT_ASSESSED', verifiedBank: 6 }), 'EXAM', false)
    expect(ok.gapKind).toBe('EVIDENCE_GAP')
    expect(ok.stepKind).toBe('DIAGNOSTIC')
    expect(ok.stage).toBe(2)
    const tooSmall = classifyRequirementGap(baseState({ masteryStatus: 'NOT_ASSESSED', verifiedBank: 5 }), 'EXAM', false)
    expect(tooSmall.stepKind).toBe('PRACTICE') // bank ≥ 4 but < 6: practice, never a diagnostic
    const noBank = classifyRequirementGap(baseState({ masteryStatus: 'NOT_ASSESSED', verifiedBank: 3 }), 'EXAM', false)
    expect(noBank.stepKind).toBeNull()
  })

  it('never offers diagnostics in the academic domain (exam-catalogue scoped route)', () => {
    const c = classifyRequirementGap(baseState({ masteryStatus: 'NOT_ASSESSED', verifiedBank: 20 }), 'ACADEMIC', false)
    expect(c.stepKind).toBe('PRACTICE')
  })

  it('routes LEARNING/DEVELOPING to Stage 3 STRENGTHEN', () => {
    const c = classifyRequirementGap(baseState({ masteryStatus: 'DEVELOPING', verifiedBank: 10 }), 'EXAM', false)
    expect(c.gapKind).toBe('STRENGTHEN')
    expect(c.stage).toBe(3)
  })

  it('routes STRONG without a proof to Stage 4 PROVE — through the existing proof flow', () => {
    const c = classifyRequirementGap(baseState({ masteryStatus: 'STRONG', distinctEvidence: 12, verifiedBank: 10 }), 'EXAM', false)
    expect(c.gapKind).toBe('DEMONSTRATED')
    expect(c.stepKind).toBe('PROVE')
    expect(c.stage).toBe(4)
  })

  it('routes STRONG with an active proof to MAINTAINED — no redundant step', () => {
    const c = classifyRequirementGap(baseState({ masteryStatus: 'STRONG', verifiedBank: 10 }), 'EXAM', true)
    expect(c.gapKind).toBe('MAINTAINED')
    expect(c.stepKind).toBeNull()
  })
})

describe('buildTrajectoryState — canonical state honesty', () => {
  it('produces no steps for an empty goal and zero coverage without percentages', () => {
    const state = buildTrajectoryState(input())
    expect(state.stages).toHaveLength(0)
    expect(state.requirements).toHaveLength(0)
    expect(state.coverage.requirements).toBe(0)
    // The notes legitimately NAME the banned concepts in order to ban them;
    // the scan targets the STRUCTURAL state (requirements, coverage, steps).
    const raw = canonicalJson({ ...state, notes: [] })
    expect(raw).not.toContain('percent')
    expect(raw).not.toContain('readiness')
    expect(raw).not.toContain('probability')
    expect(raw).not.toContain('predicted')
  })

  it('orders steps across evidence stages: repair first, demonstrate last', () => {
    const states = new Map<string, FuturePathEngineStateInput>([
      ['topic-a', baseState({ masteryStatus: 'STRONG', distinctEvidence: 10, verifiedBank: 10 })], // demonstrate
      ['topic-b', baseState({ masteryStatus: 'NEEDS_REVISION', verifiedBank: 10 })], // repair
    ])
    const state = buildTrajectoryState(input({ requirements: reqs, stateByRefId: states }))
    expect(state.stages.map(s => s.stage)).toEqual([1, 4])
    expect(state.stages[0].kind).toBe('PRACTICE')
    expect(state.stages[0].reason).toContain('regressed below the revision line')
    expect(state.stages[1].kind).toBe('PROVE')
    expect(state.stages[1].href).toBe('#/learning') // the EXISTING proofs surface
  })

  it('keeps every step inside its evidence stage (no invented cross-stage order)', () => {
    const states = new Map<string, FuturePathEngineStateInput>([
      ['topic-a', baseState({ masteryStatus: 'INSUFFICIENT_EVIDENCE', distinctEvidence: 2, verifiedBank: 8 })],
      ['topic-b', baseState({ masteryStatus: 'LEARNING', verifiedBank: 9 })],
    ])
    const state = buildTrajectoryState(input({ requirements: reqs, stateByRefId: states }))
    expect(state.stages.map(s => s.stage)).toEqual([2, 3])
  })

  it('treats unresolved requirements as UNMAPPED with no state and no step', () => {
    const state = buildTrajectoryState(input({ requirements: [{ requirementId: 'r1', nodeId: NODE_A, refId: null, label: null }], stateByRefId: new Map([['topic-a', baseState({ masteryStatus: 'STRONG', verifiedBank: 10 })]]) }))
    expect(state.requirements).toHaveLength(1)
    const r = state.requirements[0]
    expect(r.mapping).toBe('UNRESOLVED')
    expect(r.gapKind).toBe('UNMAPPED')
    expect(r.category).toBeNull()
    expect(r.step).toBeNull()
    expect(state.coverage.unresolved).toBe(1)
    expect(state.coverage.resolved).toBe(0)
  })

  it('renders honest absence for resolved topics with no mastery row (NOT_ASSESSED, never zero mastery)', () => {
    const state = buildTrajectoryState(input({ requirements: [reqs[0]], stateByRefId: new Map([['topic-a', baseState({ masteryStatus: 'NOT_ASSESSED', verifiedBank: 8 })]]) }))
    const r = state.requirements[0]
    expect(r.category).toBe('NOT_ASSESSED')
    expect(r.masteryStatus).toBe('NOT_ASSESSED')
    expect(r.accuracyPct).toBeNull()
    expect(r.step?.kind).toBe('DIAGNOSTIC')
  })

  it('marks NO_INSTRUMENT honestly when no verified bank exists', () => {
    const state = buildTrajectoryState(input({ requirements: [reqs[0]], stateByRefId: new Map([['topic-a', baseState({ masteryStatus: 'NOT_ASSESSED', verifiedBank: 0 })]]) }))
    expect(state.requirements[0].gapKind).toBe('NO_INSTRUMENT')
    expect(state.requirements[0].step).toBeNull()
    expect(state.coverage.notAssessable).toBe(1)
  })

  it('carries learner dismissal and within-stage order across recomputation', () => {
    const states = new Map<string, FuturePathEngineStateInput>([
      ['topic-a', baseState({ masteryStatus: 'NEEDS_REVISION', verifiedBank: 10 })],
      ['topic-b', baseState({ masteryStatus: 'LEARNING', verifiedBank: 10 })],
    ])
    const withControls = new Map([
      [`${NODE_A}|PRACTICE`, { dismissed: true, learnerOrder: null }],
      [`${NODE_B}|PRACTICE`, { dismissed: false, learnerOrder: 1 }],
    ])
    const state = buildTrajectoryState(input({ requirements: reqs, stateByRefId: states, controls: withControls }))
    const a = state.stages.find(s => s.key === `${NODE_A}|PRACTICE`)
    expect(a?.status).toBe('DISMISSED')
    const b = state.stages.find(s => s.key === `${NODE_B}|PRACTICE`)
    expect(b?.status).toBe('PROPOSED')
    expect(b?.learnerOrder).toBe(1)
    expect(state.coverage.stepsDismissed).toBe(1)
    expect(state.coverage.stepsProposed).toBe(1)
  })

  it('honours learner within-stage order over the deterministic default', () => {
    const states = new Map<string, FuturePathEngineStateInput>([
      ['topic-a', baseState({ masteryStatus: 'NEEDS_REVISION', verifiedBank: 10 })],
      ['topic-b', baseState({ masteryStatus: 'NEEDS_REVISION', verifiedBank: 10 })],
    ])
    const controls = new Map([
      [`${NODE_A}|PRACTICE`, { dismissed: false, learnerOrder: 2 }],
      [`${NODE_B}|PRACTICE`, { dismissed: false, learnerOrder: 1 }],
    ])
    const state = buildTrajectoryState(input({ requirements: reqs, stateByRefId: states, controls }))
    const proposed = state.stages.filter(s => s.stage === 1)
    expect(proposed[0].nodeId).toBe(NODE_B) // learner put Optics first
    expect(proposed[1].nodeId).toBe(NODE_A)
  })
})

describe('computeTrajectory — determinism and idempotency', () => {
  const makeInput = () =>
    input({
      requirements: reqs,
      stateByRefId: new Map<string, FuturePathEngineStateInput>([
        ['topic-a', baseState({ masteryStatus: 'DEVELOPING', accuracyPct: 72, distinctEvidence: 8, attemptCount: 3, correctDistinct: 6, verifiedBank: 12, lastActivityAt: '2026-12-07T10:00:00.000Z' })],
        ['topic-b', baseState({ masteryStatus: 'NOT_ASSESSED', verifiedBank: 8 })],
      ]),
      proofedNodeIds: new Set([NODE_B]),
    })

  it('produces identical canonical JSON and fingerprint regardless of input row order', () => {
    const a = computeTrajectory(makeInput())
    const b = computeTrajectory({
      ...makeInput(),
      requirements: [...reqs].reverse(),
    })
    expect(a.stateJson).toBe(b.stateJson)
    expect(a.stateFingerprint).toBe(b.stateFingerprint)
  })

  it('changes the fingerprint when evidence genuinely changes and only then', () => {
    const first = computeTrajectory(makeInput())
    const changed = computeTrajectory({
      ...makeInput(),
      stateByRefId: new Map([
        ['topic-a', baseState({ masteryStatus: 'STRONG', accuracyPct: 91, distinctEvidence: 10, attemptCount: 5, correctDistinct: 9, verifiedBank: 12, lastActivityAt: '2026-12-07T11:00:00.000Z' })],
        ['topic-b', baseState({ masteryStatus: 'NOT_ASSESSED', verifiedBank: 8 })],
      ]),
      proofedNodeIds: new Set([NODE_B]),
    })
    expect(changed.stateFingerprint).not.toBe(first.stateFingerprint)
    // identical recomputation → byte-identical state
    const again = computeTrajectory(makeInput())
    expect(again.stateJson).toBe(first.stateJson)
    expect(again.stateFingerprint).toBe(first.stateFingerprint)
  })

  it('excludes volatile computation metadata from the fingerprint surface', () => {
    const raw = computeTrajectory(makeInput()).stateJson
    expect(raw).not.toContain('computedAt')
    expect(raw).not.toContain('generatedAt')
  })

  it('carries the verbatim semantics notes inside every version', () => {
    const state = computeTrajectory(makeInput()).state
    expect(state.notes.length).toBeGreaterThanOrEqual(7)
    expect(state.notes.join(' ')).toContain('never infers')
    expect(state.notes.join(' ')).toContain('Unknown stays unknown')
    expect(state.notes.join(' ')).toContain('no predicted dates')
  })
})

describe('diffTrajectoryStates — factual transitions only', () => {
  const prev: FuturePathTrajectoryStateDTO = {
    schemaVersion: 1,
    algorithmVersion: 1,
    goal: { goalId: 'goal-1', domain: 'EXAM', scopeKey: 'jee-main' },
    requirements: [
      { ...buildTrajectoryState(input({ requirements: [reqs[0]], stateByRefId: new Map([['topic-a', baseState({ masteryStatus: 'INSUFFICIENT_EVIDENCE', distinctEvidence: 3, verifiedBank: 10 })]]) })).requirements[0] },
    ],
    coverage: { requirements: 1, resolved: 1, unresolved: 0, demonstrated: 0, regressed: 0, insufficientEvidence: 1, notAssessed: 0, notAssessable: 0, stepsProposed: 1, stepsDismissed: 0 },
    stages: buildTrajectoryState(input({ requirements: [reqs[0]], stateByRefId: new Map([['topic-a', baseState({ masteryStatus: 'INSUFFICIENT_EVIDENCE', distinctEvidence: 3, verifiedBank: 10 })]]) })).stages,
    notes: [],
  }

  it('records an evidence transition when the category changes', () => {
    // prev: thin evidence (INSUFFICIENT_EVIDENCE category). next: strong mastery.
    const next = buildTrajectoryState(input({ requirements: [reqs[0]], stateByRefId: new Map([['topic-a', baseState({ masteryStatus: 'STRONG', distinctEvidence: 9, verifiedBank: 10 })]]) }))
    const diff = diffTrajectoryStates(prev, next, { dismissed: [], restored: [], reordered: [] }, 1, 2)
    expect(diff.fromVersion).toBe(1)
    expect(diff.toVersion).toBe(2)
    expect(diff.stateChanges).toHaveLength(1)
    expect(diff.stateChanges[0].from).toBe('INSUFFICIENT_EVIDENCE')
    expect(diff.stateChanges[0].to).toBe('DEMONSTRATED')
  })

  it('records added and removed requirements and steps by key', () => {
    const next = buildTrajectoryState(input({ requirements: [reqs[0], reqs[1]], stateByRefId: new Map([['topic-a', baseState({ masteryStatus: 'LEARNING', verifiedBank: 10 })], ['topic-b', baseState({ masteryStatus: 'NOT_ASSESSED', verifiedBank: 8 })]]) }))
    const diff = diffTrajectoryStates(prev, next, { dismissed: [], restored: [], reordered: [] }, 1, 2)
    expect(diff.requirementsAdded.map(r => r.nodeId)).toEqual([NODE_B])
    expect(diff.requirementsRemoved).toHaveLength(0)
    // prev: thin evidence → DIAGNOSTIC on topic-a; next: topic-a graduated to
    // LEARNING (PRACTICE) and topic-b joined unmapped-evidence (DIAGNOSTIC).
    expect(diff.stepsAdded.map(s => s.key).sort()).toEqual([`${NODE_A}|PRACTICE`, `${NODE_B}|DIAGNOSTIC`].sort())
    expect(diff.stepsRemoved.map(s => s.key)).toEqual([`${NODE_A}|DIAGNOSTIC`])
  })

  it('names learner actions verbatim as the reason a version changed', () => {
    const next = buildTrajectoryState(input({ requirements: [reqs[0]], stateByRefId: new Map([['topic-a', baseState({ masteryStatus: 'LEARNING', verifiedBank: 10 })]]) }))
    const diff = diffTrajectoryStates(prev, next, { dismissed: [`${NODE_A}|PRACTICE`], restored: [], reordered: [] }, 1, 2)
    expect(diff.dismissedByLearner).toEqual([`${NODE_A}|PRACTICE`])
  })

  it('is bounded — a huge diff is truncated honestly, never silently dropped', () => {
    // Hand-built beyond the engine's 24-requirement cap to exercise the diff's
    // own 200-entry bound (defensive guard for algorithm-version transitions).
    const next: FuturePathTrajectoryStateDTO = {
      schemaVersion: 1,
      algorithmVersion: 1,
      goal: { goalId: 'goal-1', domain: 'EXAM', scopeKey: 'jee-main' },
      requirements: Array.from({ length: 250 }, (_, i) => ({
        requirementId: `r${i}`,
        nodeId: `exam:jee-main:stage:physics:t${i}`,
        refId: `t-${i}`,
        label: `T${i}`,
        source: 'LEARNER_STATED' as const,
        mapping: 'UNRESOLVED' as const,
        category: null,
        gapKind: 'UNMAPPED' as const,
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
      })),
      coverage: { requirements: 250, resolved: 0, unresolved: 250, demonstrated: 0, regressed: 0, insufficientEvidence: 0, notAssessed: 0, notAssessable: 0, stepsProposed: 0, stepsDismissed: 0 },
      stages: [],
      notes: [],
    }
    const diff = diffTrajectoryStates(null, next, { dismissed: [], restored: [], reordered: [] }, null, 2)
    expect(diff.requirementsAdded.length).toBeLessThanOrEqual(200)
    expect(diff.truncated).toBe(true)
  })
})

describe('extractControls', () => {
  it('returns an empty control map for a fresh goal', () => {
    expect(extractControls(null).size).toBe(0)
  })

  it('preserves both dismissal and learner order from a previous version', () => {
    const state = buildTrajectoryState(
      input({
        requirements: reqs,
        stateByRefId: new Map([
          ['topic-a', baseState({ masteryStatus: 'NEEDS_REVISION', verifiedBank: 10 })],
          ['topic-b', baseState({ masteryStatus: 'NEEDS_REVISION', verifiedBank: 10 })],
        ]),
        controls: new Map([
          [`${NODE_A}|PRACTICE`, { dismissed: true, learnerOrder: null }],
          [`${NODE_B}|PRACTICE`, { dismissed: false, learnerOrder: 3 }],
        ]),
      }),
    )
    const controls = extractControls(state)
    expect(controls.get(`${NODE_A}|PRACTICE`)).toEqual({ dismissed: true, learnerOrder: null })
    expect(controls.get(`${NODE_B}|PRACTICE`)).toEqual({ dismissed: false, learnerOrder: 3 })
  })
})

describe('fingerprint hygiene', () => {
  it('the canonical state is fingerprint-stable through the twin recipe', () => {
    const state = buildTrajectoryState(input({ requirements: reqs, stateByRefId: new Map([['topic-a', baseState({ masteryStatus: 'STRONG', distinctEvidence: 10, verifiedBank: 10 })]]) }))
    expect(fingerprintState(state)).toBe(fingerprintState(JSON.parse(canonicalJson(state))))
  })
})
