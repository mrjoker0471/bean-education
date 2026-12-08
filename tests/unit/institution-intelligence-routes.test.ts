import { describe, it, expect, mock, beforeEach } from 'bun:test'
import { completeAuthMock } from '../helpers/auth-mock'
import type { NextRequest } from 'next/server'

// ─── Institution Intelligence 1 — API route proofs ────────────────────────────
// Over-the-wire contract proofs against the real route handlers with an
// isolated fake db:
//   • authorization — unauthenticated 401; LEARNER-role members 403; a
//     non-operational (unreviewed) organization 403; another institution's
//     organization 403 and its cohort an honest 404 (never a leak),
//   • validation — malformed identifiers 400, malformed consent bodies 400,
//   • CSRF — sameOrigin 403 on the consent mutation,
//   • privacy — Cache-Control: no-store on every private payload,
//   • per-owner rate limits return 429,
//   • the aggregate-only contract — served payloads can never carry a
//     per-learner field (structural scan of the served JSON),
//   • consent requires a session (guests get an honest requiresSignIn state
//     with NO write path).

let sessionStudent: { id: string; role?: string } | null | 'throw' = null
let orgs: Record<string, { id: string; name: string; slug: string; orgType: string; verificationStatus: string; isActive: boolean }> = {}
let memberships: Array<{ id: string; organizationId: string; studentId: string; role: string; status: string }> = []
let groups: Record<string, { id: string; organizationId: string; name: string; status: string }> = {}
let groupEnrollments: Array<{ groupId: string; membershipId: string; enrollmentState: string }> = []
let consents: Array<{ id: string; studentId: string; purpose: string; granted: boolean; grantedAt: Date; withdrawnAt: Date | null }> = []
let auditEvents: Array<{ entityType: string; entityId: string; actorId: string; action: string; detail?: string | null }> = []
let nextId = 1

function resetState() {
  sessionStudent = { id: 'student-owner-a', role: 'STUDENT' }
  orgs = {
    'org-a': { id: 'org-a', name: 'Institute A', slug: 'institute-a', orgType: 'SCHOOL', verificationStatus: 'APPROVED', isActive: true },
    'org-b': { id: 'org-b', name: 'Institute B', slug: 'institute-b', orgType: 'COLLEGE', verificationStatus: 'APPROVED', isActive: true },
    'org-draft': { id: 'org-draft', name: 'Draft Institute', slug: 'draft-institute', orgType: 'SCHOOL', verificationStatus: 'DRAFT', isActive: true },
  }
  memberships = [
    { id: 'm-owner-a', organizationId: 'org-a', studentId: 'student-owner-a', role: 'OWNER', status: 'ACTIVE' },
    { id: 'm-instr-a', organizationId: 'org-a', studentId: 'student-instr-a', role: 'INSTRUCTOR', status: 'ACTIVE' },
    { id: 'm-learner-a', organizationId: 'org-a', studentId: 'student-learner-a', role: 'LEARNER', status: 'ACTIVE' },
    { id: 'm-owner-b', organizationId: 'org-b', studentId: 'student-owner-b', role: 'OWNER', status: 'ACTIVE' },
    { id: 'm-owner-draft', organizationId: 'org-draft', studentId: 'student-owner-draft', role: 'OWNER', status: 'ACTIVE' },
  ]
  groups = {
    'group-a1': { id: 'group-a1', organizationId: 'org-a', name: 'Cohort A1', status: 'ACTIVE' },
    'group-b1': { id: 'group-b1', organizationId: 'org-b', name: 'Cohort B1', status: 'ACTIVE' },
  }
  groupEnrollments = []
  consents = []
  auditEvents = []
  nextId = 1
}

function fakeDb() {
  return {
    organization: {
      findUnique: async ({ where }: { where: { id: string } }) => orgs[where.id] ?? null,
    },
    organizationMembership: {
      findUnique: async ({ where, include }: { where: { organizationId_studentId: { organizationId: string; studentId: string } }; include?: unknown }) => {
        const m = memberships.find(x => x.organizationId === where.organizationId_studentId.organizationId && x.studentId === where.organizationId_studentId.studentId)
        if (!m) return null
        return include ? { ...m, organization: orgs[m.organizationId] } : { ...m }
      },
      findMany: async ({ where, select }: { where: { organizationId?: string; studentId?: string | { in?: string[] }; status?: string }; select?: unknown }) => {
        let rows = memberships
        if (where.organizationId) rows = rows.filter(r => r.organizationId === where.organizationId)
        if (where.status) rows = rows.filter(r => r.status === where.status)
        if (where.studentId) {
          const ids = typeof where.studentId === 'string' ? [where.studentId] : (where.studentId.in ?? [])
          rows = rows.filter(r => ids.includes(r.studentId))
        }
        return rows.map(r => (select ? Object.fromEntries(Object.keys(select as Record<string, unknown>).map(k => [k, (r as unknown as Record<string, unknown>)[k]])) : { ...r }))
      },
    },
    organizationGroup: {
      findUnique: async ({ where }: { where: { id: string } }) => (groups[where.id] ? { ...groups[where.id], academicYear: null, programmeLabel: null, batchLabel: null, sectionLabel: null, trackLabel: null } : null),
      findMany: async ({ where }: { where: { organizationId: string } }) =>
        Object.values(groups)
          .filter(g => g.organizationId === where.organizationId)
          .map(g => ({ ...g, academicYear: null, programmeLabel: null, batchLabel: null, sectionLabel: null, trackLabel: null })),
      count: async ({ where }: { where: { organizationId: string; status: string } }) =>
        Object.values(groups).filter(g => g.organizationId === where.organizationId && g.status === where.status).length,
    },
    organizationGroupMembership: {
      findMany: async ({ where }: { where: { groupId?: string | { in?: string[] }; enrollmentState?: string } }) => {
        const ids = typeof where.groupId === 'string' ? [where.groupId] : (where.groupId?.in ?? [])
        return groupEnrollments.filter(e => (ids.length === 0 || ids.includes(e.groupId)) && (!where.enrollmentState || e.enrollmentState === where.enrollmentState))
      },
    },
    consentRecord: {
      findFirst: async ({ where, orderBy }: { where: { studentId?: string | { in?: string[] }; purpose: string; granted?: boolean; withdrawnAt?: null }; orderBy?: { grantedAt: string } }) => {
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
        return rows.map(r => ({ ...r }))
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
    attempt: { groupBy: async () => [] },
    question: { groupBy: async () => [] },
    academicCourse: { findMany: async () => [] },
    organizationIntelligenceSnapshot: {
      findUnique: async () => null,
      findMany: async () => [],
      create: async ({ data }: { data: Record<string, unknown> }) => data,
      update: async ({ data }: { data: Record<string, unknown> }) => data,
    },
    organizationAuditEvent: {
      create: async ({ data }: { data: { entityType: string; entityId: string; actorId: string; action: string; detail?: string } }) => {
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

const { GET: orgGET } = await import('@/app/api/organizations/[id]/intelligence/route')
const { GET: groupGET } = await import('@/app/api/organizations/[id]/intelligence/groups/[groupId]/route')
const { GET: consentGET, POST: consentPOST } = await import('@/app/api/learning/institution-evidence-consent/route')
import { resetRateLimits } from '@/lib/rate-limit'

function req(url: string, init?: RequestInit): NextRequest {
  const r = new Request(url, init) as unknown as NextRequest
  Object.defineProperty(r, 'nextUrl', { value: new URL(url) })
  return r
}

const json = (body: unknown, origin?: string) => ({
  method: 'POST',
  headers: { 'content-type': 'application/json', ...(origin ? { origin: origin ?? 'http://x' } : {}) },
  body: JSON.stringify(body),
})

const orgParams = (id: string) => ({ params: Promise.resolve({ id }) })
const groupParams = (id: string, groupId: string) => ({ params: Promise.resolve({ id, groupId }) })

beforeEach(() => {
  resetState()
  resetRateLimits()
})

describe('GET /api/organizations/:id/intelligence — authorization and privacy', () => {
  it('401 for a signed-out caller', async () => {
    sessionStudent = null
    const res = await orgGET(req('http://x/api/organizations/org-a/intelligence'), orgParams('org-a'))
    expect(res.status).toBe(401)
  })

  it('serves the staff payload with no-store', async () => {
    const res = await orgGET(req('http://x/api/organizations/org-a/intelligence'), orgParams('org-a'))
    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    const body = (await res.json()) as Record<string, unknown>
    expect(body.organization).toBeDefined()
    expect(body.members).toBeDefined()
    expect(body.cohorts).toBeDefined()
    expect(body.exclusions).toBeDefined()
    expect(body.semantics).toBeDefined()
    expect(body.schemaVersion).toBe(1)
  })

  it('a LEARNER-role member is refused with 403 — staff views only', async () => {
    sessionStudent = { id: 'student-learner-a', role: 'STUDENT' }
    const res = await orgGET(req('http://x/api/organizations/org-a/intelligence'), orgParams('org-a'))
    expect(res.status).toBe(403)
    const body = (await res.json()) as { error: string }
    expect(body.error).toContain('role does not permit')
  })

  it('a non-operational (unreviewed) organization is refused with 403', async () => {
    sessionStudent = { id: 'student-owner-draft', role: 'STUDENT' }
    const res = await orgGET(req('http://x/api/organizations/org-draft/intelligence'), orgParams('org-draft'))
    expect(res.status).toBe(403)
    const body = (await res.json()) as { error: string }
    expect(body.error).toContain('APPROVED')
  })

  it('another institution is a 403 — never another\u2019s aggregate', async () => {
    const res = await orgGET(req('http://x/api/organizations/org-b/intelligence'), orgParams('org-b'))
    expect(res.status).toBe(403)
  })

  it('400 on an oversized organization id', async () => {
    const res = await orgGET(req(`http://x/api/organizations/${'x'.repeat(65)}/intelligence`), orgParams('x'.repeat(65)))
    expect(res.status).toBe(400)
  })

  it('429 on hammering the read endpoint', async () => {
    let last = 200
    for (let i = 0; i < 32; i++) {
      const res = await orgGET(req('http://x/api/organizations/org-a/intelligence'), orgParams('org-a'))
      last = res.status
    }
    expect(last).toBe(429)
  })

  it('the served payload carries no per-learner key anywhere', async () => {
    const res = await orgGET(req('http://x/api/organizations/org-a/intelligence'), orgParams('org-a'))
    const body = (await res.json()) as Record<string, unknown>
    const banned = ['studentId', 'guestId', 'learnerId', 'studentIds', 'memberIds', 'perLearner', 'contributingStudentIds']
    const scan = (node: unknown): void => {
      if (node === null || typeof node !== 'object') return
      for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
        expect(banned).not.toContain(k)
        scan(v)
      }
    }
    scan(body)
  })
})

describe('GET /api/organizations/:id/intelligence/groups/:groupId — cohort scope', () => {
  it('serves the cohort payload for a staff viewer with no-store', async () => {
    const res = await groupGET(req('http://x/api/organizations/org-a/intelligence/groups/group-a1'), groupParams('org-a', 'group-a1'))
    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    const body = (await res.json()) as Record<string, unknown>
    expect((body.group as Record<string, unknown>).id).toBe('group-a1')
    expect(body.cohort).toBeDefined()
    expect((body.cohort as Record<string, unknown>).cohortMinimum).toBe(3)
  })

  it('another institution\u2019s cohort is an honest 404 — never a leak', async () => {
    const res = await groupGET(req('http://x/api/organizations/org-a/intelligence/groups/group-b1'), groupParams('org-a', 'group-b1'))
    expect(res.status).toBe(404)
    const body = (await res.json()) as { error: string }
    expect(body.error).toBe('Cohort not found.')
  })

  it('a non-member institution\u2019s staff viewer is refused before any cohort lookup', async () => {
    sessionStudent = { id: 'student-owner-b', role: 'STUDENT' }
    const res = await groupGET(req('http://x/api/organizations/org-a/intelligence/groups/group-a1'), groupParams('org-a', 'group-a1'))
    expect(res.status).toBe(403)
  })
})

describe('/api/learning/institution-evidence-consent — the learner consent control', () => {
  it('guests receive the honest requiresSignIn state without a write path', async () => {
    sessionStudent = null
    const res = await consentGET(req('http://x/api/learning/institution-evidence-consent'))
    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    const body = (await res.json()) as { granted: boolean; requiresSignIn: boolean }
    expect(body.granted).toBe(false)
    expect(body.requiresSignIn).toBe(true)
    const post = await consentPOST(req('http://x/api/learning/institution-evidence-consent', json({ grant: true })))
    expect(post.status).toBe(401)
  })

  it('blocks cross-origin consent changes before authorization', async () => {
    const res = await consentPOST(req('http://x/api/learning/institution-evidence-consent', json({ grant: true }, 'http://evil')))
    expect(res.status).toBe(403)
  })

  it('400 on a malformed consent body', async () => {
    const res = await consentPOST(req('http://x/api/learning/institution-evidence-consent', json({ grant: 'yes' })))
    expect(res.status).toBe(400)
  })

  it('grants and withdraws with an audited trail each time', async () => {
    const grant = await consentPOST(req('http://x/api/learning/institution-evidence-consent', json({ grant: true })))
    expect(grant.status).toBe(200)
    const grantBody = (await grant.json()) as { granted: boolean }
    expect(grantBody.granted).toBe(true)
    expect(auditEvents.some(e => e.action === 'INTELLIGENCE_CONSENT_GRANTED' && e.actorId === 'student-owner-a')).toBe(true)
    const withdraw = await consentPOST(req('http://x/api/learning/institution-evidence-consent', json({ grant: false })))
    expect(withdraw.status).toBe(200)
    const withdrawBody = (await withdraw.json()) as { granted: boolean }
    expect(withdrawBody.granted).toBe(false)
    expect(auditEvents.some(e => e.action === 'INTELLIGENCE_CONSENT_WITHDRAWN' && e.actorId === 'student-owner-a')).toBe(true)
  })

  it('429 on hammering the consent endpoint', async () => {
    let last = 200
    for (let i = 0; i < 12; i++) {
      const res = await consentPOST(req('http://x/api/learning/institution-evidence-consent', json({ grant: i % 2 === 0 })))
      last = res.status
    }
    expect(last).toBe(429)
  })
})
