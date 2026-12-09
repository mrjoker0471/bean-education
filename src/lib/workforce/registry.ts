// ─── Coordinated AI Education Workforce (CAEW-1) — specialist registry ────────
// The registry is the workforce's governance surface: it pins every role's
// identity, responsibility boundary, contract version, permitted data scope
// and model budget. Nothing outside the registry may claim a workforce
// identity, and registration refuses contract-version drift (the CI fleet
// registry discipline, `src/lib/ci/fleet/registry.ts`, applied to the
// platform-wide workforce).
//
// Enforced invariants:
//   • `contractVersion: z.literal(WORKFORCE_CONTRACT_VERSION)` — a specialist
//     registered against a different contract version cannot exist.
//   • `modelCallBudget` is part of the spec — the registry is where the
//     one-model-call rule lives, not a convention in comments.
//   • `dataScopes` names exactly what a role may read; the evidence
//     specialist declares the twin/graph scope, the strategy specialist
//     declares NO data scope at all (it receives the frozen brief).
//   • `mustNever` carries the per-role hard boundaries verbatim.

import { z } from 'zod'
import {
  EVIDENCE_SPECIALIST_VERSION,
  STRATEGY_SPECIALIST_VERSION,
  WORKFORCE_CONTRACT_VERSION,
  WORKFORCE_ROLE,
} from './constants'

export const WORKFORCE_DATA_SCOPE_VALUES = [
  'LEARNER_TWIN_EXAM', // the requesting learner's EXAM-domain twin state (read-only)
  'LEARNER_TWIN_ACADEMIC', // the requesting learner's ACADEMIC-domain twin state (read-only)
  'STRATEGY_BRIEF_ONLY', // no direct data access — only the validated brief
] as const
export type WorkforceDataScope = (typeof WORKFORCE_DATA_SCOPE_VALUES)[number]

export const workforceAgentSpecSchema = z
  .object({
    agentId: z.string().min(1).max(80),
    agentVersion: z.string().min(1).max(40),
    title: z.string().min(1).max(120),
    purpose: z.string().min(1).max(400),
    contractVersion: z.literal(WORKFORCE_CONTRACT_VERSION),
    dataScopes: z.array(z.enum(WORKFORCE_DATA_SCOPE_VALUES)).min(1).max(2),
    modelCallBudget: z.number().int().min(0).max(1),
    mustNever: z.array(z.string().min(1).max(200)).min(1).max(20),
  })
  .strict()
export type WorkforceAgentSpec = z.infer<typeof workforceAgentSpecSchema>

const coreRoles = new Map<string, WorkforceAgentSpec>()

function registerSpec(spec: WorkforceAgentSpec): void {
  const parsed = workforceAgentSpecSchema.parse(spec) // throws on drift — registration refuses it
  coreRoles.set(parsed.agentId, parsed)
}

// ─── The v1 workforce (three roles; the coordinator is a governance identity) ─
// Specs live only in registerCoreWorkforce() — one source, idempotent by id.

/** Resolve a registered workforce spec; null for unknown ids (honest, no fabrication). */
export function resolveWorkforceSpec(agentId: string): WorkforceAgentSpec | null {
  return coreRoles.get(agentId) ?? null
}

/** All registered specs (registry introspection for tests and the audit trail). */
export function listWorkforceSpecs(): WorkforceAgentSpec[] {
  return [...coreRoles.values()]
}

/** Test hook: clear and restore the registry (mirrors the CI registry test hooks). */
export function resetWorkforceRegistryForTests(): void {
  coreRoles.clear()
}

export function restoreCoreWorkforceForTests(): void {
  coreRoles.clear()
  registerCoreWorkforce()
}

/** Re-run the core registrations (exported for tests; idempotent by id). */
export function registerCoreWorkforce(): void {
  registerSpec({
    agentId: WORKFORCE_ROLE.COORDINATOR,
    agentVersion: '1.0.0',
    title: 'Workforce Coordinator',
    purpose:
      'Deterministic planner and synthesizer for the learner study conference. Plans exactly one evidence task and at most one strategy task, validates every boundary crossing, assembles the review, and never calls a model.',
    contractVersion: WORKFORCE_CONTRACT_VERSION,
    dataScopes: ['LEARNER_TWIN_EXAM', 'LEARNER_TWIN_ACADEMIC'],
    modelCallBudget: 0,
    mustNever: [
      'never makes a model call — orchestration is deterministic',
      'never plans more than one strategy task per review',
      'never persists a specialist output that failed schema validation',
      'never expands the plan in response to specialist output',
      'never writes mastery, twin, proof or catalogue rows',
    ],
  })
  registerSpec({
    agentId: WORKFORCE_ROLE.EVIDENCE_SPECIALIST,
    agentVersion: EVIDENCE_SPECIALIST_VERSION,
    title: 'Workforce Evidence Specialist',
    purpose:
      'Deterministic evidence assembler. Reads the requesting learner\'s own twin state through the existing owner-scoped service and emits the validated EvidenceBriefDTO — counts, categories and provenance copied verbatim, never recomputed.',
    contractVersion: WORKFORCE_CONTRACT_VERSION,
    dataScopes: ['LEARNER_TWIN_EXAM', 'LEARNER_TWIN_ACADEMIC'],
    modelCallBudget: 0,
    mustNever: [
      'never recomputes mastery or invents counts — twin provenance is copied verbatim',
      'never reads another learner\'s data — the twin read is owner-scoped by construction',
      'never writes any table',
      'never emits answers, attempt ids or learner free text',
      'never folds INSUFFICIENT_EVIDENCE topics into banded categories',
    ],
  })
  registerSpec({
    agentId: WORKFORCE_ROLE.STRATEGY_SPECIALIST,
    agentVersion: STRATEGY_SPECIALIST_VERSION,
    title: 'Workforce Study Strategy Specialist',
    purpose:
      'Bounded model-backed advisor. Consumes ONLY the validated EvidenceBriefDTO and proposes study actions from the fixed verb allowlist, citing brief topics as evidence. May abstain honestly.',
    contractVersion: WORKFORCE_CONTRACT_VERSION,
    dataScopes: ['STRATEGY_BRIEF_ONLY'],
    modelCallBudget: 1,
    mustNever: [
      'never accesses the database, tools, network or any learner data beyond the frozen brief',
      'never invents evidence references — every cited topic must resolve server-side or the recommendation is dropped',
      'never uses ranking, grading, credential or consequential-decision language',
      'never changes its own permissions, scope or budget',
      'never calls another specialist or the coordinator',
    ],
  })
}

// Auto-register on import (the CI fleet registry convention).
registerCoreWorkforce()
