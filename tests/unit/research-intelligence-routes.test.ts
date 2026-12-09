import { describe, it, expect, mock, beforeEach } from 'bun:test'
import { completeAuthMock } from '../helpers/auth-mock'
import type { NextRequest } from 'next/server'

// ─── Education Research Intelligence 1 — API route proofs ─────────────────────
// Over-the-wire contract proofs against the real route handlers with an
// isolated fake db:
//   • learner consent — unauthenticated GET returns the honest requiresSignIn
//     state with NO write path; unauthenticated POST 401; cross-origin POST
//     403; malformed body 400; grant/withdraw persist and audit; per-identity
//     rate limits 429,
//   • research questions — unauthenticated 401, non-admin 403, admin 200 with
//     the closed catalogue and no-store,
//   • research insights — unauthenticated 401, non-admin 403, unknown or
//     missing questionId 400, EXTRA query parameters 400 (no arbitrary-query
//     surface), admin 200 with a schema-gated aggregate payload, no-store,
//     and an append-only access-audit row,
//   • privacy — the served JSON never contains a per-learner field.

let sessionStudent: { id: string; role?: string } | null = null
let sameOriginOk = true
let consents: Array<{ id: string; studentId: string; purpose: string; granted: boolean; grantedAt: Date; withdrawnAt: Date | null }> = []
let auditEvents: Array<{ entityType: string; entityId: string; actorId: string; action: string; detail?: string | null }> = []
let consentId = 1

function resetState() {
  sessionStudent = null
  sameOriginOk = true
  consents = []
  auditEvents = []
  consentId = 1
}

function fakeDb() {
  const db = {
    $transaction: async <T>(fn: (tx: typeof db) => Promise<T>): Promise<T> => fn(db),
    consentRecord: {
      findFirst: async ({ where }: { where: { studentId: string; purpose: string; granted?: boolean; withdrawnAt?: null }; orderBy?: unknown }) => {
        const rows = consents
          .filter(r => r.studentId === where.studentId && r.purpose === where.purpose)
          .filter(r => (where.granted !== undefined ? r.granted === where.granted : true))
          .filter(r => (where.withdrawnAt === null ? r.withdrawnAt === null : true))
          .sort((a, b) => b.grantedAt.getTime() - a.grantedAt.getTime())
        return rows[0] ?? null
      },
      findMany: async ({ where }: { where: { purpose: string; granted: boolean; withdrawnAt: null }; select?: unknown }) =>
        consents
          .filter(r => r.purpose === where.purpose && r.granted === where.granted && r.withdrawnAt === null)
          .map(r => ({ studentId: r.studentId })),
      create: async ({ data }: { data: { studentId: string; purpose: string; granted: boolean } }) => {
        const row = { id: `c${consentId++}`, studentId: data.studentId, purpose: data.purpose, granted: data.granted, grantedAt: new Date(), withdrawnAt: null }
        consents.push(row)
        return row
      },
      update: async ({ where, data }: { where: { id: string }; data: { withdrawnAt: Date } }) => {
        const row = consents.find(r => r.id === where.id)!
        row.withdrawnAt = data.withdrawnAt
        return row
      },
    },
    researchAuditEvent: {
      create: async ({ data }: { data: { entityType: string; entityId: string; actorId: string; actorRole: string; action: string; detail?: string } }) => {
        const row = { ...data }
        auditEvents.push(row)
        return row
      },
      findMany: async () => auditEvents,
      count: async () => auditEvents.length,
    },
  }
  return db
}

mock.module('@/lib/db', () => ({ db: fakeDb() }))
mock.module(
  '@/lib/auth',
  () =>
    completeAuthMock({
      getSessionStudent: async () => (sessionStudent ? { id: sessionStudent.id, email: `${sessionStudent.id}@fixture`, displayName: sessionStudent.id, role: sessionStudent.role ?? 'STUDENT', learningLevel: 'BEGINNER', onboardedAt: null, signupIntent: 'LEARN' } : null),
      requireStudent: async () => (sessionStudent ? { id: sessionStudent.id, email: `${sessionStudent.id}@fixture`, displayName: sessionStudent.id, role: sessionStudent.role ?? 'STUDENT', learningLevel: 'BEGINNER', onboardedAt: null, signupIntent: 'LEARN', passwordHash: null } : null),
      sameOrigin: () => sameOriginOk,
    }),
)
mock.module('@/lib/teach', () => ({
  requireAdmin: async () => {
    if (!sessionStudent) return { ok: false, status: 401, error: 'Sign in required' }
    if (sessionStudent.role !== 'ADMIN') return { ok: false, status: 403, error: 'Teacher review is restricted to BEAN administrators.' }
    return { ok: true, student: { id: sessionStudent.id, role: 'ADMIN', email: `${sessionStudent.id}@fixture`, displayName: sessionStudent.id, passwordHash: null }, value: null }
  },
}))

// The real rate limiter is used (in-memory) and reset between tests.
import { resetRateLimits } from '@/lib/rate-limit'

import { GET as consentGet, POST as consentPost } from '../../src/app/api/learning/research-consent/route'
import { GET as questionsGet } from '../../src/app/api/research/questions/route'
import { GET as insightsGet } from '../../src/app/api/research/insights/route'
import { RESEARCH_QUESTION_IDS, RESEARCH_MIN_COHORT_LEARNERS } from '../../src/lib/research-intelligence/constants'

function req(url: string, init?: RequestInit): NextRequest {
  const r = new Request(url, init) as unknown as NextRequest
  Object.defineProperty(r, 'nextUrl', { value: new URL(url) })
  return r
}

beforeEach(() => {
  resetState()
  resetRateLimits()
})

describe('ERI-1 learner consent routes', () => {
  it('GET without a session returns the honest requiresSignIn state (no write path exists)', async () => {
    const res = await consentGet()
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.requiresSignIn).toBe(true)
    expect(body.granted).toBe(false)
    expect(body.purpose).toBe('RESEARCH_LEARNING_EVIDENCE_SHARE')
    expect(res.headers.get('Cache-Control')).toBe('no-store')
  })

  it('POST without a session is 401 — guests can never consent', async () => {
    const res = await consentPost(req('http://localhost:3000/api/learning/research-consent', { method: 'POST', body: JSON.stringify({ grant: true }) }))
    expect(res.status).toBe(401)
    expect(consents.length).toBe(0)
    expect(auditEvents.length).toBe(0)
  })

  it('POST cross-origin is 403', async () => {
    sessionStudent = { id: 'student-1', role: 'STUDENT' }
    sameOriginOk = false
    const res = await consentPost(req('http://localhost:3000/api/learning/research-consent', { method: 'POST', body: JSON.stringify({ grant: true }) }))
    expect(res.status).toBe(403)
    expect(consents.length).toBe(0)
  })

  it('POST malformed body is 400; POST extra fields is 400 (strict schema)', async () => {
    sessionStudent = { id: 'student-1', role: 'STUDENT' }
    const bad = await consentPost(req('http://localhost:3000/api/learning/research-consent', { method: 'POST', body: 'not-json' }))
    expect(bad.status).toBe(400)
    const extra = await consentPost(req('http://localhost:3000/api/learning/research-consent', { method: 'POST', body: JSON.stringify({ grant: true, studentId: 'someone-else' }) }))
    expect(extra.status).toBe(400)
    expect(consents.length).toBe(0)
  })

  it('POST grant persists the consent and writes the audit event; state reflects it', async () => {
    sessionStudent = { id: 'student-1', role: 'STUDENT' }
    const res = await consentPost(req('http://localhost:3000/api/learning/research-consent', { method: 'POST', body: JSON.stringify({ grant: true }) }))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.granted).toBe(true)
    expect(body.requiresSignIn).toBe(false)
    expect(consents.length).toBe(1)
    expect(consents[0].purpose).toBe('RESEARCH_LEARNING_EVIDENCE_SHARE')
    expect(auditEvents.length).toBe(1)
    expect(auditEvents[0].action).toBe('RESEARCH_CONSENT_GRANTED')
    expect(res.headers.get('Cache-Control')).toBe('no-store')
  })

  it('POST withdraw flips the state and audits the withdrawal', async () => {
    sessionStudent = { id: 'student-1', role: 'STUDENT' }
    await consentPost(req('http://localhost:3000/api/learning/research-consent', { method: 'POST', body: JSON.stringify({ grant: true }) }))
    const res = await consentPost(req('http://localhost:3000/api/learning/research-consent', { method: 'POST', body: JSON.stringify({ grant: false }) }))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.granted).toBe(false)
    expect(body.withdrawnAt).not.toBe(null)
    expect(auditEvents.map(a => a.action)).toEqual(['RESEARCH_CONSENT_GRANTED', 'RESEARCH_CONSENT_WITHDRAWN'])
  })

  it('consent write is rate limited per identity (11th change in a minute is 429)', async () => {
    sessionStudent = { id: 'student-rl', role: 'STUDENT' }
    let last = 200
    for (let i = 0; i < 11; i++) {
      const res = await consentPost(req('http://localhost:3000/api/learning/research-consent', { method: 'POST', body: JSON.stringify({ grant: i % 2 === 0 }) }))
      last = res.status
    }
    expect(last).toBe(429)
  })
})

describe('ERI-1 research questions route', () => {
  it('unauthenticated 401; non-admin 403', async () => {
    expect((await questionsGet()).status).toBe(401)
    sessionStudent = { id: 'student-1', role: 'STUDENT' }
    expect((await questionsGet()).status).toBe(403)
  })

  it('admin receives the closed catalogue with no-store and no data', async () => {
    sessionStudent = { id: 'admin-1', role: 'ADMIN' }
    const res = await questionsGet()
    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    const body = await res.json()
    expect(body.questions.length).toBe(3)
    expect(body.cohortMinimum).toBe(RESEARCH_MIN_COHORT_LEARNERS)
    expect(JSON.stringify(body)).not.toContain('studentId')
  })
})

describe('ERI-1 research insights route', () => {
  it('unauthenticated 401; non-admin 403', async () => {
    expect((await insightsGet(req(`http://localhost:3000/api/research/insights?questionId=${RESEARCH_QUESTION_IDS.MASTERY_STATE_DISTRIBUTION}`))).status).toBe(401)
    sessionStudent = { id: 'student-1', role: 'STUDENT' }
    expect((await insightsGet(req(`http://localhost:3000/api/research/insights?questionId=${RESEARCH_QUESTION_IDS.MASTERY_STATE_DISTRIBUTION}`))).status).toBe(403)
  })

  it('cross-origin read is 403 (the audited surface stays same-origin)', async () => {
    sessionStudent = { id: 'admin-1', role: 'ADMIN' }
    sameOriginOk = false
    const res = await insightsGet(req(`http://localhost:3000/api/research/insights?questionId=${RESEARCH_QUESTION_IDS.MASTERY_STATE_DISTRIBUTION}`))
    expect(res.status).toBe(403)
  })

  it('unknown questionId is 400; missing questionId is 400', async () => {
    sessionStudent = { id: 'admin-1', role: 'ADMIN' }
    expect((await insightsGet(req('http://localhost:3000/api/research/insights?questionId=RQ99_ARBITRARY'))).status).toBe(400)
    expect((await insightsGet(req('http://localhost:3000/api/research/insights'))).status).toBe(400)
  })

  it('EXTRA query parameters are rejected — no arbitrary-query surface exists', async () => {
    sessionStudent = { id: 'admin-1', role: 'ADMIN' }
    const res = await insightsGet(
      req(`http://localhost:3000/api/research/insights?questionId=${RESEARCH_QUESTION_IDS.MASTERY_STATE_DISTRIBUTION}&studentId=x&from=2026-01-01&to=2026-12-31&area=maths`),
    )
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toContain('fixed')
  })

  it('admin receives the aggregate payload, no-store, and an access-audit row with no learner identity', async () => {
    sessionStudent = { id: 'admin-1', role: 'ADMIN' }
    const res = await insightsGet(req(`http://localhost:3000/api/research/insights?questionId=${RESEARCH_QUESTION_IDS.MASTERY_STATE_DISTRIBUTION}`))
    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    const body = await res.json()
    expect(body.question.id).toBe(RESEARCH_QUESTION_IDS.MASTERY_STATE_DISTRIBUTION)
    expect(body.population.cohortMinimum).toBe(RESEARCH_MIN_COHORT_LEARNERS)
    // Empty database: honest honest-absence population, no per-learner field.
    expect(body.population.consentQualifiedLearners).toBe(0)
    expect(body.population.published).toBe(false)
    expect(body.domainDistributions).toEqual([])
    const json = JSON.stringify(body)
    // No identity FIELD keys and no identity VALUES (the fixed provenance text
    // may mention the words — the payload may never carry the keys or ids).
    expect(json).not.toContain('"studentId"')
    expect(json).not.toContain('"guestId"')
    expect(json).not.toContain('admin-1')
    expect(auditEvents.length).toBe(1)
    expect(auditEvents[0].action).toBe('RESEARCH_INSIGHT_ACCESS')
    expect(auditEvents[0].entityId).toBe(RESEARCH_QUESTION_IDS.MASTERY_STATE_DISTRIBUTION)
    expect(auditEvents[0].detail).toContain('0 consented')
  })

  it('insights are rate limited (11th admin read in five minutes is 429)', async () => {
    sessionStudent = { id: 'admin-rl', role: 'ADMIN' }
    let last = 200
    for (let i = 0; i < 11; i++) {
      const res = await insightsGet(req(`http://localhost:3000/api/research/insights?questionId=${RESEARCH_QUESTION_IDS.MASTERY_STATE_DISTRIBUTION}`))
      last = res.status
    }
    expect(last).toBe(429)
  })

  it('an audit-write failure never blocks the read (best-effort convention)', async () => {
    sessionStudent = { id: 'admin-1', role: 'ADMIN' }
    // Simulate an audit failure by clearing the fake db to a throwing variant.
    const mod = await import('@/lib/db')
    const original = (mod.db as ReturnType<typeof fakeDb>).researchAuditEvent
    ;(mod.db as unknown as { researchAuditEvent: unknown }).researchAuditEvent = {
      create: async () => {
        throw new Error('audit down')
      },
    }
    const res = await insightsGet(req(`http://localhost:3000/api/research/insights?questionId=${RESEARCH_QUESTION_IDS.EVIDENCE_SUFFICIENCY_BY_AREA}`))
    expect(res.status).toBe(200)
    ;(mod.db as unknown as { researchAuditEvent: unknown }).researchAuditEvent = original
  })
})
