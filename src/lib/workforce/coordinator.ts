// ─── Coordinated AI Education Workforce (CAEW-1) — deterministic coordinator ──
// The coordinator is pure orchestration: it plans exactly one evidence task
// and at most one strategy task, validates every boundary crossing through
// the strict contracts, assembles the review payload, and NEVER calls a model
// itself. Delegation is fixed by construction — there is no loop, no
// recursion, no re-planning, and specialists cannot invoke each other.
//
// Registry verification: every planned task resolves its agent spec through
// the registry and refuses to proceed on contract-version drift — the plan
// cannot run against an unregistered or under-specified role.

import { TWIN_SCHEMA_VERSION, TWIN_ALGORITHM_VERSION } from '@/lib/learning/twin-dto'
import {
  MAX_MODEL_CALLS_PER_REVIEW,
  WORKFORCE_ALGORITHM_VERSION,
  WORKFORCE_FAILURE_REASON,
  WORKFORCE_ROLE,
  WORKFORCE_RUN_STATUS,
} from './constants'
import {
  buildSemanticsNotes,
  studyReviewPayloadSchema,
  type EvidenceBriefDTO,
  type StudyReviewPayloadDTO,
  type WorkforceDomain,
} from './contracts'
import { resolveWorkforceSpec } from './registry'
import { runEvidenceSpecialist, type EvidenceSpecialistResult } from './specialists/evidence'
import { resolveStrategyRefs, runStrategySpecialist } from './specialists/strategy'
import {
  getWorkforceAdapter,
  WorkforceModelOutputError,
  type WorkforceFailureClass,
} from './model-adapter'

export interface CoordinatorPlan {
  evidenceTask: { agentId: string; contractVersion: string }
  strategyTask: { agentId: string; contractVersion: string; modelCallBudget: number } | null
}

/**
 * The fixed plan. Pure; no model; no I/O. The strategy task exists only when
 * the registry's strategy spec is registered and within budget — the plan is
 * never invented at runtime beyond this shape.
 */
export function planStudyReview(): CoordinatorPlan {
  const evidenceSpec = resolveWorkforceSpec(WORKFORCE_ROLE.EVIDENCE_SPECIALIST)
  if (!evidenceSpec) throw new Error('workforce registry incomplete: evidence specialist missing')
  const strategySpec = resolveWorkforceSpec(WORKFORCE_ROLE.STRATEGY_SPECIALIST)
  return {
    evidenceTask: { agentId: evidenceSpec.agentId, contractVersion: evidenceSpec.contractVersion },
    strategyTask: strategySpec
      ? { agentId: strategySpec.agentId, contractVersion: strategySpec.contractVersion, modelCallBudget: strategySpec.modelCallBudget }
      : null,
  }
}

/** The resolved coordinator identity (governance metadata for provenance). */
export function coordinatorIdentity(): { agentId: string; contractVersion: string } | null {
  const spec = resolveWorkforceSpec(WORKFORCE_ROLE.COORDINATOR)
  return spec ? { agentId: spec.agentId, contractVersion: spec.contractVersion } : null
}

export interface StudyReviewOutcome {
  status: (typeof WORKFORCE_RUN_STATUS)[keyof typeof WORKFORCE_RUN_STATUS]
  payload: StudyReviewPayloadDTO
  adapterId: string | null
  modelCallCount: number
  failureReason: string | null
}

/**
 * Execute the fixed plan end-to-end and return the validated review payload.
 * The caller (service) persists and audits — the coordinator itself never
 * writes, so the payload is fully validated before anything touches the DB.
 */
export async function executeStudyReview(input: {
  guestId: string
  domain: WorkforceDomain
  examSlug?: string | null
  courseSlug?: string | null
  tz: string
  actorRole: string
}, now = new Date()): Promise<StudyReviewOutcome> {
  const plan = planStudyReview()
  const semanticsNotes = buildSemanticsNotes()

  // ── Task 1: evidence specialist (deterministic; zero model calls) ─────────
  const evidence: EvidenceSpecialistResult = await runEvidenceSpecialist(
    { guestId: input.guestId, domain: input.domain, examSlug: input.examSlug, courseSlug: input.courseSlug, tz: input.tz },
    now,
  )

  if (!evidence.ok) {
    if (evidence.reason === 'SCOPE_NOT_FOUND') {
      // Honest 404-equivalent: the caller maps this to its own response shape.
      throw new ScopeNotFoundError()
    }
    // INSUFFICIENT_EVIDENCE — the honest abstention terminal state.
    const payload = studyReviewPayloadSchema.parse({
      payloadSchemaVersion: 1,
      workforceAlgorithmVersion: WORKFORCE_ALGORITHM_VERSION,
      status: WORKFORCE_RUN_STATUS.ABSTAINED,
      request: {
        domain: evidence.scope.domain,
        scopeKey: evidence.scope.scopeKey,
        scopeLabel: evidence.scope.scopeLabel,
        tz: input.tz,
      },
      scopeTrust: evidence.scope.scopeTrust,
      twin: {
        fingerprint: evidence.twinFingerprint,
        version: evidence.twinVersion,
        schemaVersion: TWIN_SCHEMA_VERSION,
        algorithmVersion: TWIN_ALGORITHM_VERSION,
      },
      masterySemantics: evidence.masterySemantics,
      evidenceSummary: { topicsInBrief: 0, topicsOmitted: 0, countsByCategory: evidence.counts, evidenceDigest: 'abstained-no-brief' },
      recommendations: [],
      uncertainty: { unknowns: [], droppedUnresolved: 0, abstained: true, failureReason: null },
      provenance: {
        workforceContractVersion: plan.evidenceTask.contractVersion,
        evidenceSpecialistVersion: '1.0.0',
        strategySpecialistVersion: '1.0.0',
        adapterId: null,
        modelCallCount: 0,
      },
      semanticsNotes,
      computedAt: now.toISOString(),
    })
    return {
      status: WORKFORCE_RUN_STATUS.ABSTAINED,
      payload,
      adapterId: null,
      modelCallCount: 0,
      failureReason: null,
    }
  }

  // ── Task 2 (planned, budget-gated): strategy specialist ───────────────────
  const brief = evidence.brief
  const strategyPlanned = plan.strategyTask !== null && plan.strategyTask.modelCallBudget <= MAX_MODEL_CALLS_PER_REVIEW

  if (!strategyPlanned) {
    // Registry incomplete or budget zero: the honest completed path without a
    // model — the review still carries the evidence summary and zero recommendations.
    const payload = studyReviewPayloadSchema.parse({
      payloadSchemaVersion: 1,
      workforceAlgorithmVersion: WORKFORCE_ALGORITHM_VERSION,
      status: WORKFORCE_RUN_STATUS.ABSTAINED,
      request: { domain: input.domain, scopeKey: brief.scope.scopeKey, scopeLabel: brief.scope.scopeLabel, tz: input.tz },
      scopeTrust: brief.scope.scopeTrust,
      twin: { fingerprint: brief.twinFingerprint, version: brief.twinVersion, schemaVersion: TWIN_SCHEMA_VERSION, algorithmVersion: TWIN_ALGORITHM_VERSION },
      masterySemantics: brief.masterySemantics,
      evidenceSummary: {
        topicsInBrief: brief.topics.length,
        topicsOmitted: brief.topicsOmitted,
        countsByCategory: brief.countsByCategory,
        evidenceDigest: brief.evidenceDigest,
      },
      recommendations: [],
      uncertainty: {
        unknowns: ['The strategy specialist is not registered in this deployment — no model-backed recommendations were produced.'],
        droppedUnresolved: 0,
        abstained: true,
        failureReason: null,
      },
      provenance: {
        workforceContractVersion: plan.evidenceTask.contractVersion,
        evidenceSpecialistVersion: '1.0.0',
        strategySpecialistVersion: '1.0.0',
        adapterId: null,
        modelCallCount: 0,
      },
      semanticsNotes,
      computedAt: now.toISOString(),
    })
    return { status: WORKFORCE_RUN_STATUS.ABSTAINED, payload, adapterId: null, modelCallCount: 0, failureReason: null }
  }

  const adapter = getWorkforceAdapter()
  if (!adapter) {
    // Honest unavailable failure — the model is budgeted but absent.
    const payload = failedPayload(input, brief, plan.evidenceTask.contractVersion, semanticsNotes, WORKFORCE_FAILURE_REASON.ADAPTER_UNAVAILABLE, now)
    return {
      status: WORKFORCE_RUN_STATUS.FAILED,
      payload,
      adapterId: null,
      modelCallCount: 0,
      failureReason: WORKFORCE_FAILURE_REASON.ADAPTER_UNAVAILABLE,
    }
  }

  try {
    const strategy = await runStrategySpecialist(adapter, { brief })
    if (!strategy.ok) {
      // The typed failure branch (defensive — workforceCompleteJson throws the
      // classified errors below; this branch exists for future adapter shapes).
      const payload = failedPayload(input, brief, plan.evidenceTask.contractVersion, semanticsNotes, WORKFORCE_FAILURE_REASON.INVALID_OUTPUT, now)
      return { status: WORKFORCE_RUN_STATUS.FAILED, payload, adapterId: adapter.id, modelCallCount: strategy.modelCalls, failureReason: WORKFORCE_FAILURE_REASON.INVALID_OUTPUT }
    }
    const resolved = resolveStrategyRefs(strategy.output, brief)

    // A fully-dropped or abstaining strategy output is an honest abstention,
    // NOT a fake success and NOT a failure.
    const status = resolved.status === 'INSUFFICIENT_EVIDENCE' ? WORKFORCE_RUN_STATUS.ABSTAINED : WORKFORCE_RUN_STATUS.COMPLETED
    const payload = studyReviewPayloadSchema.parse({
      payloadSchemaVersion: 1,
      workforceAlgorithmVersion: WORKFORCE_ALGORITHM_VERSION,
      status,
      request: { domain: input.domain, scopeKey: brief.scope.scopeKey, scopeLabel: brief.scope.scopeLabel, tz: input.tz },
      scopeTrust: brief.scope.scopeTrust,
      twin: { fingerprint: brief.twinFingerprint, version: brief.twinVersion, schemaVersion: TWIN_SCHEMA_VERSION, algorithmVersion: TWIN_ALGORITHM_VERSION },
      masterySemantics: brief.masterySemantics,
      evidenceSummary: {
        topicsInBrief: brief.topics.length,
        topicsOmitted: brief.topicsOmitted,
        countsByCategory: brief.countsByCategory,
        evidenceDigest: brief.evidenceDigest,
      },
      recommendations: resolved.recommendations,
      uncertainty: {
        unknowns: resolved.unknowns,
        droppedUnresolved: resolved.droppedUnresolved,
        abstained: status === WORKFORCE_RUN_STATUS.ABSTAINED,
        failureReason: null,
      },
      provenance: {
        workforceContractVersion: plan.evidenceTask.contractVersion,
        evidenceSpecialistVersion: '1.0.0',
        strategySpecialistVersion: plan.strategyTask?.contractVersion ?? '1.0.0',
        adapterId: adapter.id,
        modelCallCount: strategy.modelCalls,
      },
      semanticsNotes,
      computedAt: now.toISOString(),
    })
    return {
      status,
      payload,
      adapterId: adapter.id,
      modelCallCount: strategy.modelCalls,
      failureReason: null,
    }
  } catch (err) {
    const failureClass: WorkforceFailureClass =
      err instanceof WorkforceModelOutputError
        ? WORKFORCE_FAILURE_REASON.INVALID_OUTPUT
        : err instanceof Error && err.name === 'WorkforceModelTimeoutError'
          ? WORKFORCE_FAILURE_REASON.MODEL_TIMEOUT
          : err instanceof Error && err.name === 'WorkforceModelUnavailableError'
            ? WORKFORCE_FAILURE_REASON.ADAPTER_UNAVAILABLE
            : WORKFORCE_FAILURE_REASON.PROVIDER_ERROR
    const payload = failedPayload(input, brief, plan.evidenceTask.contractVersion, semanticsNotes, failureClass, now)
    return {
      status: WORKFORCE_RUN_STATUS.FAILED,
      payload,
      adapterId: adapter.id,
      modelCallCount: 0,
      failureReason: failureClass,
    }
  }
}

/** The honest failure payload: evidence summary present, recommendations empty, class named. */
function failedPayload(
  input: { domain: WorkforceDomain; tz: string },
  brief: EvidenceBriefDTO,
  contractVersion: string,
  semanticsNotes: ReturnType<typeof buildSemanticsNotes>,
  failureClass: string,
  now: Date,
): StudyReviewPayloadDTO {
  return studyReviewPayloadSchema.parse({
    payloadSchemaVersion: 1,
    workforceAlgorithmVersion: WORKFORCE_ALGORITHM_VERSION,
    status: WORKFORCE_RUN_STATUS.FAILED,
    request: { domain: input.domain, scopeKey: brief.scope.scopeKey, scopeLabel: brief.scope.scopeLabel, tz: input.tz },
    scopeTrust: brief.scope.scopeTrust,
    twin: { fingerprint: brief.twinFingerprint, version: brief.twinVersion, schemaVersion: TWIN_SCHEMA_VERSION, algorithmVersion: TWIN_ALGORITHM_VERSION },
    masterySemantics: brief.masterySemantics,
    evidenceSummary: {
      topicsInBrief: brief.topics.length,
      topicsOmitted: brief.topicsOmitted,
      countsByCategory: brief.countsByCategory,
      evidenceDigest: brief.evidenceDigest,
    },
    recommendations: [],
    uncertainty: {
      unknowns: [],
      droppedUnresolved: 0,
      abstained: false,
      failureReason: failureClass,
    },
    provenance: {
      workforceContractVersion: contractVersion,
      evidenceSpecialistVersion: '1.0.0',
      strategySpecialistVersion: '1.0.0',
      adapterId: null,
      modelCallCount: 0,
    },
    semanticsNotes,
    computedAt: now.toISOString(),
  })
}

/** Honest scope-absence signal — the service maps it to a 404 response. */
export class ScopeNotFoundError extends Error {
  constructor(message = 'This scope does not exist in the curriculum.') {
    super(message)
    this.name = 'ScopeNotFoundError'
  }
}
