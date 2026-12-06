import { describe, it, expect, beforeAll, afterAll, mock } from 'bun:test'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PrismaClient } from '@prisma/client'

// ─── Simulation Universe — real-persistence integration (SIMULATION-UNIVERSE-1) ──
// Runs the scenario service against a REAL isolated Prisma + SQLite database
// (the developer DB is never touched). Proves end-to-end:
//   1. begin/resume semantics — one IN_PROGRESS run per (owner, scenario);
//      a live run is resumed with its recorded decisions intact, never stacked,
//      and the activeKey uniqueness is the enforcement backstop,
//   2. strict-sequence decision records — 409 + expectedDecisionId on stale or
//      out-of-sequence writes, immutable committed decisions, idempotent
//      identical replay,
//   3. server-authoritative idempotent submission — duplicate submit returns
//      the stored outcome with duplicate:true; partial runs submit with honest
//      SKIPPED gaps; completion releases the live-run slot so history
//      accumulates on the next begin,
//   4. ownership isolation — another guest's run is an honest 404,
//   5. alignment resolution against a real catalogue — resolved labels and
//      deep links, honest resolved:false on unresolvable nodes,
//   6. NO-MASTERY-LEAK: a complete run lifecycle writes ZERO rows to Attempt,
//      TopicMastery, AcademicTopicMastery, RevisionScheduleItem, MistakeRecord,
//      LearningAction, LearningProof and LearningTwinSnapshot — scenario
//      activity can never move mastery, proof eligibility or the twin.
//   7. privacy lifecycle: runs join the claim-guest stamp.

const dir = mkdtempSync(join(tmpdir(), 'bean-su1-service-'))
const isolatedUrl = `file:${join(dir, 'simulations.db')}`

let client: PrismaClient
mock.module('@/lib/db', () => {
  client = new PrismaClient({ datasources: { db: { url: isolatedUrl } } })
  return { db: client }
})

const OWNER = 'g-su1-service-owner'
const OTHER = 'g-su1-service-other'
const SCENARIO = 'su1-streetlight-fault'

beforeAll(() => {
  execFileSync('bun', ['x', 'prisma', 'migrate', 'deploy'], {
    cwd: process.cwd(),
    env: { ...process.env, DATABASE_URL: isolatedUrl },
    stdio: 'pipe',
    timeout: 180_000,
  })
})

afterAll(async () => {
  await client.$disconnect().catch(() => undefined)
  rmSync(dir, { recursive: true, force: true })
})

async function seedCatalogue() {
  // Minimal real catalogue rows for alignment resolution: TNPSC Group 1 →
  // prelims → gs → science → physics-everyday (the registry's alignment target).
  await client.category.upsert({
    where: { slug: 'cat-test' },
    create: { slug: 'cat-test', name: 'Test category', description: 'Service-test fixture category' },
    update: {},
  })
  const exam = await client.exam.create({
    data: { slug: 'tnpsc-group-1', name: 'TNPSC Group 1', shortName: 'TNPSC Group 1', authority: 'TNPSC', syllabusStatus: 'PARTIAL', contentNote: null, categorySlug: 'cat-test', description: 'Service-test fixture exam' },
  })
  const stage = await client.stage.create({ data: { examId: exam.id, slug: 'prelims', name: 'Prelims', order: 1 } })
  const subject = await client.subject.create({ data: { stageId: stage.id, slug: 'gs', name: 'General Studies', order: 1 } })
  const unit = await client.unit.create({ data: { subjectId: subject.id, slug: 'science', name: 'General Science', order: 1 } })
  const topic = await client.topic.create({
    data: { unitId: unit.id, slug: 'physics-everyday', name: 'Physics: Everyday Concepts', order: 1 },
  })
  return { exam, topic }
}

const { beginRun, recordDecision, submitRun, getRunState, getRunResult, abandonRun, listRuns, getScenarioDetail } = await import('@/lib/simulation/service')
const { getScenarioDefinition } = await import('@/lib/simulation/scenarios')

let seeded: { topicId: string } | null = null

function modelPath() {
  const def = getScenarioDefinition(SCENARIO)!
  return def.decisionPoints.map(d => ({ decisionId: d.id, optionId: d.options.find(o => o.tier === 'MODEL')!.id }))
}

async function countModels(model: () => { count: (args: unknown) => Promise<number> } | undefined, where: unknown): Promise<number> {
  if (!model) throw new Error('model missing')
  return model().count({ where })
}

describe('simulation service — begin/resume lifecycle', () => {
  beforeAll(async () => {
    const s = await seedCatalogue()
    seeded = { topicId: s.topic.id }
  })

  it('begins a run and returns the sanitized first decision', async () => {
    const res = await beginRun(OWNER, SCENARIO)
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.data.resumed).toBe(false)
    expect(res.data.state.status).toBe('IN_PROGRESS')
    expect(res.data.state.recordedCount).toBe(0)
    expect(res.data.state.decisionCount).toBe(5)
    expect(res.data.state.nextDecision).not.toBeNull()
    const json = JSON.stringify(res.data)
    const def = getScenarioDefinition(SCENARIO)!
    for (const d of def.decisionPoints) {
      for (const o of d.options) {
        expect(json).not.toContain(o.feedback)
        expect(json).not.toContain(o.consequence)
      }
    }
  })

  it('resumes the live run instead of stacking a second one', async () => {
    const again = await beginRun(OWNER, SCENARIO)
    expect(again.ok).toBe(true)
    if (!again.ok) return
    expect(again.data.resumed).toBe(true)
    const rows = await client.simulationRun.findMany({ where: { guestId: OWNER, scenarioId: SCENARIO, status: 'IN_PROGRESS' } })
    expect(rows.length).toBe(1)
  })

  it('keeps a different guest fully isolated (no shared live-run slot)', async () => {
    const res = await beginRun(OTHER, SCENARIO)
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.data.resumed).toBe(false)
    const rows = await client.simulationRun.findMany({ where: { scenarioId: SCENARIO, status: 'IN_PROGRESS' } })
    expect(rows.length).toBe(2)
  })

  it('a live run pinned to a retired definition version cannot be silently replayed', async () => {
    // Simulate registry evolution: a run whose scenarioVersion no longer exists.
    const strayed = await client.simulationRun.create({
      data: {
        guestId: OWNER,
        scenarioId: 'su1-stream-sampling',
        scenarioVersion: 99,
        decisionCount: 5,
        status: 'IN_PROGRESS',
        decisionsJson: '{}',
        activeKey: `${OWNER}:su1-stream-sampling`,
      },
    })
    const res = await beginRun(OWNER, 'su1-stream-sampling')
    expect(res.ok).toBe(false)
    if (res.ok) return
    expect(res.status).toBe(409)
    await client.simulationRun.delete({ where: { id: strayed.id } })
  })
})

describe('simulation service — decision recording', () => {
  it('records decisions in sequence and reveals rubric only for the chosen option', async () => {
    const path = modelPath()
    const begin = await beginRun(OWNER, SCENARIO)
    expect(begin.ok).toBe(true)
    if (!begin.ok) return
    const runId = begin.data.runId

    for (let i = 0; i < path.length; i++) {
      const state = await getRunState(OWNER, runId)
      expect(state.ok).toBe(true)
      if (!state.ok) return
      expect(state.data.state.nextDecision?.id).toBe(path[i].decisionId)

      const res = await recordDecision(OWNER, runId, path[i].decisionId, path[i].optionId)
      expect(res.ok).toBe(true)
      if (!res.ok) return
      expect(res.data.tier).toBe('MODEL')
      expect(res.data.feedback.length).toBeGreaterThan(0)
      expect(res.data.consequence.length).toBeGreaterThan(0)
      expect(res.data.duplicate).toBeUndefined()
    }
  })

  it('rejects out-of-sequence decisions with 409 + the expected decision id', async () => {
    const def = getScenarioDefinition(SCENARIO)!
    const begin = await beginRun(OTHER, SCENARIO)
    if (!begin.ok) throw new Error('begin failed')
    const runId = begin.data.runId
    const future = def.decisionPoints[2]
    const res = await recordDecision(OTHER, runId, future.id, future.options[0].id)
    expect(res.ok).toBe(false)
    if (res.ok) return
    expect(res.status).toBe(409)
    expect(res.expectedDecisionId).toBe(def.decisionPoints[0].id)
  })

  it('committed decisions are immutable and identical replays are idempotent', async () => {
    const def = getScenarioDefinition(SCENARIO)!
    const d0 = def.decisionPoints[0]
    const model = d0.options.find(o => o.tier === 'MODEL')!
    const other = d0.options.find(o => o.tier !== 'MODEL')!
    const begin = await beginRun(OTHER, SCENARIO)
    if (!begin.ok) throw new Error('begin failed')
    const runId = begin.data.runId

    const first = await recordDecision(OTHER, runId, d0.id, model.id)
    expect(first.ok).toBe(true)

    // Identical replay → duplicate:true with the same reveal.
    const replay = await recordDecision(OTHER, runId, d0.id, model.id)
    expect(replay.ok).toBe(true)
    if (replay.ok) expect(replay.data.duplicate).toBe(true)

    // A different option on a committed decision → 409, never an overwrite.
    const change = await recordDecision(OTHER, runId, d0.id, other.id)
    expect(change.ok).toBe(false)
    if (change.ok) return
    expect(change.status).toBe(409)

    const row = await client.simulationRun.findUnique({ where: { id: runId } })
    const decisions = JSON.parse(row!.decisionsJson) as Record<string, { optionId: string }>
    expect(decisions[d0.id].optionId).toBe(model.id)
  })

  it('rejects unknown options with 400', async () => {
    const def = getScenarioDefinition(SCENARIO)!
    const begin = await beginRun(OTHER, SCENARIO)
    if (!begin.ok) throw new Error('begin failed')
    const res = await recordDecision(OTHER, begin.data.runId, def.decisionPoints[1].id, 'no-such-option')
    expect(res.ok).toBe(false)
    if (res.ok) return
    expect(res.status).toBe(400)
  })
})

describe('simulation service — submission and history', () => {
  it('submits server-authoritatively, is idempotent, and releases the live-run slot', async () => {
    const path = modelPath()
    const begin = await beginRun(OWNER, SCENARIO)
    if (!begin.ok) throw new Error('begin failed')
    const runId = begin.data.runId
    for (const step of path) {
      const r = await recordDecision(OWNER, runId, step.decisionId, step.optionId)
      expect(r.ok).toBe(true)
    }

    const sub = await submitRun(OWNER, runId)
    expect(sub.ok).toBe(true)
    if (!sub.ok) return
    expect(sub.data.duplicate).toBe(false)
    expect(sub.data.outcome.tierCounts.MODEL).toBe(5)
    expect(sub.data.outcome.runId).toBe(runId)
    expect(sub.data.outcome.scenarioVersion).toBe(1)

    // Duplicate submit returns the stored outcome — never a recompute from
    // client data, never a second completion.
    const dup = await submitRun(OWNER, runId)
    expect(dup.ok).toBe(true)
    if (!dup.ok) return
    expect(dup.data.duplicate).toBe(true)
    expect(dup.data.outcome.completedAt).toBe(sub.data.outcome.completedAt)

    const row = await client.simulationRun.findUnique({ where: { id: runId } })
    expect(row!.status).toBe('COMPLETED')
    expect(row!.activeKey).toBeNull()

    // History accumulates: a fresh begin creates a NEW run (resume impossible).
    const again = await beginRun(OWNER, SCENARIO)
    expect(again.ok).toBe(true)
    if (!again.ok) return
    expect(again.data.resumed).toBe(false)
    expect(again.data.runId).not.toBe(runId)
    const total = await client.simulationRun.count({ where: { guestId: OWNER, scenarioId: SCENARIO } })
    expect(total).toBe(2)
  })

  it('partial runs submit with honest SKIPPED gaps', async () => {
    const def = getScenarioDefinition(SCENARIO)!
    const begin = await beginRun(OTHER, SCENARIO)
    if (!begin.ok) throw new Error('begin failed')
    const runId = begin.data.runId
    const d0 = def.decisionPoints[0]
    const model = d0.options.find(o => o.tier === 'MODEL')!
    const r = await recordDecision(OTHER, runId, d0.id, model.id)
    expect(r.ok).toBe(true)

    const sub = await submitRun(OTHER, runId)
    expect(sub.ok).toBe(true)
    if (!sub.ok) return
    expect(sub.data.outcome.decidedCount).toBe(1)
    expect(sub.data.outcome.skippedCount).toBe(4)
    expect(sub.data.outcome.tierCounts.SKIPPED).toBe(4)
  })

  it('a completed run cannot be re-recorded or abandoned', async () => {
    const def = getScenarioDefinition(SCENARIO)!
    const runs = await client.simulationRun.findMany({ where: { guestId: OWNER, scenarioId: SCENARIO, status: 'COMPLETED' } })
    const runId = runs[0].id
    const d1 = def.decisionPoints[1]
    const rec = await recordDecision(OWNER, runId, d1.id, d1.options[0].id)
    expect(rec.ok).toBe(false)
    if (!rec.ok) expect(rec.status).toBe(409)
    const ab = await abandonRun(OWNER, runId)
    expect(ab.ok).toBe(false)
  })

  it('run history is owner-scoped, bounded and honestly flagged', async () => {
    const res = await listRuns(OWNER)
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.data.runs.length).toBeGreaterThanOrEqual(2)
    for (const r of res.data.runs) {
      expect(r.scenarioTitle.length).toBeGreaterThan(0)
      expect(r.recordedCount).toBeLessThanOrEqual(r.decisionCount)
    }
  })

  it('abandon marks the run ABANDONED and releases the live-run slot', async () => {
    const begin = await beginRun(OTHER, SCENARIO)
    if (!begin.ok) throw new Error('begin failed')
    const runId = begin.data.runId
    const res = await abandonRun(OTHER, runId)
    expect(res.ok).toBe(true)
    const row = await client.simulationRun.findUnique({ where: { id: runId } })
    expect(row!.status).toBe('ABANDONED')
    expect(row!.activeKey).toBeNull()
    // Abandoned runs cannot submit.
    const sub = await submitRun(OTHER, runId)
    expect(sub.ok).toBe(false)
  })
})

describe('simulation service — ownership isolation and lifecycle', () => {
  it('another guest\'s run is an honest 404 on every owner-scoped read', async () => {
    const begin = await beginRun(OWNER, SCENARIO)
    if (!begin.ok) throw new Error('begin failed')
    const runId = begin.data.runId
    const state = await getRunState(OTHER, runId)
    expect(state.ok).toBe(false)
    if (!state.ok) expect(state.status).toBe(404)
    const result = await getRunResult(OTHER, runId)
    expect(result.ok).toBe(false)
  })

  it('runs join the claim-guest stamp (guest rows gain the claiming student id)', async () => {
    // Simulate the claim route's updateMany semantics over a run row.
    const begin = await beginRun(OWNER, SCENARIO)
    if (!begin.ok) throw new Error('begin failed')
    const runId = begin.data.runId
    await client.simulationRun.updateMany({
      where: { guestId: OWNER, studentId: null },
      data: { studentId: 'student-claiming' },
    })
    const row = await client.simulationRun.findUnique({ where: { id: runId } })
    expect(row!.studentId).toBe('student-claiming')
    expect(row!.guestId).toBe(OWNER) // guestId never rewritten
  })
})

describe('simulation service — alignment resolution against the real catalogue', () => {
  it('resolves the seeded catalogue node to its label and a topic deep link', async () => {
    const detail = await getScenarioDetail(SCENARIO)
    expect(detail).not.toBeNull()
    if (!detail) return
    expect(detail.alignments.length).toBe(1)
    const a = detail.alignments[0]
    expect(a.resolved).toBe(true)
    expect(a.label).toBe('Physics: Everyday Concepts')
    expect(a.linkHref).toBe(`#/topic/${seeded!.topicId}`)
  })

  it('an unresolvable node is honest (resolved:false, no fabricated label or link)', async () => {
    const detail = await getScenarioDetail('su1-stream-sampling')
    expect(detail).not.toBeNull()
    if (!detail) return
    // The ecology node was not seeded in this DB — honest absence.
    const a = detail.alignments[0]
    expect(a.resolved).toBe(false)
    expect(a.label).toBeNull()
    expect(a.linkHref).toBeNull()
  })
})

describe('simulation service — NO-MASTERY-LEAK (the integrity pin)', () => {
  it('a complete run lifecycle writes zero rows to any assessment or mastery table', async () => {
    const path = modelPath()
    const before = {
      attempts: await client.attempt.count(),
      topicMastery: await client.topicMastery.count(),
      academicTopicMastery: await client.academicTopicMastery.count(),
      revision: await client.revisionScheduleItem.count(),
      mistakes: await client.mistakeRecord.count(),
      actions: await client.learningAction.count(),
      proofs: await client.learningProof.count(),
      twinSnapshots: await client.learningTwinSnapshot.count(),
      mappings: await client.documentTopicMapping.count(),
    }
    expect(before.attempts).toBe(0)
    expect(before.topicMastery).toBe(0)

    // Full lifecycle for BOTH owners: begin → every decision → submit → review.
    for (const owner of [OWNER, OTHER]) {
      const begin = await beginRun(owner, SCENARIO)
      if (!begin.ok) throw new Error('begin failed')
      for (const step of path) {
        const r = await recordDecision(owner, begin.data.runId, step.decisionId, step.optionId)
        expect(r.ok).toBe(true)
      }
      const sub = await submitRun(owner, begin.data.runId)
      expect(sub.ok).toBe(true)
      const res = await getRunResult(owner, begin.data.runId)
      expect(res.ok).toBe(true)
    }

    const after = {
      attempts: await client.attempt.count(),
      topicMastery: await client.topicMastery.count(),
      academicTopicMastery: await client.academicTopicMastery.count(),
      revision: await client.revisionScheduleItem.count(),
      mistakes: await client.mistakeRecord.count(),
      actions: await client.learningAction.count(),
      proofs: await client.learningProof.count(),
      twinSnapshots: await client.learningTwinSnapshot.count(),
      mappings: await client.documentTopicMapping.count(),
    }
    expect(after).toEqual(before) // byte-identical zero footprint everywhere
    const runs = await client.simulationRun.count()
    expect(runs).toBeGreaterThanOrEqual(2) // the scenario evidence itself exists
  })
})

// Helper kept for parity with future rate-limit assertions in route tests.
export { countModels }
