import { describe, it, expect, mock, beforeEach } from 'bun:test'
import { completeAuthMock } from '../helpers/auth-mock'
import type { NextRequest } from 'next/server'

// ─── Teacher Intelligence Studio 1 — API route proofs ─────────────────────────
// Over-the-wire contract proofs against the real route handlers with an
// isolated fake db:
//   • authorization — unauthenticated 401; a class that is not the viewer's own
//     teacher-profile property is an honest 404 (never a leak),
//   • CSRF — sameOrigin 403 on every mutating route,
//   • validation — malformed plan actions and consent bodies 400,
//   • privacy — Cache-Control: no-store on every private payload,
//   • per-owner rate limits return 429,
//   • the aggregate-only contract — the class-evidence payload can never carry
//     a per-learner field (structural scan of the served JSON),
//   • consent requires a session (guests get an honest requiresSignIn state).

let sessionStudent: { id: string; role?: string } | null | 'throw' = null
let profileForStudent: Record<string, { id: string; verificationStatus: string; studentId: string }> = {}
let classes: Record<string, { id: string; teacherProfileId: string; title: string; subject: string; status: string; startsAt: Date; audience: string | null }> = {}
let bookings: Array<{ classSessionId: string; studentId: string; status: string }> = []
let consents: Array<{ studentId: string; purpose: string; granted: boolean; grantedAt: Date; withdrawnAt: Date | null; id: string }> = []
let auditEvents: Array<{ entityType: string; entityId: string; actorId: string; action: string }> = []
let planItems: Array<{ id: string; classSessionId: string; teacherStudentId: string; domain: string; topicRefId: string; topicLabel: string; position: number; note: string | null; status: string }> = []
let nextId = 1

function resetState() {
  sessionStudent = { id: 'student-teacher', role: 'STUDENT' }
  profileForStudent = {
    'student-teacher': { id: 'profile-1', verificationStatus: 'APPROVED', studentId: 'student-teacher' },
    'student-stranger': { id: 'profile-2', verificationStatus: 'APPROVED', studentId: 'student-stranger' },
  }
  classes = {
    'class-own': { id: 'class-own', teacherProfileId: 'profile-1', title: 'Own class', subject: 'Mathematics', status: 'COMPLETED', startsAt: new Date(), audience: 'PUBLIC' },
    'class-other': { id: 'class-other', teacherProfileId: 'profile-2', title: 'Other class', subject: 'Physics', status: 'COMPLETED', startsAt: new Date(), audience: 'PUBLIC' },
  }
  bookings = []
  consents = []
  auditEvents = []
  planItems = []
  nextId = 1
}

function fakeDb() {
  return {
    teacherProfile: {
      findUnique: async ({ where }: { where: { studentId: string } }) => profileForStudent[where.studentId] ?? null,
    },
    classSession: {
      findUnique: async ({ where }: { where: { id: string } }) => classes[where.id] ?? null,
    },
    classBooking: {
      findMany: async ({ where }: { where: { classSessionId: string } }) => bookings.filter(b => b.classSessionId === where.classSessionId),
    },
    consentRecord: {
      findFirst: async ({ where, orderBy }: { where: { studentId?: string; studentId?: { in?: string[] }; purpose: string; granted?: boolean; withdrawnAt?: null }; orderBy?: { grantedAt: string } }) => {
        const ids = typeof where.studentId === 'string' ? [where.studentId] : (where.studentId?.in ?? [])
        let rows = consents.filter(c => ids.includes(c.studentId) && c.purpose === where.purpose)
        if (where.granted === true) rows = rows.filter(c => c.granted && c.withdrawnAt === null)
        rows.sort((a, b) => (orderBy?.grantedAt === 'desc' ? b.grantedAt.getTime() - a.grantedAt.getTime() : a.grantedAt.getTime() - b.grantedAt.getTime()))
        return rows[0] ?? null
      },
      findMany: async ({ where }: { where: { studentId?: { in?: string[] }; purpose: string; granted?: boolean; withdrawnAt?: null } }) => {
        const ids = where.studentId?.in ?? []
        let rows = consents.filter(c => ids.includes(c.studentId) && c.purpose === where.purpose)
        if (where.granted === true) rows = rows.filter(c => c.granted && c.withdrawnAt === null)
        return rows.map(r => ({ ... r }))
      },
      create: async ({ data }: { data: { studentId: string; purpose: string; granted: boolean } }) => {
        const row = { id: `cr-${nextId++}`, withdrawnAt: null, grantedAt: new Date(), ...data }
        consents.push(row)
        return { ...row }
      },
      update: async ({ where, data }: { where: { id: string }; data: { withdrawnAt: Date } }) => {
        const row = consents.find(c => c.id === where.id)!
        row.withdrawnAt = data.withdrawnAt
        return { ...row }
      },
    },
    topicMastery: { findMany: async () => [] },
    academicTopicMastery: { findMany: async () => [] },
    attempt: {
      groupBy: async () => [],
      findFirst: async () => null,
    },
    simulationRun: { findMany: async () => [] },
    question: { groupBy: async () => [] },
    classroomEvidenceSnapshot: {
      findUnique: async () => null,
      findMany: async () => [],
      create: async ({ data }: { data: Record<string, unknown> }) => data,
      update: async ({ data }: { data: Record<string, unknown> }) => data,
    },
    classroomReteachItem: {
      findUnique: async ({ where }: { where: { id?: string; classSessionId_domain_topicRefId?: { classSessionId: string; domain: string; topicRefId: string } } }) => {
        if (where.id) return planItems.find(i => i.id === where.id) ?? null
        const k = where.classSessionId_domain_topicRefId
        if (k) return planItems.find(i => i.classSessionId === k.classSessionId && i.domain === k.domain && i.topicRefId === k.topicRefId) ?? null
        return null
      },
      findFirst: async ({ where }: { where: { classSessionId: string; topicRefId: string } }) => planItems.find(i => i.classSessionId === where.classSessionId && i.topicRefId === where.topicRefId) ?? null,
      findMany: async ({ where, orderBy }: { where: { classSessionId: string; status?: { in?: string[] } }; orderBy?: unknown }) => {
        let rows = planItems.filter(i => i.classSessionId === where.classSessionId)
        if (where.status?.in) rows = rows.filter(i => (where.status!.in as string[]).includes(i.status))
        return rows.map(r => ({ ...r, createdAt: new Date(), updatedAt: new Date(), completedAt: null, position: r.position }))
      },
      count: async ({ where }: { where: { classSessionId: string; status?: string } }) => planItems.filter(i => i.classSessionId === where.classSessionId && (!where.status || i.status === where.status)).length,
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: `item-${nextId++}`, note: null, status: 'PLANNED', ...(data as Record<string, unknown>) } as { id: string; classSessionId: string; teacherStudentId: string; domain: string; topicRefId: string; topicLabel: string; position: number; note: string | null; status: string }
        planItems.push(row)
        return { ...row }
      },
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const row = planItems.find(i => i.id === where.id)!
        Object.assign(row, data)
        return { ...row }
      },
    },
    teacherIntelAuditEvent: {
      create: async ({ data }: { data: { entityType: string; entityId: string; actorId: string; action: string } }) => {
        auditEvents.push({ ...data })
        return data
      },
      findMany: async () => auditEvents,
    },
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(fakeDb()),
  }
}

const fake = fakeDb()
mock.module('@/lib/db', () => ({ db: fake }))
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

const { GET: evidenceGET } = await import('@/app/api/teach/class-evidence/route')
const { POST: planPOST } = await import('@/app/api/teach/class-evidence/plan/route')
const { GET: consentGET, POST: consentPOST } = await import('@/app/api/learning/class-evidence-consent/route')

function req(url: string, init?: RequestInit): NextRequest {
  const r = new Request(url, init) as unknown as NextRequest
  // GET handlers read req.nextUrl.searchParams (Next.js NextRequest contract).
  Object.defineProperty(r, 'nextUrl', { value: new URL(url) })
  return r
}

const json = (body: unknown, origin?: string) => ({
  method: 'POST',
  headers: { 'content-type': 'application/json', ...(origin ? { origin: origin ?? 'http://x' } : {}) },
  body: JSON.stringify(body),
})

beforeEach(() => {
  resetState()
})

describe('GET /api/teach/class-evidence — authorization and privacy', () => {
  it('401 for a signed-out teacher', async () => {
    sessionStudent = null
    const res = await evidenceGET(req('http://x/api/teach/class-evidence?classSessionId=class-own'))
    expect(res.status).toBe(401)
  })

  it('serves the aggregate payload for the owning teacher with no-store', async () => {
    const res = await evidenceGET(req('http://x/api/teach/class-evidence?classSessionId=class-own'))
    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    const body = (await res.json()) as Record<string, unknown>
    expect(body.class).toBeDefined()
    expect(body.cohort).toBeDefined()
    expect(body.semantics).toBeDefined()
  })

  it("another teacher's class is an honest 404 — never another's aggregate", async () => {
    sessionStudent = { id: 'student-stranger', role: 'STUDENT' }
    const res = await evidenceGET(req('http://x/api/teach/class-evidence?classSessionId=class-own'))
    expect(res.status).toBe(404)
    const body = (await res.json()) as { error: string }
    expect(body.error).toBe('Class not found.')
  })

  it('400 on a missing classSessionId', async () => {
    const res = await evidenceGET(req('http://x/api/teach/class-evidence'))
    expect(res.status).toBe(400)
  })

  it('the served payload carries no per-learner key anywhere', async () => {
    const res = await evidenceGET(req('http://x/api/teach/class-evidence?classSessionId=class-own'))
    const body = (await res.json()) as Record<string, unknown>
    const banned = ['studentId', 'guestId', 'learnerId', 'studentIds', 'learnersList', 'perLearner', 'students']
    const scan = (node: unknown, path: string): void => {
      if (node === null || typeof node !== 'object') return
      for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
        expect(banned).not.toContain(k)
        scan(v, `${path}.${k}`)
      }
    }
    scan(body, 'payload')
  })
})

describe('POST /api/teach/class-evidence/plan — CSRF, validation, ownership', () => {
  it('blocks cross-origin mutations before authorization', async () => {
    const res = await planPOST(req('http://x/api/teach/class-evidence/plan', json({ action: 'ADD', classSessionId: 'class-own', domain: 'EXAM', topicRefId: 't' }, 'http://evil')))
    expect(res.status).toBe(403)
  })

  it('400 on a malformed action body', async () => {
    const res = await planPOST(req('http://x/api/teach/class-evidence/plan', json({ action: 'NOPE' })))
    expect(res.status).toBe(400)
  })

  it("a plan mutation on another teacher's class is an honest 404", async () => {
    sessionStudent = { id: 'student-stranger', role: 'STUDENT' }
    const res = await planPOST(req('http://x/api/teach/class-evidence/plan', json({ action: 'ADD', classSessionId: 'class-own', domain: 'EXAM', topicRefId: 'topic-x' })))
    expect(res.status).toBe(404)
  })

  it('an unknown plan item is an honest 404', async () => {
    const res = await planPOST(req('http://x/api/teach/class-evidence/plan', json({ action: 'STATUS', itemId: 'item-missing', status: 'COMPLETED' })))
    expect(res.status).toBe(404)
  })

  it('a note mutation that cannot resolve a class is an honest 404', async () => {
    const res = await planPOST(req('http://x/api/teach/class-evidence/plan', json({ action: 'UPDATE', itemId: 'item-missing', note: 'x' })))
    expect(res.status).toBe(404)
  })
})

describe('/api/learning/class-evidence-consent — the learner consent control', () => {
  it('guests receive the honest requiresSignIn state without a write path', async () => {
    sessionStudent = null
    const res = await consentGET(req('http://x/api/learning/class-evidence-consent'))
    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    const body = (await res.json()) as { granted: boolean; requiresSignIn: boolean }
    expect(body.granted).toBe(false)
    expect(body.requiresSignIn).toBe(true)
    const post = await consentPOST(req('http://x/api/learning/class-evidence-consent', json({ grant: true })))
    expect(post.status).toBe(401)
  })

  it('blocks cross-origin consent changes', async () => {
    const res = await consentPOST(req('http://x/api/learning/class-evidence-consent', json({ grant: true }, 'http://evil')))
    expect(res.status).toBe(403)
  })

  it('grants and withdraws with an audit event each time', async () => {
    const grant = await consentPOST(req('http://x/api/learning/class-evidence-consent', json({ grant: true })))
    expect(grant.status).toBe(200)
    const grantBody = (await grant.json()) as { granted: boolean; requiresSignIn: boolean }
    expect(grantBody.granted).toBe(true)
    expect(grantBody.requiresSignIn).toBe(false)
    expect(auditEvents.some(e => e.action === 'CONSENT_GRANTED' && e.actorId === 'student-teacher')).toBe(true)

    const withdraw = await consentPOST(req('http://x/api/learning/class-evidence-consent', json({ grant: false })))
    expect(withdraw.status).toBe(200)
    expect(((await withdraw.json()) as { granted: boolean }).granted).toBe(false)
    expect(auditEvents.some(e => e.action === 'CONSENT_WITHDRAWN')).toBe(true)
  })

  it('400 on a malformed consent body', async () => {
    const res = await consentPOST(req('http://x/api/learning/class-evidence-consent', json({ grant: 'yes' })))
    expect(res.status).toBe(400)
  })
})

describe('route hardening', () => {
  it('fail-closed: a session-resolution failure cannot masquerade as a signed-out guest', async () => {
    sessionStudent = 'throw'
    const res = await evidenceGET(req('http://x/api/teach/class-evidence?classSessionId=class-own'))
    expect(res.status).toBe(401) // requireApprovedTeacher denies without a session — never guest access
  })

  it('per-owner rate limits return 429 on the evidence read', async () => {
    // The limiter is a fixed window per key; hammer it past the bound.
    let saw429 = false
    for (let i = 0; i < 40; i++) {
      const res = await evidenceGET(req('http://x/api/teach/class-evidence?classSessionId=class-own'))
      if (res.status === 429) {
        saw429 = true
        break
      }
    }
    expect(saw429).toBe(true)
  })
})
