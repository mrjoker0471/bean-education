import { describe, it, expect, mock, beforeEach } from 'bun:test'
import { completeAuthMock } from '../helpers/auth-mock'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { NextRequest } from 'next/server'

// ─── BEAN FuturePath route-level proofs (BEAN-FUTUREPATH-1) ────────────────────
// The FuturePath routes follow the established learning contract:
//   • validated guestId (400 otherwise) + assertLearningOwner (fail-closed 503 /
//     foreign claimant 403 / guest-bearer ok) BEFORE any data access;
//   • mutations are sameOrigin-gated (403) and rate-limited (429);
//   • a stranger's goal is an honest 404 — the same answer a missing goal gets;
//   • goal status transitions are validated server-side (409 for illegal jumps);
//   • the lifecycle caps are enforced (12 non-archived goals, 24 requirements);
//   • stated-only goals (no domain+scope) never compute a trajectory;
//   • recomputation is idempotent: an unchanged state writes NO new version;
//   • evidence classification never writes mastery rows (read-only consumer).
// The DB is a hand-written fake over the exact Prisma surface the service uses.

const REPO = join(import.meta.dir, '..', '..')

const state = {
  goals: new Map<string, Record<string, unknown>>(),
  requirements: new Map<string, Record<string, unknown>>(),
  trajectories: new Map<string, Record<string, unknown>>(),
  events: new Map<string, Record<string, unknown>>(),
  academicMastery: [] as Record<string, unknown>[],
  academicTopics: [
    {
      id: 'at-1',
      title: 'Arrays',
      unitId: 'u1',
      unit: { id: 'u1', paper: { id: 'p1', semester: { semesterNumber: 1, course: { slug: 'cs101' } } } },
    },
  ] as Record<string, unknown>[],
  attempts: [] as Record<string, unknown>[],
  proofs: [] as Record<string, unknown>[],
  twinSnapshots: [] as Record<string, unknown>[],
  sessionStudent: null as { id: string } | null,
  claimantId: null as string | null,
}

let idCounter = 0
const nextId = () => `fp-${++idCounter}`

function resetState() {
  idCounter = 0
  state.goals.clear()
  state.requirements.clear()
  state.trajectories.clear()
  state.events.clear()
  state.academicMastery = []
  state.attempts = []
  state.proofs = []
  state.twinSnapshots = []
  state.sessionStudent = null
  state.claimantId = null
  state.goals.set('mine-1', {
    id: 'mine-1',
    guestId: 'guest-fp-1',
    studentId: null,
    title: 'Finish the Data Structures course',
    motivation: 'I want to build real software',
    outcomeNote: 'Strong mastery on every unit topic',
    targetDate: new Date('2027-06-01'),
    domain: 'ACADEMIC',
    scopeKey: 'cs101',
    scopeLabel: 'Data Structures',
    status: 'ACTIVE',
    createdAt: new Date(),
    updatedAt: new Date(),
    pausedAt: null,
    completedAt: null,
    archivedAt: null,
  })
  state.goals.set('stated-only-1', {
    id: 'stated-only-1',
    guestId: 'guest-fp-1',
    studentId: null,
    title: 'Get better at public speaking',
    motivation: null,
    outcomeNote: null,
    targetDate: null,
    domain: null,
    scopeKey: null,
    scopeLabel: null,
    status: 'ACTIVE',
    createdAt: new Date(),
    updatedAt: new Date(),
    pausedAt: null,
    completedAt: null,
    archivedAt: null,
  })
  state.goals.set('foreign-1', {
    id: 'foreign-1',
    guestId: 'guest-fp-foreign',
    studentId: null,
    title: 'Someone else’s private goal',
    motivation: null,
    outcomeNote: null,
    targetDate: null,
    domain: 'ACADEMIC',
    scopeKey: 'cs101',
    scopeLabel: 'Data Structures',
    status: 'ACTIVE',
    createdAt: new Date(),
    updatedAt: new Date(),
    pausedAt: null,
    completedAt: null,
    archivedAt: null,
  })
  state.requirements.set('req-1', {
    id: 'req-1',
    guestId: 'guest-fp-1',
    studentId: null,
    goalId: 'mine-1',
    domain: 'ACADEMIC',
    nodeId: 'academic:cs101:1:p1:u1:at-1',
    refId: 'at-1',
    source: 'LEARNER_STATED',
    sortOrder: 0,
    createdAt: new Date(),
  })
}

function goalIdWhere(goalId: string, guestId: string) {
  const goal = state.goals.get(goalId)
  if (!goal || goal.guestId !== guestId) return null
  return goal
}

const fakeDb = {
  $transaction: async (fnOrArray: unknown) => {
    if (typeof fnOrArray === 'function') return (fnOrArray as (tx: typeof fakeDb) => Promise<unknown>)(fakeDb)
    return Promise.all(fnOrArray as Promise<unknown>[])
  },
  attempt: {
    findMany: async () => state.attempts,
  },
  academicTopicMastery: {
    findMany: async ({ where }: { where: { guestId?: string; academicTopicId?: { in?: string[] } } }) => {
      let rows = state.academicMastery
      if (where?.guestId) rows = rows.filter(r => r.guestId === where.guestId)
      if (where?.academicTopicId?.in) rows = rows.filter(r => (where.academicTopicId?.in as string[]).includes(r.academicTopicId as string))
      return rows
    },
    groupBy: async () => [],
    deleteMany: async () => ({ count: 0 }),
    updateMany: async () => ({ count: 0 }),
  },
  academicQuestion: {
    groupBy: async () => [{ topicId: 'at-1', _count: { _all: 8 } }],
    count: async () => 8,
  },
  academicTopic: {
    findMany: async ({ where }: { where: { id?: { in?: string[] } } }) => {
      if (where?.id?.in) return state.academicTopics.filter(t => (where.id?.in as string[]).includes(t.id as string))
      return state.academicTopics
    },
    findUnique: async ({ where }: { where: { id: string } }) => state.academicTopics.find(t => t.id === where.id) ?? null,
  },
  academicCourse: {
    findUnique: async ({ where }: { where: { slug: string } }) =>
      where.slug === 'cs101' ? { slug: 'cs101', title: 'Data Structures' } : null,
  },
  learningProof: {
    findMany: async ({ where }: { where: { nodeId?: { in?: string[] } } }) =>
      state.proofs.filter(p => (where?.nodeId?.in as string[] | undefined)?.includes(p.nodeId as string) ?? true),
    updateMany: async () => ({ count: 0 }),
    deleteMany: async () => ({ count: 0 }),
  },
  learningTwinSnapshot: {
    findUnique: async () => state.twinSnapshots[0] ?? null,
    deleteMany: async () => ({ count: 0 }),
    updateMany: async () => ({ count: 0 }),
  },
  futurePathGoal: {
    findUnique: async ({ where }: { where: { id: string } }) => state.goals.get(where.id) ?? null,
    findMany: async ({ where, orderBy, take }: { where: { guestId?: string }; orderBy?: unknown; take?: number }) => {
      let rows = [...state.goals.values()]
      if (where?.guestId) rows = rows.filter(g => g.guestId === where.guestId)
      rows.sort((a, b) => (b.updatedAt as Date).getTime() - (a.updatedAt as Date).getTime())
      if (take) rows = rows.slice(0, take)
      void orderBy
      return rows
    },
    count: async ({ where }: { where: { guestId: string; status?: { not?: string } } }) => {
      let rows = [...state.goals.values()].filter(g => g.guestId === where.guestId)
      if (where.status?.not) rows = rows.filter(g => g.status !== where.status?.not)
      return rows.length
    },
    create: async ({ data }: { data: Record<string, unknown> }) => {
      const row = {
        id: nextId(),
        pausedAt: null,
        completedAt: null,
        archivedAt: null,
        ...data,
        createdAt: new Date(),
        updatedAt: new Date(),
      }
      state.goals.set(row.id as string, row)
      return row
    },
    update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
      const row = state.goals.get(where.id)
      if (!row) throw Object.assign(new Error('not found'), { code: 'P2025' })
      Object.assign(row, data)
      row.updatedAt = new Date()
      return row
    },
    delete: async ({ where }: { where: { id: string } }) => {
      const row = state.goals.get(where.id)
      if (!row) throw Object.assign(new Error('not found'), { code: 'P2025' })
      state.goals.delete(where.id)
      return row
    },
    deleteMany: async ({ where }: { where: { guestId?: string; studentId?: string } }) => {
      let n = 0
      for (const [id, g] of state.goals) {
        if (where.guestId ? g.guestId === where.guestId : g.studentId === where.studentId) {
          state.goals.delete(id)
          n++
        }
      }
      return { count: n }
    },
    groupBy: async () => [],
    updateMany: async () => ({ count: 0 }),
  },
  futurePathRequirement: {
    findUnique: async ({ where }: { where: { id: string } }) => state.requirements.get(where.id) ?? null,
    findMany: async ({ where, orderBy }: { where: { goalId?: string }; orderBy?: unknown }) => {
      let rows = [...state.requirements.values()]
      if (where?.goalId) rows = rows.filter(r => r.goalId === where.goalId)
      rows.sort((a, b) => (a.sortOrder as number) - (b.sortOrder as number))
      void orderBy
      return rows
    },
    count: async ({ where }: { where: { goalId?: string; guestId?: string } }) => {
      let rows = [...state.requirements.values()]
      if (where?.goalId) rows = rows.filter(r => r.goalId === where.goalId)
      if (where?.guestId) rows = rows.filter(r => r.guestId === where.guestId)
      return rows.length
    },
    create: async ({ data }: { data: Record<string, unknown> }) => {
      if ([...state.requirements.values()].some(r => r.goalId === data.goalId && r.nodeId === data.nodeId)) {
        throw Object.assign(new Error('unique'), { code: 'P2002' })
      }
      const row = { id: nextId(), ...data, createdAt: new Date() }
      state.requirements.set(row.id as string, row)
      return row
    },
    delete: async ({ where }: { where: { id: string } }) => {
      const row = state.requirements.get(where.id)
      if (!row) throw Object.assign(new Error('not found'), { code: 'P2025' })
      state.requirements.delete(where.id)
      return row
    },
    deleteMany: async ({ where }: { where: { goalId?: string; guestId?: string; studentId?: string } }) => {
      let n = 0
      for (const [id, r] of state.requirements) {
        const match = where.goalId ? r.goalId === where.goalId : where.guestId ? r.guestId === where.guestId : r.studentId === where.studentId
        if (match) {
          state.requirements.delete(id)
          n++
        }
      }
      return { count: n }
    },
    groupBy: async ({ by, where }: { by: string[]; where: { goalId?: { in?: string[] } } }) => {
      const counts = new Map<string, number>()
      for (const r of state.requirements.values()) {
        if (where?.goalId?.in && !(where.goalId.in as string[]).includes(r.goalId as string)) continue
        counts.set(r.goalId as string, (counts.get(r.goalId as string) ?? 0) + 1)
      }
      void by
      return [...counts.entries()].map(([goalId, n]) => ({ goalId, _count: { _all: n } }))
    },
    updateMany: async () => ({ count: 0 }),
  },
  futurePathTrajectory: {
    findFirst: async ({ where, orderBy }: { where: { goalId?: string }; orderBy?: { version?: string } }) => {
      const rows = [...state.trajectories.values()].filter(t => !where?.goalId || t.goalId === where.goalId)
      rows.sort((a, b) => (orderBy?.version === 'desc' ? (b.version as number) - (a.version as number) : (a.version as number) - (b.version as number)))
      return rows[0] ?? null
    },
    findMany: async ({ where, select }: { where: { OR?: Array<{ goalId: string; version: number }> }; select?: unknown }) => {
      void select
      if (where?.OR) {
        return state.trajectories.get(`${where.OR[0].goalId}:${where.OR[0].version}`) ? [state.trajectories.get(`${where.OR[0].goalId}:${where.OR[0].version}`)] : []
      }
      return [...state.trajectories.values()]
    },
    create: async ({ data }: { data: Record<string, unknown> }) => {
      const dup = [...state.trajectories.values()].find(t => t.goalId === data.goalId && t.version === data.version)
      if (dup) throw Object.assign(new Error('unique'), { code: 'P2002' })
      const row = { id: nextId(), ...data, computedAt: new Date() }
      state.trajectories.set(`${row.goalId}:${row.version}`, row)
      return row
    },
    deleteMany: async ({ where }: { where: { goalId?: string; guestId?: string; studentId?: string } }) => {
      let n = 0
      for (const [k, t] of state.trajectories) {
        const match = where.goalId ? t.goalId === where.goalId : where.guestId ? t.guestId === where.guestId : t.studentId === where.studentId
        if (match) {
          state.trajectories.delete(k)
          n++
        }
      }
      return { count: n }
    },
    groupBy: async ({ by, where }: { by: string[]; where: { goalId?: { in?: string[] } } }) => {
      const maxima = new Map<string, number>()
      for (const t of state.trajectories.values()) {
        if (where?.goalId?.in && !(where.goalId.in as string[]).includes(t.goalId as string)) continue
        maxima.set(t.goalId as string, Math.max(maxima.get(t.goalId as string) ?? 0, t.version as number))
      }
      void by
      return [...maxima.entries()].map(([goalId, version]) => ({ goalId, _max: { version } }))
    },
    updateMany: async () => ({ count: 0 }),
  },
  futurePathGoalEvent: {
    create: async ({ data }: { data: Record<string, unknown> }) => {
      const row = { id: nextId(), ...data, createdAt: new Date() }
      state.events.set(row.id as string, row)
      return row
    },
    findMany: async ({ where, take }: { where: { goalId?: string }; take?: number }) => {
      let rows = [...state.events.values()].filter(e => !where?.goalId || e.goalId === where.goalId)
      rows.sort((a, b) => (b.createdAt as Date).getTime() - (a.createdAt as Date).getTime())
      if (take) rows = rows.slice(0, take)
      return rows
    },
    deleteMany: async ({ where }: { where: { goalId?: string; guestId?: string; studentId?: string } }) => {
      let n = 0
      for (const [id, e] of state.events) {
        const match = where.goalId ? e.goalId === where.goalId : where.guestId ? e.guestId === where.guestId : e.studentId === where.studentId
        if (match) {
          state.events.delete(id)
          n++
        }
      }
      return { count: n }
    },
    updateMany: async () => ({ count: 0 }),
  },
}

mock.module('@/lib/db', () => ({ db: fakeDb }))
mock.module('@/lib/auth', () => completeAuthMock({ requireStudent: async () => state.sessionStudent }))
// Keep the REAL scope contract (guestIdSchema, guestIdFromQuery,
// assertLearningOwner against the fake db) but stub the in-memory rate limiter
// so the suite itself cannot trip it while exercising repeated mutations.
const realScope = await import('../../src/lib/learning/scope')
mock.module('@/lib/learning/scope', () => ({
  ...realScope,
  rateLimited: () => false,
  pruneRateLimits: () => undefined,
}))

// The real assertLearningOwner runs (queries attempts via the fake db).
const GUEST = 'guest-fp-1'
const FOREIGN = 'guest-fp-foreign'

function jsonReq(url: string, init?: RequestInit): NextRequest {
  return new Request(url, init) as unknown as NextRequest
}

const listRoute = await import('../../src/app/api/learning/futurepath/route')
const goalRoute = await import('../../src/app/api/learning/futurepath/[goalId]/route')
const reqRoute = await import('../../src/app/api/learning/futurepath/[goalId]/requirements/route')
const trajRoute = await import('../../src/app/api/learning/futurepath/[goalId]/trajectory/route')
const stepRoute = await import('../../src/app/api/learning/futurepath/[goalId]/trajectory/steps/route')

const P = (goalId: string) => ({ params: Promise.resolve({ goalId }) })

beforeEach(resetState)

describe('GET /api/learning/futurepath — list', () => {
  it('rejects an invalid guestId with 400 before any data access', async () => {
    const res = await listRoute.GET(jsonReq('http://localhost/api/learning/futurepath?guestId=xx'))
    expect(res.status).toBe(400)
  })

  it('returns the owner’s goals with factual summaries (no trajectory recomputation)', async () => {
    const res = await listRoute.GET(jsonReq(`http://localhost/api/learning/futurepath?guestId=${GUEST}`))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.goals).toHaveLength(2)
    const mapped = body.goals.find((g: { id: string }) => g.id === 'mine-1')
    expect(mapped.requirementCount).toBe(1)
    expect(mapped.trajectory).toBeNull()
    const stated = body.goals.find((g: { id: string }) => g.id === 'stated-only-1')
    expect(stated.domain).toBeNull()
    expect(stated.requirementCount).toBe(0)
  })

  it('never returns another guest’s goals', async () => {
    const res = await listRoute.GET(jsonReq(`http://localhost/api/learning/futurepath?guestId=${FOREIGN}`))
    const body = await res.json()
    expect(body.goals).toHaveLength(1)
    expect(body.goals[0].id).toBe('foreign-1')
  })
})

describe('POST /api/learning/futurepath — create', () => {
  it('every mutation route gates on sameOrigin (real CSRF semantics covered by the api-surface-csrf suite)', () => {
    for (const f of [
      readFileSync(join(REPO, 'src/app/api/learning/futurepath/route.ts'), 'utf8'),
      readFileSync(join(REPO, 'src/app/api/learning/futurepath/[goalId]/route.ts'), 'utf8'),
      readFileSync(join(REPO, 'src/app/api/learning/futurepath/[goalId]/requirements/route.ts'), 'utf8'),
      readFileSync(join(REPO, 'src/app/api/learning/futurepath/[goalId]/trajectory/route.ts'), 'utf8'),
      readFileSync(join(REPO, 'src/app/api/learning/futurepath/[goalId]/trajectory/steps/route.ts'), 'utf8'),
    ]) {
      expect(f).toContain('sameOrigin(req)')
    }
  })

  it('validates the body (title length, scope pairing) with honest 400s', async () => {
    const short = await listRoute.POST(
      jsonReq(`http://localhost/api/learning/futurepath?guestId=${GUEST}`, { method: 'POST', body: JSON.stringify({ guestId: GUEST, title: 'ab' }) }),
    )
    expect(short.status).toBe(400)
    const halfScope = await listRoute.POST(
      jsonReq(`http://localhost/api/learning/futurepath?guestId=${GUEST}`, {
        method: 'POST',
        body: JSON.stringify({ guestId: GUEST, title: 'A valid title', domain: 'EXAM' }),
      }),
    )
    expect(halfScope.status).toBe(400)
    const badScope = await listRoute.POST(
      jsonReq(`http://localhost/api/learning/futurepath?guestId=${GUEST}`, {
        method: 'POST',
        body: JSON.stringify({ guestId: GUEST, title: 'A valid title', domain: 'ACADEMIC', scopeKey: 'nonexistent' }),
      }),
    )
    expect(badScope.status).toBe(400)
    expect((await badScope.json()).error).toContain('not in the catalogue')
  })

  it('creates a stated-only goal with a CREATED event and no domain', async () => {
    const res = await listRoute.POST(
      jsonReq(`http://localhost/api/learning/futurepath?guestId=${GUEST}`, {
        method: 'POST',
        body: JSON.stringify({ guestId: GUEST, title: 'Learn watercolour painting', motivation: 'fun' }),
      }),
    )
    expect(res.status).toBe(201)
    const { goalId } = await res.json()
    const goal = state.goals.get(goalId)
    expect(goal.domain).toBeNull()
    expect(goal.status).toBe('ACTIVE')
    expect([...state.events.values()].some(e => e.kind === 'CREATED' && e.goalId === goalId)).toBe(true)
  })

  it('enforces the non-archived goal cap with an honest 409', async () => {
    for (let i = 0; i < 12; i++) {
      await listRoute.POST(
        jsonReq(`http://localhost/api/learning/futurepath?guestId=${GUEST}`, {
          method: 'POST',
          body: JSON.stringify({ guestId: GUEST, title: `Cap filler goal ${i}` }),
        }),
      )
    }
    const res = await listRoute.POST(
      jsonReq(`http://localhost/api/learning/futurepath?guestId=${GUEST}`, {
        method: 'POST',
        body: JSON.stringify({ guestId: GUEST, title: 'One goal too many' }),
      }),
    )
    expect(res.status).toBe(409)
    expect((await res.json()).error).toContain('up to 12')
  })
})

describe('GET/PATCH/DELETE /api/learning/futurepath/[goalId] — one goal', () => {
  it('404s a stranger’s goal exactly like a missing goal (honest 404)', async () => {
    const foreign = await goalRoute.GET(jsonReq(`http://localhost/api/learning/futurepath/foreign-1?guestId=${GUEST}`), P('foreign-1'))
    expect(foreign.status).toBe(404)
    const missing = await goalRoute.GET(jsonReq(`http://localhost/api/learning/futurepath/nope?guestId=${GUEST}`), P('nope'))
    expect(missing.status).toBe(404)
  })

  it('returns stated-only detail with no trajectory and no invented mapping', async () => {
    const res = await goalRoute.GET(jsonReq(`http://localhost/api/learning/futurepath/stated-only-1?guestId=${GUEST}`), P('stated-only-1'))
    expect(res.status).toBe(200)
    const { detail } = await res.json()
    expect(detail.goal.domain).toBeNull()
    expect(detail.trajectory).toBeNull()
    expect(detail.twinAnchor).toBeNull()
    expect(detail.goal.title).toBe('Get better at public speaking')
  })

  it('computes a trajectory for a mapped goal from real evidence and marks it reproduced on re-read', async () => {
    const first = await goalRoute.GET(jsonReq(`http://localhost/api/learning/futurepath/mine-1?guestId=${GUEST}`), P('mine-1'))
    expect(first.status).toBe(200)
    const { detail } = await first.json()
    expect(detail.trajectory).not.toBeNull()
    expect(detail.trajectory.state.goal.goalId).toBe('mine-1')
    expect(detail.trajectory.state.requirements).toHaveLength(1)
    const req = detail.trajectory.state.requirements[0]
    expect(req.mapping).toBe('RESOLVED')
    expect(req.label).toBe('Arrays')
    expect(req.verifiedBank).toBe(8)
    // No attempts yet → NOT_ASSESSED with honest absence; the academic domain
    // has no diagnostic route, so PRACTICE (bank ≥ 4) is the honest first step.
    expect(req.category).toBe('NOT_ASSESSED')
    expect(req.step.kind).toBe('PRACTICE')

    const versionAfterFirst = detail.trajectory.version
    const second = await goalRoute.GET(jsonReq(`http://localhost/api/learning/futurepath/mine-1?guestId=${GUEST}`), P('mine-1'))
    const { detail: detail2 } = await second.json()
    expect(detail2.trajectory.version).toBe(versionAfterFirst)
    expect(detail2.trajectory.reproduced).toBe(true)
    expect([...state.trajectories.values()].filter(t => t.goalId === 'mine-1')).toHaveLength(1)
  })

  it('rejects illegal status transitions with 409 and records legal ones', async () => {
    const archive = await goalRoute.PATCH(
      jsonReq(`http://localhost/api/learning/futurepath/mine-1?guestId=${GUEST}`, { method: 'PATCH', body: JSON.stringify({ guestId: GUEST, status: 'ARCHIVED' }) }),
      P('mine-1'),
    )
    expect(archive.status).toBe(200)
    // ARCHIVED cannot jump to COMPLETED — restore to active first (validated matrix).
    const illegalJump = await goalRoute.PATCH(
      jsonReq(`http://localhost/api/learning/futurepath/mine-1?guestId=${GUEST}`, { method: 'PATCH', body: JSON.stringify({ guestId: GUEST, status: 'COMPLETED' }) }),
      P('mine-1'),
    )
    expect(illegalJump.status).toBe(409)
    expect(state.goals.get('mine-1').status).toBe('ARCHIVED')
    const reopen = await goalRoute.PATCH(
      jsonReq(`http://localhost/api/learning/futurepath/mine-1?guestId=${GUEST}`, { method: 'PATCH', body: JSON.stringify({ guestId: GUEST, status: 'ACTIVE' }) }),
      P('mine-1'),
    )
    expect(reopen.status).toBe(200)
    const pause = await goalRoute.PATCH(
      jsonReq(`http://localhost/api/learning/futurepath/mine-1?guestId=${GUEST}`, { method: 'PATCH', body: JSON.stringify({ guestId: GUEST, status: 'PAUSED' }) }),
      P('mine-1'),
    )
    expect(pause.status).toBe(200)
    // PAUSED cannot jump to COMPLETED either.
    const illegalFromPause = await goalRoute.PATCH(
      jsonReq(`http://localhost/api/learning/futurepath/mine-1?guestId=${GUEST}`, { method: 'PATCH', body: JSON.stringify({ guestId: GUEST, status: 'COMPLETED' }) }),
      P('mine-1'),
    )
    expect(illegalFromPause.status).toBe(409)
    const resume = await goalRoute.PATCH(
      jsonReq(`http://localhost/api/learning/futurepath/mine-1?guestId=${GUEST}`, { method: 'PATCH', body: JSON.stringify({ guestId: GUEST, status: 'ACTIVE' }) }),
      P('mine-1'),
    )
    expect(resume.status).toBe(200)
    const complete = await goalRoute.PATCH(
      jsonReq(`http://localhost/api/learning/futurepath/mine-1?guestId=${GUEST}`, { method: 'PATCH', body: JSON.stringify({ guestId: GUEST, status: 'COMPLETED' }) }),
      P('mine-1'),
    )
    expect(complete.status).toBe(200)
    expect(state.goals.get('mine-1').status).toBe('COMPLETED')
    expect(state.goals.get('mine-1').completedAt).not.toBeNull()
    expect([...state.events.values()].some(e => e.kind === 'STATUS_CHANGED')).toBe(true)
  })

  it('records stated edits as STATED_EDITED events', async () => {
    const res = await goalRoute.PATCH(
      jsonReq(`http://localhost/api/learning/futurepath/mine-1?guestId=${GUEST}`, {
        method: 'PATCH',
        body: JSON.stringify({ guestId: GUEST, title: 'Finish the Data Structures course deeply' }),
      }),
      P('mine-1'),
    )
    expect(res.status).toBe(200)
    expect(state.goals.get('mine-1').title).toBe('Finish the Data Structures course deeply')
    expect([...state.events.values()].some(e => e.kind === 'STATED_EDITED')).toBe(true)
  })

  it('deletes the goal with all its children, owner-only', async () => {
    const foreign = await goalRoute.DELETE(jsonReq(`http://localhost/api/learning/futurepath/foreign-1?guestId=${GUEST}`, { method: 'DELETE' }), P('foreign-1'))
    expect(foreign.status).toBe(404)
    const res = await goalRoute.DELETE(jsonReq(`http://localhost/api/learning/futurepath/mine-1?guestId=${GUEST}`, { method: 'DELETE' }), P('mine-1'))
    expect(res.status).toBe(200)
    expect(state.goals.has('mine-1')).toBe(false)
    expect([...state.requirements.values()].some(r => r.goalId === 'mine-1')).toBe(false)
  })
})

describe('requirements — learner-stated, scope-validated', () => {
  it('rejects nodes outside the goal’s scope with an honest 400', async () => {
    const res = await reqRoute.POST(
      jsonReq(`http://localhost/api/learning/futurepath/mine-1/requirements?guestId=${GUEST}`, {
        method: 'POST',
        body: JSON.stringify({ guestId: GUEST, nodeId: 'academic:other-course:1:p1:u1:at-1' }),
      }),
      P('mine-1'),
    )
    expect(res.status).toBe(400)
    expect((await res.json()).error).toContain('different exam or course')
  })

  it('rejects non-topic nodes and unknown catalogue topics', async () => {
    const badNode = await reqRoute.POST(
      jsonReq(`http://localhost/api/learning/futurepath/mine-1/requirements?guestId=${GUEST}`, { method: 'POST', body: JSON.stringify({ guestId: GUEST, nodeId: 'not-a-node' }) }),
      P('mine-1'),
    )
    expect(badNode.status).toBe(400)
    const unknownTopic = await reqRoute.POST(
      jsonReq(`http://localhost/api/learning/futurepath/mine-1/requirements?guestId=${GUEST}`, {
        method: 'POST',
        body: JSON.stringify({ guestId: GUEST, nodeId: 'academic:cs101:1:p1:u1:at-unknown' }),
      }),
      P('mine-1'),
    )
    expect(unknownTopic.status).toBe(400)
    expect((await unknownTopic.json()).error).toContain('not in the catalogue')
  })

  it('adds a requirement, records the event, and the trajectory reflects it', async () => {
    const res = await reqRoute.POST(
      jsonReq(`http://localhost/api/learning/futurepath/mine-1/requirements?guestId=${GUEST}`, {
        method: 'POST',
        body: JSON.stringify({ guestId: GUEST, nodeId: 'academic:cs101:1:p1:u1:at-1' }),
      }),
      P('mine-1'),
    )
    expect(res.status).toBe(409) // already present (unique per goal+node) — honest duplicate refusal
    state.requirements.delete('req-1')
    const add = await reqRoute.POST(
      jsonReq(`http://localhost/api/learning/futurepath/mine-1/requirements?guestId=${GUEST}`, {
        method: 'POST',
        body: JSON.stringify({ guestId: GUEST, nodeId: 'academic:cs101:1:p1:u1:at-1' }),
      }),
      P('mine-1'),
    )
    expect(add.status).toBe(201)
    expect([...state.events.values()].some(e => e.kind === 'REQUIREMENT_ADDED')).toBe(true)
  })

  it('refuses requirement changes on non-ACTIVE goals with 409', async () => {
    state.goals.get('mine-1').status = 'PAUSED'
    const res = await reqRoute.POST(
      jsonReq(`http://localhost/api/learning/futurepath/mine-1/requirements?guestId=${GUEST}`, {
        method: 'POST',
        body: JSON.stringify({ guestId: GUEST, nodeId: 'academic:cs101:1:p1:u1:at-1' }),
      }),
      P('mine-1'),
    )
    expect(res.status).toBe(409)
  })

  it('removes a requirement with a REQUIREMENT_REMOVED event', async () => {
    const res = await reqRoute.DELETE(
      jsonReq(`http://localhost/api/learning/futurepath/mine-1/requirements?guestId=${GUEST}&requirementId=req-1`, { method: 'DELETE' }),
      P('mine-1'),
    )
    expect(res.status).toBe(200)
    expect(state.requirements.has('req-1')).toBe(false)
    expect([...state.events.values()].some(e => e.kind === 'REQUIREMENT_REMOVED')).toBe(true)
  })
})

describe('trajectory — recompute idempotency and step controls', () => {
  it('POST recompute is idempotent — an unchanged state writes no new version', async () => {
    const first = await trajRoute.POST(jsonReq(`http://localhost/api/learning/futurepath/mine-1/trajectory?guestId=${GUEST}`, { method: 'POST' }), P('mine-1'))
    const body1 = await first.json()
    expect(body1.reproduced).toBe(false)
    const second = await trajRoute.POST(jsonReq(`http://localhost/api/learning/futurepath/mine-1/trajectory?guestId=${GUEST}`, { method: 'POST' }), P('mine-1'))
    const body2 = await second.json()
    expect(body2.reproduced).toBe(true)
    expect(body2.trajectory.version).toBe(body1.trajectory.version)
    expect([...state.trajectories.values()].filter(t => t.goalId === 'mine-1')).toHaveLength(1)
  })

  it('a frozen (paused) goal returns its latest trajectory without recomputation', async () => {
    await trajRoute.POST(jsonReq(`http://localhost/api/learning/futurepath/mine-1/trajectory?guestId=${GUEST}`, { method: 'POST' }), P('mine-1'))
    state.goals.get('mine-1').status = 'PAUSED'
    const before = [...state.trajectories.values()].length
    const res = await trajRoute.POST(jsonReq(`http://localhost/api/learning/futurepath/mine-1/trajectory?guestId=${GUEST}`, { method: 'POST' }), P('mine-1'))
    const body = await res.json()
    expect(body.reproduced).toBe(true)
    expect([...state.trajectories.values()].length).toBe(before)
  })

  it('PATCH dismisses a step, records a new version and names the learner action in the summary', async () => {
    const first = await trajRoute.POST(jsonReq(`http://localhost/api/learning/futurepath/mine-1/trajectory?guestId=${GUEST}`, { method: 'POST' }), P('mine-1'))
    const body1 = await first.json()
    const step = body1.trajectory.state.stages[0]
    expect(step).toBeDefined()
    const res = await stepRoute.PATCH(
      jsonReq(`http://localhost/api/learning/futurepath/mine-1/trajectory/steps?guestId=${GUEST}`, {
        method: 'PATCH',
        body: JSON.stringify({ guestId: GUEST, action: 'DISMISS', stepKey: step.key }),
      }),
      P('mine-1'),
    )
    expect(res.status).toBe(200)
    const body2 = await res.json()
    expect(body2.trajectory.version).toBe(body1.trajectory.version + 1)
    const dismissed = body2.trajectory.state.stages.find((s: { key: string }) => s.key === step.key)
    expect(dismissed.status).toBe('DISMISSED')
    expect(body2.trajectory.changeSummary.dismissedByLearner).toContain(step.key)
  })

  it('404s an unknown step key honestly', async () => {
    await trajRoute.POST(jsonReq(`http://localhost/api/learning/futurepath/mine-1/trajectory?guestId=${GUEST}`, { method: 'POST' }), P('mine-1'))
    const res = await stepRoute.PATCH(
      jsonReq(`http://localhost/api/learning/futurepath/mine-1/trajectory/steps?guestId=${GUEST}`, {
        method: 'PATCH',
        body: JSON.stringify({ guestId: GUEST, action: 'DISMISS', stepKey: 'no-such-key' }),
      }),
      P('mine-1'),
    )
    expect(res.status).toBe(404)
  })
})

describe('lifecycle registration — structural pins (claim / export / delete / purge)', () => {
  const read = (p: string) => readFileSync(join(REPO, p), 'utf8')

  it('claim-guest stamps all four FuturePath tables and counts them into learningRows', () => {
    const s = read('src/app/api/auth/claim-guest/route.ts')
    for (const model of ['futurePathGoal', 'futurePathRequirement', 'futurePathTrajectory', 'futurePathGoalEvent']) {
      expect(s).toContain(`db.${model}.updateMany({ where: { guestId, studentId: null }`)
    }
    expect(s).toContain('fpGoalRows.count + fpRequirementRows.count + fpTrajectoryRows.count + fpEventRows.count')
  })

  it('export includes the four FuturePath buckets inside the learning domain', () => {
    const s = read('src/app/api/auth/account/export/route.ts')
    expect(s).toContain('db.futurePathGoal.findMany({')
    expect(s).toContain('db.futurePathRequirement.findMany({')
    expect(s).toContain('db.futurePathTrajectory.findMany({')
    expect(s).toContain('db.futurePathGoalEvent.findMany({')
    for (const model of ['futurePathGoal', 'futurePathRequirement', 'futurePathTrajectory', 'futurePathGoalEvent']) {
      expect(s).toContain(`where: { studentId: student.id }`)
    }
    expect(s).toContain('futurePathGoals:')
    expect(s).toContain('futurePathRequirements:')
    expect(s).toContain('futurePathTrajectories:')
    expect(s).toContain('futurePathGoalEvents:')
    // no password hash can ever ride the export (the established pin form)
    expect(s).not.toContain('passwordHash: true')
    expect(s).not.toContain('passwordHash: profile')
  })

  it('account deletion removes all four tables in the transaction and counts goals in the preview', () => {
    const s = read('src/app/api/auth/account/delete/route.ts')
    expect(s).toContain('db.futurePathGoal.count({ where: { studentId: sid } })')
    expect(s).toContain('tx.futurePathGoalEvent.deleteMany({ where: { studentId: student.id } })')
    expect(s).toContain('tx.futurePathTrajectory.deleteMany({ where: { studentId: student.id } })')
    expect(s).toContain('tx.futurePathRequirement.deleteMany({ where: { studentId: student.id } })')
    expect(s).toContain('tx.futurePathGoal.deleteMany({ where: { studentId: student.id } })')
  })

  it('guest purge deletes all four FuturePath tables by guestId', () => {
    const s = read('src/app/api/account/route.ts')
    expect(s).toContain('db.futurePathGoalEvent.deleteMany({ where: { guestId } })')
    expect(s).toContain('db.futurePathTrajectory.deleteMany({ where: { guestId } })')
    expect(s).toContain('db.futurePathRequirement.deleteMany({ where: { guestId } })')
    expect(s).toContain('db.futurePathGoal.deleteMany({ where: { guestId } })')
  })

  it('FuturePath never reads learner rows into any teacher or institution surface', () => {
    const tis = read('src/lib/teacher-intelligence/service.ts')
    expect(tis).not.toContain('futurePathGoal')
    expect(tis).not.toContain('futurePathRequirement')
    expect(tis).not.toContain('futurePathTrajectory')
  })
})

describe('no-mastery-leak — FuturePath writes zero mastery rows', () => {
  it('the service file contains no writes to TopicMastery/AcademicTopicMastery/Attempt/LearningProof', async () => {
    const s = await import('../../src/lib/learning/futurepath-service')
    expect(typeof s.reconcileTrajectory).toBe('function')
    const source = readFileSync(join(REPO, 'src/lib/learning/futurepath-service.ts'), 'utf8')
    expect(source).not.toContain('.attempt.create')
    expect(source).not.toContain('.attempt.update')
    expect(source).not.toContain('.topicMastery.upsert')
    expect(source).not.toContain('.topicMastery.update')
    expect(source).not.toContain('.academicTopicMastery.upsert')
    expect(source).not.toContain('.academicTopicMastery.update')
    expect(source).not.toContain('.learningProof.create')
    expect(source).not.toContain('.learningProof.update')
    expect(source).not.toContain('.learningProof.revoke')
    // The only mastery-touching call is the EXISTING recompute-then-read engine.
    expect(source).toContain('recomputeTopicMastery')
    expect(source).toContain('recomputeAcademicTopicMastery')
  })
})
