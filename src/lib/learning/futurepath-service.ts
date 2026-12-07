// ─── BEAN FuturePath service (BEAN-FUTUREPATH-1) ───────────────────────────────
// DB orchestration for the learner-stated goal trajectory system. Read-only
// consumer of the existing mastery chain: states are recomputed through the
// EXISTING deterministic engines (read-your-latest contract) and classified by
// the EXISTING twin classifier — never here. Trajectory reconciliation reuses
// the twin's recipe: fingerprint match ⇒ zero writes; concurrent writers
// converge on P2002; every material change is explained.
//
// Ownership: every service entry takes the guestId already validated by
// assertLearningOwner at the route layer, and re-checks row ownership
// (goal.guestId === guestId) — a stranger's goal is an honest 404.

import { db } from '@/lib/db'
import { parseExamNodeId, parseAcademicNodeId } from './graph'
import { loadLearnerTopicState, loadAcademicLearnerState, type AcademicStateBundle, type TopicStateBundle } from './graph-service'
import type { GraphTopicStateDTO } from './graph-dto'
import { FP_STAGE_DEFS, FUTUREPATH_SEMANTICS } from './futurepath-dto'
import { recomputeTopicMastery } from './mastery'
import { recomputeAcademicTopicMastery } from './academic-mastery'
import { resolveLearnerTimezone, PRODUCT_TIMEZONE } from './scope'
import {
  FUTUREPATH_EVENT_LIMIT,
  FUTUREPATH_GOAL_CAP,
  FUTUREPATH_LIST_CAP,
  FUTUREPATH_REQUIREMENT_CAP,
  type FuturePathChangeSummaryDTO,
  type FuturePathDomain,
  type FuturePathGoalDetailDTO,
  type FuturePathGoalEventDTO,
  type FuturePathGoalStatus,
  type FuturePathGoalSummaryDTO,
  type FuturePathStepDTO,
  type FuturePathTrajectoryDTO,
  type FuturePathTrajectoryMetaDTO,
  type FuturePathTrajectoryStateDTO,
} from './futurepath-dto'
import {
  buildTrajectoryState,
  computeTrajectory,
  diffTrajectoryStates,
  extractControls,
  type FuturePathEngineControl,
  type FuturePathEngineInput,
  type FuturePathEngineRequirementInput,
  type FuturePathEngineStateInput,
} from './futurepath'

// ─── shared helpers ─────────────────────────────────────────────────────────────

function isoOrNull(d: Date | null | undefined): string | null {
  return d ? d.toISOString() : null
}

function parseStateJson(raw: string): FuturePathTrajectoryStateDTO | null {
  try {
    const parsed = JSON.parse(raw) as FuturePathTrajectoryStateDTO
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.requirements) || !Array.isArray(parsed.stages)) return null
    return parsed
  } catch {
    return null // an unreadable stored state is honestly absent — never guessed at
  }
}

function parseDetailJson(raw: string | null): Record<string, unknown> | null {
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null
  } catch {
    return null
  }
}

export interface FuturePathScopeGuardResult {
  ok: boolean
  status: number
  error?: string
  scopeLabel?: string
}

/** Validate the goal's domain+scope pin against the real catalogues. */
async function validateScope(domain: FuturePathDomain, scopeKey: string): Promise<FuturePathScopeGuardResult> {
  if (domain === 'EXAM') {
    const exam = await db.exam.findUnique({ where: { slug: scopeKey }, select: { name: true } })
    if (!exam) return { ok: false, status: 400, error: 'That exam is not in the catalogue.' }
    return { ok: true, status: 200, scopeLabel: exam.name }
  }
  const course = await db.academicCourse.findUnique({
    where: { slug: scopeKey },
    select: { title: true },
  })
  if (!course) return { ok: false, status: 400, error: 'That course is not in the catalogue.' }
  return { ok: true, status: 200, scopeLabel: course.title }
}

// ─── requirement resolution (chain integrity, batched) ─────────────────────────

interface ResolvedRequirement {
  refId: string | null
  label: string | null
}

/**
 * Resolve requirement node ids against the real catalogue. A node that no
 * longer resolves (moved, renamed chain, deleted) stays honestly UNRESOLVED —
 * the stored row is never rewritten and no equivalence is invented.
 */
async function resolveRequirements(domain: FuturePathDomain, nodes: Array<{ requirementId: string; nodeId: string; refId: string }>): Promise<Map<string, ResolvedRequirement>> {
  const resolved = new Map<string, ResolvedRequirement>()
  if (nodes.length === 0) return resolved

  if (domain === 'EXAM') {
    const topicIds = [...new Set(nodes.map(n => n.refId))]
    const topics = await db.topic.findMany({
      where: { id: { in: topicIds } },
      select: {
        id: true,
        slug: true,
        name: true,
        unit: {
          select: {
            slug: true,
            subject: {
              select: {
                slug: true,
                stage: { select: { slug: true, exam: { select: { slug: true } } } },
              },
            },
          },
        },
      },
    })
    const byId = new Map(topics.map(t => [t.id, t]))
    for (const node of nodes) {
      const topic = byId.get(node.refId)
      if (!topic) {
        resolved.set(node.requirementId, { refId: null, label: null })
        continue
      }
      const parsed = parseExamNodeId(node.nodeId)
      const chainOk =
        parsed?.topic === topic.slug &&
        parsed?.unit === topic.unit.slug &&
        parsed?.subject === topic.unit.subject.slug &&
        parsed?.stage === topic.unit.subject.stage.slug &&
        parsed?.exam === topic.unit.subject.stage.exam.slug
      // Chain integrity: the stored ref must still match the id's encoded path.
      resolved.set(node.requirementId, chainOk ? { refId: topic.id, label: topic.name } : { refId: null, label: null })
    }
    return resolved
  }

  const topicIds = [...new Set(nodes.map(n => n.refId))]
  const topics = await db.academicTopic.findMany({
    where: { id: { in: topicIds } },
    select: {
      id: true,
      title: true,
      unitId: true,
      unit: {
        select: {
          id: true,
          paper: {
            select: {
              id: true,
              semester: { select: { semesterNumber: true, course: { select: { slug: true } } } },
            },
          },
        },
      },
    },
  })
  const byId = new Map(topics.map(t => [t.id, t]))
  for (const node of nodes) {
    const topic = byId.get(node.refId)
    if (!topic) {
      resolved.set(node.requirementId, { refId: null, label: null })
      continue
    }
    const parsed = parseAcademicNodeId(node.nodeId)
    const chainOk =
      parsed?.topic === topic.id &&
      parsed?.unit === topic.unit.id &&
      parsed?.paper === topic.unit.paper.id &&
      parsed?.semester === topic.unit.paper.semester.semesterNumber.toString() &&
      parsed?.course === topic.unit.paper.semester.course.slug
    resolved.set(node.requirementId, chainOk ? { refId: topic.id, label: topic.title } : { refId: null, label: null })
  }
  return resolved
}

/**
 * Add-time resolution: prove the node exists in the catalogue RIGHT NOW.
 * Exam node ids encode slugs, so the full chain is queried (the exact
 * buildTopicDetail pattern); academic node ids carry the topic id directly.
 * Returns the resolved catalogue id + label, or null when the node does not
 * resolve (an honest refusal — never an invented mapping).
 */
async function resolveNodeForAdd(domain: FuturePathDomain, nodeId: string): Promise<{ refId: string; label: string } | null> {
  if (domain === 'EXAM') {
    const parsed = parseExamNodeId(nodeId)
    if (!parsed?.topic || !parsed.unit || !parsed.subject || !parsed.stage) return null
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
    return topic ? { refId: topic.id, label: topic.name } : null
  }
  const parsed = parseAcademicNodeId(nodeId)
  if (!parsed) return null
  const topic = await db.academicTopic.findUnique({
    where: { id: parsed.topic },
    select: { id: true, title: true, unitId: true, unit: { select: { id: true, paperId: true, paper: { select: { id: true, semester: { select: { semesterNumber: true, course: { select: { slug: true } } } } } } } } },
  })
  if (!topic) return null
  // Chain integrity: the node id must match the actual curriculum chain.
  const chainOk =
    topic.unit.id === parsed.unit &&
    topic.unit.paper.id === parsed.paper &&
    topic.unit.paper.semester.semesterNumber.toString() === parsed.semester &&
    topic.unit.paper.semester.course.slug === parsed.course
  return chainOk ? { refId: topic.id, label: topic.title } : null
}

// ─── learner state loading (existing loaders; recompute-then-read) ─────────────

function toEngineState(exam: Omit<GraphTopicStateDTO, 'nodeId' | 'refId' | 'label'>): FuturePathEngineStateInput {
  return {
    masteryStatus: exam.masteryStatus,
    accuracyPct: exam.accuracyPct,
    distinctEvidence: exam.distinctEvidence,
    attemptCount: exam.attemptCount,
    correctDistinct: exam.correctDistinct,
    statusReason: exam.statusReason,
    lastActivityAt: exam.lastActivityAt,
    revisionDue: exam.revision && (exam.revision.dueState === 'OVERDUE' || exam.revision.dueState === 'DUE_TODAY') ? exam.revision.dueState : null,
    repeatGapMistakes: exam.repeatGapMistakes,
    verifiedBank: exam.verifiedBank,
  }
}

async function loadEngineStates(
  guestId: string,
  domain: FuturePathDomain,
  refIds: string[],
  now: Date,
  tz: string,
): Promise<Map<string, FuturePathEngineStateInput>> {
  if (refIds.length === 0) return new Map()
  const states = new Map<string, FuturePathEngineStateInput>()

  // The graph loaders only emit entries for topics WITH mastery/revision rows;
  // topics without any row are NOT_ASSESSED by definition (never persisted).
  // The buildTopicDetail / baseAcademicState fallback pattern fills them in with
  // the honest absence shape and the REAL verified-bank count — without the
  // bank, a never-attempted topic with a verified instrument would degrade to
  // NOT_ASSESSABLE, which is a lie about the catalogue.
  const fillMissing = (bankByRefId: Map<string, number>) => {
    for (const refId of refIds) {
      if (states.has(refId)) continue
      states.set(refId, {
        masteryStatus: 'NOT_ASSESSED',
        accuracyPct: null,
        distinctEvidence: 0,
        attemptCount: 0,
        correctDistinct: 0,
        statusReason: null,
        lastActivityAt: null,
        revisionDue: null,
        repeatGapMistakes: 0,
        verifiedBank: bankByRefId.get(refId) ?? 0,
      })
    }
  }

  if (domain === 'EXAM') {
    const bundle: TopicStateBundle = await loadLearnerTopicState(guestId, refIds, now, tz)
    for (const [refId, s] of bundle.stateByRefId) states.set(refId, toEngineState(s))
    fillMissing(bundle.bankByRefId)
    return states
  }
  const bundle: AcademicStateBundle = await loadAcademicLearnerState(guestId, refIds)
  for (const [refId, s] of bundle.stateByRefId) {
    states.set(refId, {
      masteryStatus: s.masteryStatus,
      accuracyPct: s.accuracyPct,
      distinctEvidence: s.distinctEvidence,
      attemptCount: s.attemptCount,
      correctDistinct: s.correctDistinct,
      statusReason: s.statusReason,
      lastActivityAt: s.lastActivityAt,
      revisionDue: null, // the revision ladder is exam-catalogue scoped today
      repeatGapMistakes: 0, // the mistake ledger is exam-catalogue scoped today
      verifiedBank: s.verifiedBank,
    })
  }
  fillMissing(bundle.bankByRefId)
  return states
}

// ─── trajectory reconciliation (twin recipe: fingerprint ⇒ zero writes) ─────────

export interface ReconcileOutcome {
  trajectory: FuturePathTrajectoryDTO | null
  reproduced: boolean
}

interface LatestTrajectoryRow {
  id: string
  version: number
  stateJson: string
  stateFingerprint: string
  previousFingerprint: string | null
  changeSummaryJson: string | null
  twinSchemaVersion: number
  twinAlgorithmVersion: number
  twinSnapshotVersion: number | null
  twinStateFingerprint: string | null
  computedAt: Date
}

async function latestTrajectory(goalId: string): Promise<LatestTrajectoryRow | null> {
  return db.futurePathTrajectory.findFirst({
    where: { goalId },
    orderBy: { version: 'desc' },
    select: {
      id: true,
      version: true,
      stateJson: true,
      stateFingerprint: true,
      previousFingerprint: true,
      changeSummaryJson: true,
      twinSchemaVersion: true,
      twinAlgorithmVersion: true,
      twinSnapshotVersion: true,
      twinStateFingerprint: true,
      computedAt: true,
    },
  })
}

function metaOf(row: LatestTrajectoryRow, state: FuturePathTrajectoryStateDTO | null, reproduced: boolean): FuturePathTrajectoryDTO {
  const meta: FuturePathTrajectoryMetaDTO = {
    version: row.version,
    stateFingerprint: row.stateFingerprint,
    previousFingerprint: row.previousFingerprint,
    twinSchemaVersion: row.twinSchemaVersion,
    twinAlgorithmVersion: row.twinAlgorithmVersion,
    twinSnapshotVersion: row.twinSnapshotVersion,
    twinStateFingerprint: row.twinStateFingerprint,
    computedAt: row.computedAt.toISOString(),
    reproduced,
    changeSummary: row.changeSummaryJson ? (parseDetailJson(row.changeSummaryJson) as FuturePathChangeSummaryDTO | null) : null,
  }
  return { ...meta, state: state ?? parseStateJson(row.stateJson) ?? { schemaVersion: 0, algorithmVersion: 0, goal: { goalId: '', domain: 'EXAM', scopeKey: '' }, requirements: [], coverage: { requirements: 0, resolved: 0, unresolved: 0, demonstrated: 0, regressed: 0, insufficientEvidence: 0, notAssessed: 0, notAssessable: 0, stepsProposed: 0, stepsDismissed: 0 }, stages: [], notes: [] } }
}

/**
 * Reconcile the trajectory for one goal: recompute → fingerprint → write only
 * when genuinely changed. Concurrency: `@@unique([goalId, version])` makes the
 * loser converge (re-read → fingerprint match ⇒ reproduced; otherwise bounded
 * retry) — the twin's P2002 recipe.
 */
export async function reconcileTrajectory(
  guestId: string,
  goal: { id: string; domain: string; scopeKey: string },
  requirements: Array<{ requirementId: string; nodeId: string; refId: string; domain: string }>,
  opts: {
    now?: Date
    tz?: string | null
    learnerActions?: { dismissed: string[]; restored: string[]; reordered: string[] }
    /** Pre-applied learner step controls (the step-control route). When given, these win over the carried controls. */
    controlsOverride?: ReadonlyMap<string, FuturePathEngineControl>
  } = {},
): Promise<ReconcileOutcome> {
  const now = opts.now ?? new Date()
  const domain = goal.domain as FuturePathDomain
  const scopeKey = goal.scopeKey

  const prev = await latestTrajectory(goal.id)
  const prevState = prev ? parseStateJson(prev.stateJson) : null
  const controls: Map<string, FuturePathEngineControl> = opts.controlsOverride ? new Map(opts.controlsOverride) : extractControls(prevState)

  // Resolve + recompute-then-read (the read-your-latest mastery contract).
  const resolved = await resolveRequirements(domain, requirements.map(r => ({ requirementId: r.requirementId, nodeId: r.nodeId, refId: r.refId })))
  const refIds = [...new Set([...resolved.values()].flatMap(r => (r.refId ? [r.refId] : [])))]
  if (domain === 'EXAM' && refIds.length > 0) await recomputeTopicMastery(guestId, refIds)
  if (domain === 'ACADEMIC' && refIds.length > 0) await recomputeAcademicTopicMastery(guestId, refIds)
  const tz = opts.tz ? resolveLearnerTimezone(opts.tz) : PRODUCT_TIMEZONE
  const stateByRefId = await loadEngineStates(guestId, domain, refIds, now, tz)

  // Proof flags come from the EXISTING proof flow (never a second proof system).
  const nodeIds = requirements.map(r => r.nodeId)
  const activeProofs = nodeIds.length > 0 ? await db.learningProof.findMany({ where: { guestId, domain, nodeId: { in: nodeIds }, status: 'ACTIVE' }, select: { nodeId: true } }) : []
  const proofedNodeIds = new Set(activeProofs.map(p => p.nodeId))

  // The verified twin snapshot anchor for this scope (read-only — never built here).
  const twin = await db.learningTwinSnapshot.findUnique({
    where: { guestId_domain_scopeKey: { guestId, domain, scopeKey } },
    select: { version: true, stateFingerprint: true, twinSchemaVersion: true, twinAlgorithmVersion: true },
  })

  const engineRequirements: FuturePathEngineRequirementInput[] = requirements.map(r => ({
    requirementId: r.requirementId,
    nodeId: r.nodeId,
    refId: resolved.get(r.requirementId)?.refId ?? null,
    label: resolved.get(r.requirementId)?.label ?? null,
  }))

  const engineInput: FuturePathEngineInput = {
    goalId: goal.id,
    domain,
    scopeKey,
    courseHref: domain === 'ACADEMIC' ? `#/academic/course/${scopeKey}` : null,
    requirements: engineRequirements,
    stateByRefId,
    proofedNodeIds,
    controls,
  }

  const computed = computeTrajectory(engineInput)

  if (prev && prev.stateFingerprint === computed.stateFingerprint) {
    return { trajectory: metaOf(prev, computed.state, true), reproduced: true }
  }

  const nextVersion = (prev?.version ?? 0) + 1
  const summary: FuturePathChangeSummaryDTO | null = prev
    ? diffTrajectoryStates(prevState, computed.state, opts.learnerActions ?? { dismissed: [], restored: [], reordered: [] }, prev.version, nextVersion)
    : null

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const created = await db.futurePathTrajectory.create({
        data: {
          guestId,
          goalId: goal.id,
          version: nextVersion,
          stateJson: computed.stateJson,
          stateFingerprint: computed.stateFingerprint,
          previousFingerprint: prev?.stateFingerprint ?? null,
          changeSummaryJson: summary ? JSON.stringify(summary) : null,
          twinSchemaVersion: twin?.twinSchemaVersion ?? 0,
          twinAlgorithmVersion: twin?.twinAlgorithmVersion ?? 0,
          twinSnapshotVersion: twin?.version ?? null,
          twinStateFingerprint: twin?.stateFingerprint ?? null,
        },
        select: {
          id: true, version: true, stateJson: true, stateFingerprint: true, previousFingerprint: true,
          changeSummaryJson: true, twinSchemaVersion: true, twinAlgorithmVersion: true, twinSnapshotVersion: true,
          twinStateFingerprint: true, computedAt: true,
        },
      })
      return { trajectory: metaOf(created as LatestTrajectoryRow, computed.state, false), reproduced: false }
    } catch (err) {
      const code = (err as { code?: string }).code
      if (code !== 'P2002') throw err
      // A concurrent writer landed first. Re-read; converge on its result when
      // the fingerprint matches, otherwise retry from the new latest.
      const current = await latestTrajectory(goal.id)
      if (current && current.stateFingerprint === computed.stateFingerprint) {
        return { trajectory: metaOf(current, computed.state, true), reproduced: true }
      }
      if (current && current.version >= nextVersion) {
        // Someone else produced a different newer state — converge on the winner.
        const rePrevState = parseStateJson(current.stateJson)
        return { trajectory: metaOf(current, rePrevState, true), reproduced: true }
      }
    }
  }
  return { trajectory: prev ? metaOf(prev, prevState, true) : null, reproduced: true }
}

function fingerprintMatches(row: { stateFingerprint: string }, computed: { stateFingerprint: string }): boolean {
  return row.stateFingerprint === computed.stateFingerprint
}

// ─── goal CRUD ──────────────────────────────────────────────────────────────────

async function loadOwnedGoal(guestId: string, goalId: string) {
  const goal = await db.futurePathGoal.findUnique({ where: { id: goalId } })
  if (!goal || goal.guestId !== guestId) return null // a stranger's goal is an honest 404
  return goal
}

/** Narrow a loaded goal to its (validated) scope pin, or null when stated-only. */
function scopedGoalOf(goal: { id: string; domain: string | null; scopeKey: string | null }): { id: string; domain: string; scopeKey: string } | null {
  if (!goal.domain || !goal.scopeKey) return null
  return { id: goal.id, domain: goal.domain, scopeKey: goal.scopeKey }
}

async function goalRequirements(goalId: string): Promise<Array<{ requirementId: string; nodeId: string; refId: string; domain: string; createdAt: Date }>> {
  const rows = await db.futurePathRequirement.findMany({
    where: { goalId },
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    select: { id: true, nodeId: true, refId: true, domain: true, createdAt: true },
  })
  return rows.map(r => ({ requirementId: r.id, nodeId: r.nodeId, refId: r.refId, domain: r.domain, createdAt: r.createdAt }))
}

export interface CreateGoalInput {
  guestId: string
  title: string
  motivation?: string | null
  outcomeNote?: string | null
  targetDate?: string | null
  domain?: FuturePathDomain | null
  scopeKey?: string | null
}

export async function createFuturePathGoal(input: CreateGoalInput): Promise<{ ok: true; goalId: string } | { ok: false; status: number; error: string }> {
  const activeCount = await db.futurePathGoal.count({
    where: { guestId: input.guestId, status: { not: 'ARCHIVED' } },
  })
  if (activeCount >= FUTUREPATH_GOAL_CAP) {
    return { ok: false, status: 409, error: `You can hold up to ${FUTUREPATH_GOAL_CAP} non-archived FuturePath goals. Archive or delete one first.` }
  }

  let scopeLabel: string | null = null
  if (input.domain && input.scopeKey) {
    const scope = await validateScope(input.domain, input.scopeKey)
    if (!scope.ok) return { ok: false, status: scope.status, error: scope.error ?? 'That scope is not available.' }
    scopeLabel = scope.scopeLabel ?? null
  }

  const goal = await db.$transaction(async tx => {
    const created = await tx.futurePathGoal.create({
      data: {
        guestId: input.guestId,
        title: input.title,
        motivation: input.motivation ?? null,
        outcomeNote: input.outcomeNote ?? null,
        targetDate: input.targetDate ? new Date(input.targetDate) : null,
        domain: input.domain ?? null,
        scopeKey: input.domain && input.scopeKey ? input.scopeKey : null,
        scopeLabel,
        status: 'ACTIVE',
      },
      select: { id: true },
    })
    await tx.futurePathGoalEvent.create({
      data: {
        guestId: input.guestId,
        goalId: created.id,
        kind: 'CREATED',
        detailJson: JSON.stringify({
          title: input.title,
          domain: input.domain ?? null,
          scopeKey: input.domain && input.scopeKey ? input.scopeKey : null,
          hasDeadline: Boolean(input.targetDate),
        }),
      },
    })
    return created
  })

  return { ok: true, goalId: goal.id }
}

export async function listFuturePathGoals(guestId: string): Promise<{ goals: FuturePathGoalSummaryDTO[]; truncated: boolean }> {
  const goals = await db.futurePathGoal.findMany({
    where: { guestId },
    orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
    take: FUTUREPATH_LIST_CAP + 1,
  })
  const truncated = goals.length > FUTUREPATH_LIST_CAP
  const bounded = truncated ? goals.slice(0, FUTUREPATH_LIST_CAP) : goals
  const goalIds = bounded.map(g => g.id)

  const [requirementCounts, versionMaxima] = await Promise.all([
    goalIds.length > 0
      ? db.futurePathRequirement.groupBy({ by: ['goalId'], where: { goalId: { in: goalIds } }, _count: { _all: true } })
      : Promise.resolve([] as Array<{ goalId: string; _count: { _all: number } }>),
    goalIds.length > 0
      ? db.futurePathTrajectory.groupBy({ by: ['goalId'], where: { goalId: { in: goalIds } }, _max: { version: true } })
      : Promise.resolve([] as Array<{ goalId: string; _max: { version: number | null } }>),
  ])

  const countByGoal = new Map(requirementCounts.map(r => [r.goalId, r._count._all]))
  const latestByGoal = new Map<string, { goalId: string; version: number }>(versionMaxima.filter(v => v._max.version != null).map(v => [v.goalId, { goalId: v.goalId, version: v._max.version as number }]))
  const latestVersions = [...latestByGoal.values()]
  const latestRows =
    latestVersions.length > 0
      ? await db.futurePathTrajectory.findMany({
          where: { OR: latestVersions.map(v => ({ goalId: v.goalId, version: v.version })) },
          select: { goalId: true, version: true, stateFingerprint: true, computedAt: true, stateJson: true },
        })
      : []

  const summaryByGoal = new Map(
    latestRows.map(r => {
      const state = parseStateJson(r.stateJson)
      return [r.goalId, { version: r.version, stateFingerprint: r.stateFingerprint, computedAt: r.computedAt.toISOString(), coverage: state?.coverage ?? null }]
    }),
  )

  return {
    truncated,
    goals: bounded.map(g => {
      const t = summaryByGoal.get(g.id)
      return {
        id: g.id,
        title: g.title,
        status: g.status as FuturePathGoalStatus,
        motivation: g.motivation,
        outcomeNote: g.outcomeNote,
        targetDate: isoOrNull(g.targetDate),
        domain: (g.domain as FuturePathDomain | null) ?? null,
        scopeKey: g.scopeKey,
        scopeLabel: g.scopeLabel,
        createdAt: g.createdAt.toISOString(),
        updatedAt: g.updatedAt.toISOString(),
        requirementCount: countByGoal.get(g.id) ?? 0,
        trajectory:
          t && t.coverage
            ? { version: t.version, stateFingerprint: t.stateFingerprint, computedAt: t.computedAt, coverage: t.coverage }
            : null,
      }
    }),
  }
}

// Legal goal status transitions (validated server-side; anything else is 409).
const GOAL_TRANSITIONS: Record<FuturePathGoalStatus, FuturePathGoalStatus[]> = {
  ACTIVE: ['PAUSED', 'COMPLETED', 'ARCHIVED'],
  PAUSED: ['ACTIVE'],
  COMPLETED: ['ACTIVE'],
  ARCHIVED: ['ACTIVE'],
}

export interface UpdateGoalInput {
  guestId: string
  goalId: string
  title?: string
  motivation?: string | null
  outcomeNote?: string | null
  targetDate?: string | null
  status?: FuturePathGoalStatus
}

export async function updateFuturePathGoal(input: UpdateGoalInput): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const goal = await loadOwnedGoal(input.guestId, input.goalId)
  if (!goal) return { ok: false, status: 404, error: 'No such FuturePath goal.' }

  const currentStatus = goal.status as FuturePathGoalStatus
  const statedChanged =
    (input.title !== undefined && input.title !== goal.title) ||
    (input.motivation !== undefined && input.motivation !== goal.motivation) ||
    (input.outcomeNote !== undefined && input.outcomeNote !== goal.outcomeNote) ||
    (input.targetDate !== undefined && (input.targetDate ?? null) !== isoOrNull(goal.targetDate))

  let statusChangedTo: FuturePathGoalStatus | null = null
  if (input.status !== undefined && input.status !== currentStatus) {
    if (!GOAL_TRANSITIONS[currentStatus].includes(input.status)) {
      return { ok: false, status: 409, error: `A ${currentStatus.toLowerCase()} goal cannot move straight to ${input.status.toLowerCase()}. Restore it to active first.` }
    }
    statusChangedTo = input.status
  }

  await db.$transaction(async tx => {
    await tx.futurePathGoal.update({
      where: { id: goal.id },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.motivation !== undefined ? { motivation: input.motivation } : {}),
        ...(input.outcomeNote !== undefined ? { outcomeNote: input.outcomeNote } : {}),
        ...(input.targetDate !== undefined ? { targetDate: input.targetDate ? new Date(input.targetDate) : null } : {}),
        ...(statusChangedTo === 'PAUSED' ? { status: 'PAUSED', pausedAt: new Date() } : {}),
        ...(statusChangedTo === 'COMPLETED' ? { status: 'COMPLETED', completedAt: new Date() } : {}),
        ...(statusChangedTo === 'ARCHIVED' ? { status: 'ARCHIVED', archivedAt: new Date() } : {}),
        ...(statusChangedTo === 'ACTIVE' ? { status: 'ACTIVE', pausedAt: null, completedAt: null, archivedAt: null } : {}),
      },
    })
    if (statedChanged) {
      await tx.futurePathGoalEvent.create({
        data: {
          guestId: input.guestId,
          goalId: goal.id,
          kind: 'STATED_EDITED',
          detailJson: JSON.stringify({
            ...(input.title !== undefined ? { title: input.title } : {}),
            ...(input.motivation !== undefined ? { motivationChanged: true } : {}),
            ...(input.outcomeNote !== undefined ? { outcomeNoteChanged: true } : {}),
            ...(input.targetDate !== undefined ? { targetDateSet: input.targetDate ?? null } : {}),
          }),
        },
      })
    }
    if (statusChangedTo) {
      await tx.futurePathGoalEvent.create({
        data: {
          guestId: input.guestId,
          goalId: goal.id,
          kind: 'STATUS_CHANGED',
          detailJson: JSON.stringify({ from: currentStatus, to: statusChangedTo }),
        },
      })
    }
  })

  return { ok: true }
}

export async function deleteFuturePathGoal(guestId: string, goalId: string): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const goal = await loadOwnedGoal(guestId, goalId)
  if (!goal) return { ok: false, status: 404, error: 'No such FuturePath goal.' }
  await db.$transaction(async tx => {
    await tx.futurePathRequirement.deleteMany({ where: { goalId } })
    await tx.futurePathTrajectory.deleteMany({ where: { goalId } })
    await tx.futurePathGoalEvent.deleteMany({ where: { goalId } })
    await tx.futurePathGoal.delete({ where: { id: goalId } })
  })
  return { ok: true }
}

// ─── requirements ───────────────────────────────────────────────────────────────

export async function addFuturePathRequirement(
  guestId: string,
  goalId: string,
  nodeId: string,
  opts: { tz?: string | null } = {},
): Promise<{ ok: true; requirementId: string } | { ok: false; status: number; error: string }> {
  const goal = await loadOwnedGoal(guestId, goalId)
  if (!goal) return { ok: false, status: 404, error: 'No such FuturePath goal.' }
  if (!goal.domain || !goal.scopeKey) {
    return { ok: false, status: 409, error: 'This goal has no curriculum scope yet — requirements need a mapped exam or course goal.' }
  }
  if (goal.status !== 'ACTIVE') {
    return { ok: false, status: 409, error: 'Requirements can only be added while the goal is active.' }
  }

  const domain = goal.domain as FuturePathDomain
  const parsed = domain === 'EXAM' ? parseExamNodeId(nodeId) : parseAcademicNodeId(nodeId)
  if (!parsed || parsed.topic == null) {
    return { ok: false, status: 400, error: 'That node is not a topic-level curriculum node.' }
  }
  const scopeSlug = domain === 'EXAM' ? (parsed as { exam: string }).exam : (parsed as { course: string }).course
  if (scopeSlug !== goal.scopeKey) {
    return { ok: false, status: 400, error: 'That topic belongs to a different exam or course than this goal.' }
  }

  const refId = parsed.topic
  const existingCount = await db.futurePathRequirement.count({ where: { goalId } })
  if (existingCount >= FUTUREPATH_REQUIREMENT_CAP) {
    return { ok: false, status: 409, error: `A goal can carry up to ${FUTUREPATH_REQUIREMENT_CAP} requirements.` }
  }

  // Resolve at add time to guarantee the node exists in the catalogue NOW.
  const resolution = await resolveNodeForAdd(domain, nodeId)
  if (!resolution) {
    return { ok: false, status: 400, error: 'That topic is not in the catalogue for this exam or course.' }
  }

  try {
    const created = await db.$transaction(async tx => {
      const row = await tx.futurePathRequirement.create({
        data: {
          guestId,
          goalId,
          domain,
          nodeId,
          refId: resolution.refId,
          source: 'LEARNER_STATED',
          sortOrder: existingCount,
        },
        select: { id: true },
      })
      await tx.futurePathGoalEvent.create({
        data: { guestId, goalId, kind: 'REQUIREMENT_ADDED', detailJson: JSON.stringify({ nodeId, label: resolution.label }) },
      })
      return row
    })
    await reconcileTrajectory(guestId, { id: goal.id, domain: goal.domain, scopeKey: goal.scopeKey }, await goalRequirements(goalId), { tz: opts.tz })
    return { ok: true, requirementId: created.id }
  } catch (err) {
    const code = (err as { code?: string }).code
    if (code === 'P2002') return { ok: false, status: 409, error: 'This topic is already a requirement of this goal.' }
    throw err
  }
}

export async function removeFuturePathRequirement(
  guestId: string,
  goalId: string,
  requirementId: string,
  opts: { tz?: string | null } = {},
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const goal = await loadOwnedGoal(guestId, goalId)
  if (!goal) return { ok: false, status: 404, error: 'No such FuturePath goal.' }
  if (goal.status !== 'ACTIVE') {
    return { ok: false, status: 409, error: 'Requirements can only be removed while the goal is active.' }
  }
  const requirement = await db.futurePathRequirement.findUnique({ where: { id: requirementId } })
  if (!requirement || requirement.goalId !== goalId || requirement.guestId !== guestId) {
    return { ok: false, status: 404, error: 'No such requirement on this goal.' }
  }
  await db.$transaction(async tx => {
    await tx.futurePathRequirement.delete({ where: { id: requirementId } })
    await tx.futurePathGoalEvent.create({
      data: { guestId, goalId, kind: 'REQUIREMENT_REMOVED', detailJson: JSON.stringify({ nodeId: requirement.nodeId }) },
    })
  })
  const scoped = scopedGoalOf(goal)
  if (!scoped) return { ok: false, status: 409, error: 'This goal has no curriculum scope to recompute.' }
  await reconcileTrajectory(guestId, scoped, await goalRequirements(goalId), { tz: opts.tz })
  return { ok: true }
}

// ─── step controls (learner-controlled, versioned, carried forward) ────────────

export async function applyFuturePathStepControl(
  guestId: string,
  goalId: string,
  action: 'DISMISS' | 'RESTORE' | 'MOVE',
  stepKey: string,
  position: number | null,
  opts: { tz?: string | null } = {},
): Promise<{ ok: true; trajectory: FuturePathTrajectoryDTO } | { ok: false; status: number; error: string }> {
  const goal = await loadOwnedGoal(guestId, goalId)
  if (!goal) return { ok: false, status: 404, error: 'No such FuturePath goal.' }
  if (goal.status !== 'ACTIVE') {
    return { ok: false, status: 409, error: 'Steps can only be changed while the goal is active.' }
  }
  const prev = await latestTrajectory(goalId)
  const prevState = prev ? parseStateJson(prev.stateJson) : null
  const existing = prevState?.stages.find(s => s.key === stepKey)
  if (!existing) {
    return { ok: false, status: 404, error: 'No such step in the current trajectory.' }
  }
  if (action === 'MOVE' && position == null) {
    return { ok: false, status: 400, error: 'Moving a step needs a position.' }
  }

  const controls: Map<string, FuturePathEngineControl> = extractControls(prevState)
  const current = controls.get(stepKey) ?? { dismissed: existing.status === 'DISMISSED', learnerOrder: existing.learnerOrder }
  if (action === 'DISMISS') controls.set(stepKey, { ...current, dismissed: true })
  if (action === 'RESTORE') controls.set(stepKey, { ...current, dismissed: false })
  if (action === 'MOVE') controls.set(stepKey, { ...current, learnerOrder: position as number })

  const learnerActions = {
    dismissed: action === 'DISMISS' ? [stepKey] : [],
    restored: action === 'RESTORE' ? [stepKey] : [],
    reordered: action === 'MOVE' ? [stepKey] : [],
  }

  const scoped = scopedGoalOf(goal)
  if (!scoped) return { ok: false, status: 409, error: 'This goal has no curriculum scope to recompute.' }
  const outcome = await reconcileTrajectory(guestId, scoped, await goalRequirements(goalId), { tz: opts.tz, learnerActions, controlsOverride: controls })
  if (!outcome.trajectory) return { ok: false, status: 500, error: 'The trajectory could not be recomputed. Please try again.' }
  return { ok: true, trajectory: outcome.trajectory }
}

// ─── detail + recompute ─────────────────────────────────────────────────────────

export async function recomputeFuturePathGoal(
  guestId: string,
  goalId: string,
  opts: { tz?: string | null } = {},
): Promise<{ ok: true; trajectory: FuturePathTrajectoryDTO | null; reproduced: boolean } | { ok: false; status: number; error: string }> {
  const goal = await loadOwnedGoal(guestId, goalId)
  if (!goal) return { ok: false, status: 404, error: 'No such FuturePath goal.' }
  if (!goal.domain || !goal.scopeKey) return { ok: true, trajectory: null, reproduced: true }
  if (goal.status !== 'ACTIVE') {
    // A paused / completed / archived goal is frozen — honest, no recomputation.
    const prev = await latestTrajectory(goalId)
    const state = prev ? parseStateJson(prev.stateJson) : null
    return { ok: true, trajectory: prev ? metaOf(prev, state, true) : null, reproduced: true }
  }
  const outcome = await reconcileTrajectory(guestId, { id: goal.id, domain: goal.domain, scopeKey: goal.scopeKey }, await goalRequirements(goalId), { tz: opts.tz })
  return { ok: true, trajectory: outcome.trajectory, reproduced: outcome.reproduced }
}

export async function getFuturePathGoalDetail(guestId: string, goalId: string, opts: { tz?: string | null } = {}): Promise<FuturePathGoalDetailDTO | null> {
  const goal = await loadOwnedGoal(guestId, goalId)
  if (!goal) return null

  const outcome = await recomputeFuturePathGoal(guestId, goalId, opts)
  const trajectory = outcome.ok ? outcome.trajectory : null
  if (!outcome.ok) console.error('[futurepath-service] detail recompute failed', outcome.error)

  const events = await db.futurePathGoalEvent.findMany({
    where: { goalId },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: FUTUREPATH_EVENT_LIMIT,
    select: { id: true, kind: true, detailJson: true, createdAt: true },
  })

  let twinAnchor: FuturePathGoalDetailDTO['twinAnchor'] = null
  if (goal.domain && goal.scopeKey) {
    const twin = await db.learningTwinSnapshot.findUnique({
      where: { guestId_domain_scopeKey: { guestId, domain: goal.domain, scopeKey: goal.scopeKey } },
      select: { version: true, stateFingerprint: true, twinSchemaVersion: true },
    })
    if (twin) twinAnchor = { version: twin.version, stateFingerprint: twin.stateFingerprint, twinSchemaVersion: twin.twinSchemaVersion }
  }

  return {
    goal: {
      id: goal.id,
      title: goal.title,
      status: goal.status as FuturePathGoalStatus,
      motivation: goal.motivation,
      outcomeNote: goal.outcomeNote,
      targetDate: isoOrNull(goal.targetDate),
      domain: (goal.domain as FuturePathDomain | null) ?? null,
      scopeKey: goal.scopeKey,
      scopeLabel: goal.scopeLabel,
      createdAt: goal.createdAt.toISOString(),
      updatedAt: goal.updatedAt.toISOString(),
    },
    trajectory,
    twinAnchor,
    events: events.map(e => ({ id: e.id, kind: e.kind, detail: parseDetailJson(e.detailJson), createdAt: e.createdAt.toISOString() })),
    stages: FP_STAGE_DEFS,
    semantics: FUTUREPATH_SEMANTICS,
  }
}

/** Step list shape for the API surface (the canonical state's stages verbatim). */
export function stepsOfState(state: FuturePathTrajectoryStateDTO | null): FuturePathStepDTO[] {
  return state?.stages ?? []
}
