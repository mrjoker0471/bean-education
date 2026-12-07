import { describe, it, expect, mock, beforeEach } from 'bun:test'
import { completeAuthMock } from '../helpers/auth-mock'
import type { NextRequest } from 'next/server'

// ─── Simulation Universe — API route proofs (SIMULATION-UNIVERSE-1) ────────────
// Over-the-wire contract proofs against the real route handlers with an
// isolated in-memory db:
//   • validation — missing/short guestId 400, unknown scenario/run 404,
//   • the ownership contract — guest-bearer OK for unclaimed identities,
//     foreign claimant 403, fail-closed 503 when session resolution throws,
//   • CSRF — sameOrigin 403 on every mutating route,
//   • privacy — Cache-Control: no-store on every private payload,
//   • rubric secrecy over the wire — discovery/detail payloads never contain
//     decision prompts, options, tiers, feedback or consequences,
//   • sequence enforcement — out-of-sequence PATCH 409 carries the expected
//     decision id from the server,
//   • per-owner rate limits return 429 (run-start + decisions).

interface RunRow {
  id: string
  guestId: string
  studentId?: string | null
  scenarioId: string
  scenarioVersion: number
  decisionCount: number
  status: string
  decisionsJson: string
  resultJson: string | null
  startedAt: Date
  updatedAt: Date
  lastAccessedAt: Date
  completedAt: Date | null
  activeKey: string | null
}

const OWNER = 'g-su1-route-owner'
const CLAIMED = 'g-su1-route-claimed'

let sessionStudent: { id: string; role?: string } | null | 'throw' = null
let attemptsByGuest: Record<string, string | null> = {} // guestId → claimant studentId
let runRows: RunRow[] = []
let nextRunId = 1
const TOPIC_LABEL = 'Physics: Everyday Concepts'

function resetState() {
  sessionStudent = null
  attemptsByGuest = {}
  runRows = []
  nextRunId = 1
}

function fakeRunDb() {
  return {
    findUnique: async ({ where }: { where: { id?: string; activeKey?: string } }) => {
      if (where.id) return runRows.find(r => r.id === where.id) ?? null
      if (where.activeKey) return runRows.find(r => r.activeKey === where.activeKey) ?? null
      return null
    },
    findFirst: async ({ where }: { where: { guestId?: string; scenarioId?: string; status?: string } }) => {
      let rows = [...runRows]
      if (where.guestId) rows = rows.filter(r => r.guestId === where.guestId)
      if (where.scenarioId) rows = rows.filter(r => r.scenarioId === where.scenarioId)
      if (where.status) rows = rows.filter(r => r.status === where.status)
      rows.sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime())
      return rows[0] ?? null
    },
    findMany: async ({ where, take }: { where: { guestId?: string }; take?: number }) => {
      const rows = runRows.filter(r => !where.guestId || r.guestId === where.guestId).sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
      return (typeof take === 'number' ? rows.slice(0, take) : rows).map(r => ({ ...r }))
    },
    create: async ({ data }: { data: Record<string, unknown> }) => {
      if (data.activeKey && runRows.some(r => r.activeKey === data.activeKey)) {
        throw new Error('UNIQUE constraint failed: SimulationRun.activeKey')
      }
      const row: RunRow = {
        id: `run-${nextRunId++}`,
        guestId: data.guestId as string,
        studentId: (data.studentId as string | null) ?? null,
        scenarioId: data.scenarioId as string,
        scenarioVersion: data.scenarioVersion as number,
        decisionCount: data.decisionCount as number,
        status: (data.status as string) ?? 'IN_PROGRESS',
        decisionsJson: (data.decisionsJson as string) ?? '{}',
        resultJson: (data.resultJson as string | null) ?? null,
        startedAt: new Date(),
        updatedAt: new Date(),
        lastAccessedAt: new Date(),
        completedAt: null,
        activeKey: (data.activeKey as string | null) ?? null,
      }
      runRows.push(row)
      return { ...row }
    },
    update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
      const row = runRows.find(r => r.id === where.id)
      if (!row) throw new Error('not found')
      Object.assign(row, data)
      row.updatedAt = new Date()
      return { ...row }
    },
    count: async ({ where }: { where: { guestId?: string } }) => runRows.filter(r => !where.guestId || r.guestId === where.guestId).length,
  }
}

const fakeDb = {
  simulationRun: fakeRunDb(),
  // Alignment resolution chain — only the seeded TNPSC physics topic resolves.
  topic: {
    findFirst: async ({ where }: { where: { slug?: string; unit?: { slug?: string; subject?: { slug?: string; stage?: { slug?: string; exam?: { slug?: string } } } } } }) => {
      if (where.slug === 'physics-everyday' && where.unit?.slug === 'science' && where.unit.subject?.slug === 'gs' && where.unit.subject.stage?.slug === 'prelims' && where.unit.subject.stage.exam?.slug === 'tnpsc-group-1') {
        return { id: 'topic-real', name: TOPIC_LABEL }
      }
      return null
    },
  },
  academicTopic: { findUnique: async () => null },
  // Ownership claim resolution (assertLearningOwner → claimedStudentIdFor).
  attempt: {
    findFirst: async ({ where }: { where: { guestId?: string } }) => {
      if (!where.guestId) return null
      const claimant = attemptsByGuest[where.guestId]
      return claimant ? { studentId: claimant } : null
    },
  },
}

mock.module('@/lib/db', () => ({ db: fakeDb }))
mock.module('@/lib/auth', () =>
  completeAuthMock({
    getSessionStudent: async () => {
      if (sessionStudent === 'throw') throw new Error('session store unavailable')
      return sessionStudent
    },
    requireStudent: async () => (sessionStudent && sessionStudent !== 'throw' ? { ...sessionStudent, email: 'route@fixture', passwordHash: null } : null),
    sameOrigin: (r: { headers: { get(name: string): string | null }; url: string }) => {
      const origin = r.headers.get('origin')
      if (!origin) return true
      try {
        return new URL(origin).host === new URL(r.url).host
      } catch {
        return false
      }
    },
  }),
)

const { GET: listGET } = await import('@/app/api/simulations/route')
const { GET: detailGET } = await import('@/app/api/simulations/[scenarioId]/route')
const { POST: beginPOST } = await import('@/app/api/simulations/[scenarioId]/runs/route')
const { GET: historyGET } = await import('@/app/api/simulations/runs/route')
const { GET: stateGET, PATCH: decisionPATCH } = await import('@/app/api/simulations/runs/[runId]/route')
const { POST: submitPOST } = await import('@/app/api/simulations/runs/[runId]/submit/route')
const { GET: resultGET } = await import('@/app/api/simulations/runs/[runId]/result/route')
const { POST: abandonPOST } = await import('@/app/api/simulations/runs/[runId]/abandon/route')

function req(url: string, init?: RequestInit): NextRequest {
  return new Request(url, init) as unknown as NextRequest
}

const json = (body: unknown, origin?: string) => ({
  method: 'POST',
  headers: { 'content-type': 'application/json', ...(origin ? { origin } : {}) },
  body: JSON.stringify(body),
})

const SCENARIO = 'su1-streetlight-fault'

async function beginOwned(guestId: string, scenarioId = SCENARIO) {
  const res = await beginPOST(req(`http://x/api/simulations/${scenarioId}/runs`, json({ guestId })), {
    params: Promise.resolve({ scenarioId }),
  })
  expect(res.status).toBe(200)
  return (await res.json()) as { runId: string }
}

beforeEach(() => {
  resetState()
})

describe('simulation routes — discovery and detail', () => {
  it('the discovery list is content-only: no decision prompts, options, tiers or feedback', async () => {
    const res = await listGET(req('http://x/api/simulations'))
    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    const body = (await res.json()) as { scenarios: { id: string; decisionCount: number; alignments: { resolved: boolean }[] }[] }
    expect(body.scenarios.length).toBe(3)
    for (const s of body.scenarios) {
      expect(s.decisionCount).toBeGreaterThanOrEqual(3)
    }
    const text = JSON.stringify(body)
    // The physics alignment resolves against the fake catalogue; others are honest absences.
    expect(text).toContain(TOPIC_LABEL)
    expect(text).not.toContain('consequence')
    expect(text).not.toContain('MODEL')
    expect(text).not.toContain('rubric feedback')
    for (const s of body.scenarios) {
      // su1-streetlight-fault resolves; the other two are unresolvable in this fake db.
      if (s.id === SCENARIO) expect(s.alignments[0].resolved).toBe(true)
      else expect(s.alignments[0].resolved).toBe(false)
    }
  })

  it('detail exposes the transparent rubric but never decision content', async () => {
    const res = await detailGET(req(`http://x/api/simulations/${SCENARIO}`), { params: Promise.resolve({ scenarioId: SCENARIO }) })
    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    const text = await res.text()
    expect(text).toContain('criteria')
    expect(text).toContain('objectives')
    expect(text).not.toContain('Dusk on Paper Mill Road') // decision prompt
    expect(text).not.toContain('Model observation') // option feedback
  })

  it('an unknown scenario is a 404', async () => {
    const res = await detailGET(req('http://x/api/simulations/su1-nope'), { params: Promise.resolve({ scenarioId: 'su1-nope' }) })
    expect(res.status).toBe(404)
  })
})

describe('simulation routes — ownership contract', () => {
  it('unclaimed guests keep the documented guest-bearer contract on owner-scoped routes', async () => {
    const res = await historyGET(req(`http://x/api/simulations/runs?guestId=${OWNER}`))
    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    const body = (await res.json()) as { runs: unknown[]; truncated: boolean }
    expect(body.runs).toEqual([])
    expect(body.truncated).toBe(false)
  })

  it('a guestId claimed by a different signed-in account is a 403', async () => {
    attemptsByGuest[CLAIMED] = 'student-someone-else'
    sessionStudent = { id: 'student-attacker' }
    const res = await historyGET(req(`http://x/api/simulations/runs?guestId=${CLAIMED}`))
    expect(res.status).toBe(403)
  })

  it('a signed-in account claiming the identity can read its own rows', async () => {
    attemptsByGuest[CLAIMED] = 'student-owner'
    sessionStudent = { id: 'student-owner' }
    const res = await historyGET(req(`http://x/api/simulations/runs?guestId=${CLAIMED}`))
    expect(res.status).toBe(200)
  })

  it('fail-closed: a session-resolution failure is 503, never a guest fallback', async () => {
    sessionStudent = 'throw'
    const res = await historyGET(req(`http://x/api/simulations/runs?guestId=${OWNER}`))
    expect(res.status).toBe(503)
    const text = await res.text()
    expect(text).not.toContain('session store') // no internal details leak
  })

  it('invalid guestIds are 400 before any ownership work', async () => {
    const res = await historyGET(req('http://x/api/simulations/runs?guestId=short'))
    expect(res.status).toBe(400)
  })
})

describe('simulation routes — CSRF and mutation gates', () => {
  it('begin run rejects cross-origin mutations', async () => {
    const res = await beginPOST(
      req(`http://x/api/simulations/${SCENARIO}/runs`, json({ guestId: OWNER }, 'http://evil.example')),
      { params: Promise.resolve({ scenarioId: SCENARIO }) },
    )
    expect(res.status).toBe(403)
  })

  it('decision record rejects cross-origin mutations', async () => {
    const res = await decisionPATCH(
      req('http://x/api/simulations/runs/run-1', { ...json({ guestId: OWNER, decisionId: 'd', optionId: 'o' }, 'http://evil.example'), method: 'PATCH' }),
      { params: Promise.resolve({ runId: 'run-1' }) },
    )
    expect(res.status).toBe(403)
  })

  it('submit and abandon reject cross-origin mutations', async () => {
    const sub = await submitPOST(req('http://x/api/simulations/runs/run-1/submit', json({ guestId: OWNER }, 'http://evil.example')), { params: Promise.resolve({ runId: 'run-1' }) })
    const ab = await abandonPOST(req('http://x/api/simulations/runs/run-1/abandon', json({ guestId: OWNER }, 'http://evil.example')), { params: Promise.resolve({ runId: 'run-1' }) })
    expect(sub.status).toBe(403)
    expect(ab.status).toBe(403)
  })
})

describe('simulation routes — lifecycle over the wire', () => {
  it('begin creates a run and the runner state carries sanitized decisions only', async () => {
    const body = await beginOwned(OWNER)
    expect(body.runId).toBeTruthy()
    const res = await stateGET(req(`http://x/api/simulations/runs/${body.runId}?guestId=${OWNER}`), { params: Promise.resolve({ runId: body.runId }) })
    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    const text = await res.text()
    expect(text).toContain('"nextDecision"')
    expect(text).toContain('Dusk on Paper Mill Road') // prompt IS in the runner payload
    expect(text).not.toContain('Model observation') // feedback never is
    expect(text).not.toContain('"tier"')
  })

  it('a foreign run id is an honest 404 (never a leak)', async () => {
    await beginOwned(OWNER)
    const res = await stateGET(req('http://x/api/simulations/runs/run-does-not-exist?guestId=' + OWNER), { params: Promise.resolve({ runId: 'run-does-not-exist' }) })
    expect(res.status).toBe(404)
  })

  it('out-of-sequence PATCH 409 carries the server-expected decision id', async () => {
    const { runId } = await beginOwned(OWNER)
    const res = await decisionPATCH(
      req(`http://x/api/simulations/runs/${runId}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ guestId: OWNER, decisionId: 'file-report', optionId: 'structured-report' }),
      }),
      { params: Promise.resolve({ runId }) },
    )
    expect(res.status).toBe(409)
    const body = (await res.json()) as { expectedDecisionId?: string }
    expect(body.expectedDecisionId).toBe('arrive-observe')
  })

  it('submitting completes the run and the result route unlocks the full review', async () => {
    const { runId } = await beginOwned(OWNER)
    const decisions = [
      { decisionId: 'arrive-observe', optionId: 'systematic-log' },
      { decisionId: 'loose-cable', optionId: 'cordon-report' },
      { decisionId: 'ledger-hypothesis', optionId: 'circuit-hypothesis' },
      { decisionId: 'resident-claim', optionId: 'separate-concern' },
      { decisionId: 'file-report', optionId: 'structured-report' },
    ]
    for (const d of decisions) {
      const res = await decisionPATCH(
        req(`http://x/api/simulations/runs/${runId}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ guestId: OWNER, ...d }) }),
        { params: Promise.resolve({ runId }) },
      )
      expect(res.status).toBe(200)
      const body = (await res.json()) as { tier: string }
      expect(body.tier).toBe('MODEL')
    }
    const sub = await submitPOST(req(`http://x/api/simulations/runs/${runId}/submit`, json({ guestId: OWNER })), { params: Promise.resolve({ runId }) })
    expect(sub.status).toBe(200)
    const subBody = (await sub.json()) as { duplicate: boolean; outcome: { tierCounts: Record<string, number> } }
    expect(subBody.duplicate).toBe(false)
    expect(subBody.outcome.tierCounts.MODEL).toBe(5)

    const dup = await submitPOST(req(`http://x/api/simulations/runs/${runId}/submit`, json({ guestId: OWNER })), { params: Promise.resolve({ runId }) })
    expect(dup.status).toBe(200)
    expect(((await dup.json()) as { duplicate: boolean }).duplicate).toBe(true)

    const result = await resultGET(req(`http://x/api/simulations/runs/${runId}/result?guestId=${OWNER}`), { params: Promise.resolve({ runId }) })
    expect(result.status).toBe(200)
    expect(result.headers.get('Cache-Control')).toBe('no-store')
    const outcomeText = await result.text()
    expect(outcomeText).toContain('does not prove mastery')
    expect(outcomeText).toContain('Consistently sound decisions')
  })

  it('the result route is completion-gated (409 while in progress)', async () => {
    const { runId } = await beginOwned(OWNER)
    const res = await resultGET(req(`http://x/api/simulations/runs/${runId}/result?guestId=${OWNER}`), { params: Promise.resolve({ runId }) })
    expect(res.status).toBe(409)
  })

  it('abandon ends an in-progress run', async () => {
    const { runId } = await beginOwned(OWNER)
    const res = await abandonPOST(req(`http://x/api/simulations/runs/${runId}/abandon`, json({ guestId: OWNER })), { params: Promise.resolve({ runId }) })
    expect(res.status).toBe(200)
    const state = await stateGET(req(`http://x/api/simulations/runs/${runId}?guestId=${OWNER}`), { params: Promise.resolve({ runId }) })
    const body = (await state.json()) as { state: { status: string } }
    expect(body.state.status).toBe('ABANDONED')
  })

  it('begin for an unknown scenario is 404', async () => {
    const res = await beginPOST(req('http://x/api/simulations/su1-nope/runs', json({ guestId: OWNER })), { params: Promise.resolve({ scenarioId: 'su1-nope' }) })
    expect(res.status).toBe(404)
  })
})

describe('simulation routes — per-owner rate limits', () => {
  it('decision recording returns 429 after the per-owner burst limit', async () => {
    const RL = 'g-su1-rl-owner'
    const { runId } = await beginOwned(RL)
    let lastStatus = 0
    for (let i = 0; i < 62; i++) {
      const res = await decisionPATCH(
        req(`http://x/api/simulations/runs/${runId}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ guestId: RL, decisionId: 'file-report', optionId: 'structured-report' }) }),
        { params: Promise.resolve({ runId }) },
      )
      lastStatus = res.status
      if (res.status === 429) break
    }
    expect(lastStatus).toBe(429)
  })

  it('run starts return 429 after the per-owner hourly limit', async () => {
    const RL = 'g-su1-rl-starts'
    let lastStatus = 0
    for (let i = 0; i < 12; i++) {
      const res = await beginPOST(req(`http://x/api/simulations/${SCENARIO}/runs`, json({ guestId: RL })), { params: Promise.resolve({ scenarioId: SCENARIO }) })
      lastStatus = res.status
      if (res.status === 429) break
    }
    expect(lastStatus).toBe(429)
  })
})
