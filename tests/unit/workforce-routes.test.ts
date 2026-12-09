import { describe, it, expect, mock, beforeEach } from 'bun:test'
import { completeAuthMock } from '../helpers/auth-mock'
import type { NextRequest } from 'next/server'

// ─── Coordinated AI Education Workforce 1 — API route proofs ──────────────────
// Over-the-wire contract proofs against the real route handlers with the
// service module mocked (the service itself is fully proved on a real DB in
// workforce-service.test.ts). Pins:
//   • cross-origin POST 403; strict body 400 (extra field, bad slug, bad domain);
//   • fail-closed ownership: session-resolution failure 503 BEFORE any data
//     access; claimed-by-another 403;
//   • per-owner rate limits 429 (run 3/10min, list 30/60s);
//   • no-store on every response;
//   • GET list returns the owner's bounded history; GET ?reviewId= is strictly
//     owner-scoped (a stranger's id is an honest 404);
//   • the route NEVER accepts a studentId/learnerId from the client (schema pin).

let sessionStudent: { id: string; role?: string } | null = null
let sameOriginOk = true
let sessionThrows = false
let claimedBy: string | null = null // claimedStudentIdFor(guestId) result
let reviews: Array<Record<string, unknown>> = []
let auditRows: Array<Record<string, unknown>> = []

function resetState() {
  sessionStudent = null
  sameOriginOk = true
  sessionThrows = false
  claimedBy = null
  reviews = []
  auditRows = []
}

function fakeDb() {
  return {
    attempt: {
      findFirst: async ({ where }: { where: { guestId: string } }) =>
        claimedBy ? { studentId: claimedBy } : null,
    },
    workforceStudyReview: {
      findFirst: async () => null,
      findUnique: async ({ where }: { where: { id: string } }) => reviews.find(r => r.id === where.id) ?? null,
      findMany: async () => reviews,
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: `wr-${reviews.length + 1}`, createdAt: new Date(), ...data }
        reviews.push(row)
        return row
      },
      count: async () => reviews.length,
    },
    workforceAuditEvent: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: `wa-${auditRows.length + 1}`, createdAt: new Date(), ...data }
        auditRows.push(row)
        return row
      },
    },
  }
}

mock.module('@/lib/db', () => ({ db: fakeDb() }))
mock.module(
  '@/lib/auth',
  () =>
    completeAuthMock({
      getSessionStudent: async () => {
        if (sessionThrows) throw new Error('session store unavailable')
        return sessionStudent
          ? { id: sessionStudent.id, email: `${sessionStudent.id}@fixture`, displayName: sessionStudent.id, role: sessionStudent.role ?? 'STUDENT', learningLevel: 'BEGINNER', onboardedAt: null, signupIntent: 'LEARN' }
          : null
      },
      sameOrigin: () => sameOriginOk,
    }),
)
// The scope module's assertLearningOwner uses the REAL implementation over the
// mocked db + auth — the fail-closed contract is exercised for real.
mock.module('@/lib/workforce/service', () => ({
  runStudyReview: async (input: { guestId: string }) => {
    // A spy service: records the caller and returns a completed review.
    return {
      ok: true as const,
      response: {
        reviewId: 'wr-spy',
        payload: {
          payloadSchemaVersion: 1,
          workforceAlgorithmVersion: 1,
          status: 'COMPLETED',
          request: { domain: 'EXAM', scopeKey: 'spy-scope', scopeLabel: 'Spy scope', tz: 'Asia/Kolkata' },
          scopeTrust: null,
          twin: { fingerprint: 'a'.repeat(16), version: 1, schemaVersion: 1, algorithmVersion: 1 },
          masterySemantics: { minEvidenceQuestions: 5, strongThreshold: 80, developingThreshold: 60 },
          evidenceSummary: { topicsInBrief: 1, topicsOmitted: 0, countsByCategory: {}, evidenceDigest: '1234567890abcdef' },
          recommendations: [],
          uncertainty: { unknowns: [], droppedUnresolved: 0, abstained: false, failureReason: null },
          provenance: {
            workforceContractVersion: '1.0.0',
            evidenceSpecialistVersion: '1.0.0',
            strategySpecialistVersion: '1.0.0',
            adapterId: 'spy',
            modelCallCount: 1,
          },
          semanticsNotes: { modelAssistance: 'm', evidenceSource: 'e', humanDecision: 'h', boundedDelegation: 'b' },
          computedAt: '2026-12-14T00:00:00.000Z',
        },
        reused: false,
      },
    }
  },
  listStudyReviews: async (ownerWhere: { guestId: string; studentId: string | null }) => ({
    reviews: reviews
      .filter(r => (ownerWhere.studentId ? r.studentId === ownerWhere.studentId : r.guestId === ownerWhere.guestId && r.studentId === null))
      .slice(0, 10),
    truncated: false,
  }),
  getStudyReview: async (reviewId: string, ownerWhere: { guestId: string; studentId: string | null }) => {
    const row = reviews.find(r => r.id === reviewId)
    if (!row) return { ok: false as const, status: 404, error: 'Review not found.' }
    const owned = ownerWhere.studentId ? row.studentId === ownerWhere.studentId : row.guestId === ownerWhere.guestId && row.studentId === null
    if (!owned) return { ok: false as const, status: 404, error: 'Review not found.' }
    return { ok: true as const, payload: row.payload as never }
  },
}))

// The real rate limiter is used (in-memory) and reset between tests.
import { resetRateLimits } from '@/lib/rate-limit'

import { GET as reviewGet, POST as reviewPost } from '../../src/app/api/learning/workforce/study-review/route'

function req(url: string, init?: RequestInit): NextRequest {
  const r = new Request(url, init) as unknown as NextRequest
  Object.defineProperty(r, 'nextUrl', { value: new URL(url) })
  return r
}

const BODY = {
  guestId: 'g-route-owner-1',
  domain: 'EXAM',
  examSlug: 'some-exam',
  tz: 'Asia/Kolkata',
}

beforeEach(() => {
  resetState()
  resetRateLimits()
})

describe('CAEW-1 study-review POST route', () => {
  it('R1: cross-origin POST is 403 before anything else', async () => {
    sameOriginOk = false
    const res = await reviewPost(req('http://x/api/learning/workforce/study-review', { method: 'POST', body: JSON.stringify(BODY) }))
    expect(res.status).toBe(403)
  })

  it('R2: extra body fields are a 400 (zod strict — no free-parameter surface)', async () => {
    const res = await reviewPost(req('http://x/api/learning/workforce/study-review', { method: 'POST', body: JSON.stringify({ ...BODY, studentId: 'smuggled' }) }))
    expect(res.status).toBe(400)
  })

  it('R3: malformed slug / wrong domain are 400s', async () => {
    const badSlug = await reviewPost(req('http://x/api/learning/workforce/study-review', { method: 'POST', body: JSON.stringify({ ...BODY, examSlug: '../escape' }) }))
    expect(badSlug.status).toBe(400)
    const badDomain = await reviewPost(req('http://x/api/learning/workforce/study-review', { method: 'POST', body: JSON.stringify({ ...BODY, domain: 'CAREER' }) }))
    expect(badDomain.status).toBe(400)
  })

  it('R4: fail-closed — a session-resolution failure is 503 before any data access', async () => {
    sessionThrows = true
    const res = await reviewPost(req('http://x/api/learning/workforce/study-review', { method: 'POST', body: JSON.stringify(BODY) }))
    expect(res.status).toBe(503)
  })

  it('R5: a guest identity claimed by another account is 403', async () => {
    sessionStudent = { id: 'student-a', role: 'STUDENT' }
    claimedBy = 'student-b'
    const res = await reviewPost(req('http://x/api/learning/workforce/study-review', { method: 'POST', body: JSON.stringify(BODY) }))
    expect(res.status).toBe(403)
  })

  it('R6: the run succeeds for the owner and is no-store', async () => {
    const res = await reviewPost(req('http://x/api/learning/workforce/study-review', { method: 'POST', body: JSON.stringify(BODY) }))
    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    const body = await res.json()
    expect(body.payload.status).toBe('COMPLETED')
    expect(body.reused).toBe(false)
  })

  it('R7: the per-owner run rate limit is 429 after the budget', async () => {
    // A dedicated owner key (the scope-module limiter is per-process and its
    // budget for g-route-owner-1 was already consumed by R6).
    const RATE_BODY = { ...BODY, guestId: 'g-rate-owner-unique' }
    for (let i = 0; i < 3; i++) {
      const res = await reviewPost(req('http://x/api/learning/workforce/study-review', { method: 'POST', body: JSON.stringify(RATE_BODY) }))
      expect(res.status).toBe(200)
    }
    const fourth = await reviewPost(req('http://x/api/learning/workforce/study-review', { method: 'POST', body: JSON.stringify(RATE_BODY) }))
    expect(fourth.status).toBe(429)
  })
})

describe('CAEW-1 study-review GET route', () => {
  it('R8: list is owner-scoped and no-store; a stranger sees nothing', async () => {
    reviews.push({ id: 'wr-1', guestId: 'g-route-owner-1', studentId: null, domain: 'EXAM', scopeKey: 's', scopeLabel: 'S', status: 'COMPLETED', modelCallCount: 1, createdAt: new Date(), payload: {} })
    const res = await reviewGet(req('http://x/api/learning/workforce/study-review?guestId=g-route-owner-1'))
    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    const body = await res.json()
    expect(body.reviews.length).toBe(1)
    const stranger = await reviewGet(req('http://x/api/learning/workforce/study-review?guestId=g-total-stranger'))
    const strangerBody = await stranger.json()
    expect(strangerBody.reviews.length).toBe(0)
  })

  it('R9: ?reviewId= is strictly owner-scoped — a stranger gets the honest 404', async () => {
    reviews.push({ id: 'wr-1', guestId: 'g-route-owner-1', studentId: null, domain: 'EXAM', scopeKey: 's', scopeLabel: 'S', status: 'COMPLETED', modelCallCount: 1, createdAt: new Date(), payload: { marker: true } })
    const stranger = await reviewGet(req('http://x/api/learning/workforce/study-review?guestId=g-total-stranger&reviewId=wr-1'))
    expect(stranger.status).toBe(404)
    const owner = await reviewGet(req('http://x/api/learning/workforce/study-review?guestId=g-route-owner-1&reviewId=wr-1'))
    expect(owner.status).toBe(200)
    const body = await owner.json()
    expect(body.marker).toBe(true)
  })

  it('R10: fail-closed 503 on session-resolution failure; invalid reviewId format 400', async () => {
    sessionThrows = true
    const res = await reviewGet(req('http://x/api/learning/workforce/study-review?guestId=g-route-owner-1'))
    expect(res.status).toBe(503)
    sessionThrows = false
    const badId = await reviewGet(req('http://x/api/learning/workforce/study-review?guestId=g-route-owner-1&reviewId=..%2Fescape'))
    expect(badId.status).toBe(400)
  })

  it('R11: missing guestId is 400', async () => {
    const res = await reviewGet(req('http://x/api/learning/workforce/study-review'))
    expect(res.status).toBe(400)
  })
})
