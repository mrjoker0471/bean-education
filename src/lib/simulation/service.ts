// ─── Simulation Universe — DB service (SIMULATION-UNIVERSE-1) ──────────────────
// Owns persistence and the secrecy/lifecycle rules on top of the pure engine:
//
//   • begin/resume — one IN_PROGRESS run per (owner, scenario) via the nullable
//     activeKey unique pattern; resume never stacks runs.
//   • decision record — strict sequence, idempotent replay of the identical
//     choice, 409 with the expected decision id on stale/racing writes; rubric
//     fields (tier/feedback/consequence) are revealed ONLY for the option the
//     learner committed, and never included in any runner payload.
//   • submit — server-authoritative deterministic evaluation; undecided points
//     stay honest SKIPPED gaps; duplicate submits return the existing result
//     with duplicate:true; completion releases the active key.
//   • result — completion-gated full review.
//
// Every query is owner-scoped (guestId) — cross-learner isolation is
// structural. NO write outside SimulationRun rows ever happens here (pinned by
// tests): no Attempt, mastery, revision, mistake, action or proof writes.

import { db } from '@/lib/db'
import { parseAcademicNodeId, parseExamNodeId } from '@/lib/learning/graph'
import { getScenarioDefinition, listScenarioDefinitions } from './scenarios'
import {
  assembleRunState,
  checkDecisionRecord,
  evaluateScenarioRun,
  parseRecordedDecisions,
  sanitizeDecisionPoint,
} from './engine'
import type {
  DecisionCommittedDTO,
  ScenarioAlignmentResolutionDTO,
  ScenarioDetailDTO,
  ScenarioDefinition,
  ScenarioOutcomeDTO,
  ScenarioRunBeginDTO,
  ScenarioRunListDTO,
  ScenarioRunStateDTO,
  ScenarioSummaryDTO,
} from './dto'

export type ServiceResult<T> = { ok: true; data: T } | { ok: false; status: number; error: string; expectedDecisionId?: string }

// ─── Alignment resolution (read-time, honest absence) ──────────────────────────

async function resolveExamAlignment(nodeId: string): Promise<ScenarioAlignmentResolutionDTO> {
  const parsed = parseExamNodeId(nodeId)
  if (!parsed || !parsed.topic || !parsed.unit || !parsed.subject || !parsed.stage) {
    return { domain: 'EXAM', nodeId, label: null, resolved: false, linkHref: null }
  }
  // Same catalogue-chain pattern graph-service.ts uses for topic detail.
  const topic = await db.topic.findFirst({
    where: {
      slug: parsed.topic,
      unit: {
        slug: parsed.unit,
        subject: {
          slug: parsed.subject,
          stage: { slug: parsed.stage, exam: { slug: parsed.exam } },
        },
      },
    },
    select: { id: true, name: true },
  })
  if (!topic) return { domain: 'EXAM', nodeId, label: null, resolved: false, linkHref: null }
  return { domain: 'EXAM', nodeId, label: topic.name, resolved: true, linkHref: `#/topic/${topic.id}` }
}

async function resolveAcademicAlignment(nodeId: string): Promise<ScenarioAlignmentResolutionDTO> {
  const parsed = parseAcademicNodeId(nodeId)
  if (!parsed) return { domain: 'ACADEMIC', nodeId, label: null, resolved: false, linkHref: null }
  const topic = await db.academicTopic.findUnique({
    where: { id: parsed.topic },
    select: { title: true },
  })
  if (!topic) return { domain: 'ACADEMIC', nodeId, label: null, resolved: false, linkHref: null }
  // The academic course view is the deep link (same destination the graph's
  // knowledge map uses for academic practice entry).
  return {
    domain: 'ACADEMIC',
    nodeId,
    label: topic.title,
    resolved: true,
    linkHref: `#/academic/course/${encodeURIComponent(parsed.course)}`,
  }
}

export async function resolveAlignments(def: Pick<ScenarioDefinition, 'alignments'>): Promise<ScenarioAlignmentResolutionDTO[]> {
  const out: ScenarioAlignmentResolutionDTO[] = []
  for (const a of def.alignments) {
    out.push(a.domain === 'EXAM' ? await resolveExamAlignment(a.nodeId) : await resolveAcademicAlignment(a.nodeId))
  }
  return out
}

// ─── Content surfaces (no learner data) ────────────────────────────────────────

function summaryOf(def: ScenarioDefinition, alignments: ScenarioAlignmentResolutionDTO[]): ScenarioSummaryDTO {
  return {
    id: def.id,
    version: def.version,
    title: def.title,
    summary: def.summary,
    estMinutes: def.estMinutes,
    difficulty: def.difficulty,
    objectivesCount: def.objectives.length,
    decisionCount: def.decisionPoints.length,
    criteriaLabels: def.criteria.map(c => c.label),
    alignments,
    provenance: def.provenance,
  }
}

export async function listScenarioSummaries(): Promise<ScenarioSummaryDTO[]> {
  const defs = listScenarioDefinitions()
  const out: ScenarioSummaryDTO[] = []
  for (const def of defs) {
    out.push(summaryOf(def, await resolveAlignments(def)))
  }
  return out
}

export async function getScenarioDetail(scenarioId: string): Promise<ScenarioDetailDTO | null> {
  const def = getScenarioDefinition(scenarioId)
  if (!def) return null
  return {
    ...summaryOf(def, await resolveAlignments(def)),
    objectives: def.objectives,
    criteria: def.criteria,
  }
}

function definitionFor(run: { scenarioId: string; scenarioVersion: number }): ScenarioDefinition | null {
  return getScenarioDefinition(run.scenarioId, run.scenarioVersion)
}

/** Display title that survives registry retirement without fabrication. */
function scenarioTitleOf(run: { scenarioId: string; scenarioVersion: number }): string {
  const def = definitionFor(run)
  return def ? def.title : `${run.scenarioId} (v${run.scenarioVersion}, retired)`
}

// ─── Run lifecycle ─────────────────────────────────────────────────────────────

function activeKeyOf(guestId: string, scenarioId: string): string {
  return `${guestId}:${scenarioId}`
}

export async function beginRun(guestId: string, scenarioId: string): Promise<ServiceResult<ScenarioRunBeginDTO>> {
  const def = getScenarioDefinition(scenarioId)
  if (!def) return { ok: false, status: 404, error: 'Scenario not found' }

  const existing = await db.simulationRun.findFirst({
    where: { guestId, scenarioId, status: 'IN_PROGRESS' },
    orderBy: { startedAt: 'desc' },
  })
  if (existing) {
    const defForRun = definitionFor(existing)
    if (!defForRun) {
      // Registry changed underneath a live run — the honest remedy is explicit
      // abandon, never silently replaying a different definition version.
      return { ok: false, status: 409, error: 'This scenario changed since your run started. Abandon the run to start fresh.' }
    }
    const updated = await db.simulationRun.update({
      where: { id: existing.id },
      data: { lastAccessedAt: new Date() },
    })
    const recorded = parseRecordedDecisions(updated.decisionsJson)
    return {
      ok: true,
      data: {
        runId: updated.id,
        scenarioId: def.id,
        scenarioVersion: def.version,
        resumed: true,
        state: assembleRunState(defForRun, recorded, {
          runId: updated.id,
          status: 'IN_PROGRESS',
          completedAt: updated.completedAt,
          serverNow: Date.now(),
        }),
      },
    }
  }

  // Create — a racing concurrent create loses the unique activeKey race and
  // re-reads the winner (same resume semantics, no stacked runs).
  const key = activeKeyOf(guestId, scenarioId)
  let created
  try {
    created = await db.simulationRun.create({
      data: {
        guestId,
        scenarioId: def.id,
        scenarioVersion: def.version,
        decisionCount: def.decisionPoints.length,
        status: 'IN_PROGRESS',
        decisionsJson: JSON.stringify({}),
        activeKey: key,
      },
    })
  } catch {
    const winner = await db.simulationRun.findFirst({
      where: { guestId, scenarioId, status: 'IN_PROGRESS' },
      orderBy: { startedAt: 'desc' },
    })
    if (!winner) return { ok: false, status: 500, error: 'Could not start the scenario run' }
    created = winner
  }
  const recorded = parseRecordedDecisions(created.decisionsJson)
  return {
    ok: true,
    data: {
      runId: created.id,
      scenarioId: def.id,
      scenarioVersion: def.version,
      resumed: false,
      state: assembleRunState(def, recorded, {
        runId: created.id,
        status: 'IN_PROGRESS',
        completedAt: created.completedAt,
        serverNow: Date.now(),
      }),
    },
  }
}

async function ownedRun(guestId: string, runId: string) {
  const run = await db.simulationRun.findUnique({ where: { id: runId } })
  if (!run || run.guestId !== guestId) return null // honest 404 — never a leak
  return run
}

export async function getRunState(guestId: string, runId: string): Promise<ServiceResult<{ state: ScenarioRunStateDTO; scenarioTitle: string }>> {
  const run = await ownedRun(guestId, runId)
  if (!run) return { ok: false, status: 404, error: 'Scenario run not found' }
  const def = definitionFor(run)
  if (!def) return { ok: false, status: 409, error: 'This scenario version is no longer available.' }
  await db.simulationRun.update({ where: { id: run.id }, data: { lastAccessedAt: new Date() } })
  const recorded = parseRecordedDecisions(run.decisionsJson)
  return {
    ok: true,
    data: {
      scenarioTitle: def.title,
      state: assembleRunState(def, recorded, {
        runId: run.id,
        status: run.status as ScenarioRunStateDTO['status'],
        completedAt: run.completedAt,
        serverNow: Date.now(),
      }),
    },
  }
}

export async function recordDecision(
  guestId: string,
  runId: string,
  decisionId: string,
  optionId: string,
): Promise<ServiceResult<DecisionCommittedDTO>> {
  const run = await ownedRun(guestId, runId)
  if (!run) return { ok: false, status: 404, error: 'Scenario run not found' }
  if (run.status === 'COMPLETED') return { ok: false, status: 409, error: 'This run is already completed — review the outcome instead.' }
  if (run.status === 'ABANDONED') return { ok: false, status: 409, error: 'This run was abandoned — start a fresh run.' }
  const def = definitionFor(run)
  if (!def) return { ok: false, status: 409, error: 'This scenario version is no longer available.' }

  const recorded = parseRecordedDecisions(run.decisionsJson)

  // Idempotent replay: the identical decision already recorded returns the same
  // reveal with duplicate:true (safe under concurrent retries).
  const prior = recorded[decisionId]
  if (prior) {
    if (prior.optionId === optionId) {
      const decision = def.decisionPoints.find(d => d.id === decisionId)
      const option = decision?.options.find(o => o.id === optionId)
      if (decision && option) {
        return {
          ok: true,
          data: {
            decisionId,
            optionId,
            tier: option.tier,
            feedback: option.feedback,
            consequence: option.consequence,
            duplicate: true,
          },
        }
      }
      return { ok: false, status: 409, error: 'This scenario version is no longer available.' }
    }
    return { ok: false, status: 409, error: 'That decision was already committed and cannot be changed.' }
  }

  const check = checkDecisionRecord(def, recorded, decisionId, optionId)
  if (!check.ok) {
    if (check.reason === 'UNKNOWN_DECISION' || check.reason === 'UNKNOWN_OPTION') {
      return { ok: false, status: 400, error: 'Unknown decision or option for this scenario version.' }
    }
    return {
      ok: false,
      status: 409,
      error: 'Out-of-sequence decision.',
      expectedDecisionId: check.expectedDecisionId,
    }
  }

  const now = new Date()
  const nextRecorded: Record<string, { optionId: string; recordedAt: string }> = {
    ...recorded,
    [decisionId]: { optionId, recordedAt: now.toISOString() },
  }
  await db.simulationRun.update({
    where: { id: run.id },
    data: { decisionsJson: JSON.stringify(nextRecorded), lastAccessedAt: now },
  })
  return {
    ok: true,
    data: {
      decisionId,
      optionId,
      tier: check.option.tier,
      feedback: check.option.feedback,
      consequence: check.option.consequence,
    },
  }
}

export async function submitRun(guestId: string, runId: string): Promise<ServiceResult<{ outcome: ScenarioOutcomeDTO; duplicate: boolean }>> {
  const run = await ownedRun(guestId, runId)
  if (!run) return { ok: false, status: 404, error: 'Scenario run not found' }
  if (run.status === 'COMPLETED') {
    const stored = parseStoredOutcome(run.resultJson)
    if (stored) return { ok: true, data: { outcome: stored, duplicate: true } }
    return { ok: false, status: 500, error: 'Stored outcome could not be read' }
  }
  if (run.status === 'ABANDONED') return { ok: false, status: 409, error: 'This run was abandoned — start a fresh run.' }
  const def = definitionFor(run)
  if (!def) return { ok: false, status: 409, error: 'This scenario version is no longer available.' }

  const recorded = parseRecordedDecisions(run.decisionsJson)
  const completedAt = new Date()
  const alignments = await resolveAlignments(def)
  const outcome = evaluateScenarioRun(def, recorded, {
    runId: run.id,
    completedAt: completedAt.toISOString(),
    alignments,
  })
  await db.simulationRun.update({
    where: { id: run.id },
    data: {
      status: 'COMPLETED',
      resultJson: JSON.stringify(outcome),
      completedAt,
      activeKey: null, // release the live-run slot — history accumulates
    },
  })
  return { ok: true, data: { outcome, duplicate: false } }
}

/** Minimal shape guard for server-written stored outcomes. */
function parseStoredOutcome(json: string | null): ScenarioOutcomeDTO | null {
  if (!json) return null
  try {
    const parsed: unknown = JSON.parse(json)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const o = parsed as ScenarioOutcomeDTO
      if (typeof o.runId === 'string' && typeof o.scenarioId === 'string' && Array.isArray(o.perDecision)) return o
    }
    return null
  } catch {
    return null
  }
}

export async function getRunResult(guestId: string, runId: string): Promise<ServiceResult<ScenarioOutcomeDTO>> {
  const run = await ownedRun(guestId, runId)
  if (!run) return { ok: false, status: 404, error: 'Scenario run not found' }
  if (run.status !== 'COMPLETED') {
    return { ok: false, status: 409, error: 'Outcome available after submission.' }
  }
  const stored = parseStoredOutcome(run.resultJson)
  if (!stored) return { ok: false, status: 500, error: 'Stored outcome could not be read' }
  return { ok: true, data: stored }
}

export async function abandonRun(guestId: string, runId: string): Promise<ServiceResult<{ abandoned: true }> | { ok: false; status: number; error: string }> {
  const run = await ownedRun(guestId, runId)
  if (!run) return { ok: false, status: 404, error: 'Scenario run not found' }
  if (run.status !== 'IN_PROGRESS') {
    return { ok: false, status: 409, error: 'Only an in-progress run can be abandoned.' }
  }
  await db.simulationRun.update({
    where: { id: run.id },
    data: { status: 'ABANDONED', activeKey: null, lastAccessedAt: new Date() },
  })
  return { ok: true, data: { abandoned: true } }
}

export async function listRuns(guestId: string): Promise<ServiceResult<ScenarioRunListDTO>> {
  const RUNS_PAGE = 20
  const rows = await db.simulationRun.findMany({
    where: { guestId },
    orderBy: { updatedAt: 'desc' },
    take: RUNS_PAGE + 1, // bounded page + honest truncation flag
    select: {
      id: true,
      scenarioId: true,
      scenarioVersion: true,
      status: true,
      decisionCount: true,
      decisionsJson: true,
      startedAt: true,
      completedAt: true,
      updatedAt: true,
    },
  })
  const truncated = rows.length > RUNS_PAGE
  const page = rows.slice(0, RUNS_PAGE)
  return {
    ok: true,
    data: {
      runs: page.map(r => ({
        runId: r.id,
        scenarioId: r.scenarioId,
        scenarioTitle: scenarioTitleOf(r),
        scenarioVersion: r.scenarioVersion,
        status: r.status as ScenarioRunListDTO['runs'][number]['status'],
        recordedCount: Object.keys(parseRecordedDecisions(r.decisionsJson)).length,
        decisionCount: r.decisionCount,
        startedAt: r.startedAt.toISOString(),
        completedAt: r.completedAt ? r.completedAt.toISOString() : null,
      })),
      truncated,
    },
  }
}
