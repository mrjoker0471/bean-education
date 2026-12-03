// ─── API-SURFACE-GOVERNANCE-1 CP-3: CSRF origin-guard regression suite ────────
// Proves, for every mutating handler in the audited P1 governance surface
// (docs/API-SURFACE-GOVERNANCE-1.md §6.1), that:
//   • a cross-origin request (Origin header from another host) is refused 403
//     'Invalid origin' BEFORE any authorization or data access — the same
//     guard every other mutating BEAN route family applies;
//   • a same-origin request passes the guard and reaches the authorization
//     layer (no false positive on legitimate browser clients);
//   • a request WITHOUT an Origin header (server-to-server / automation
//     clients) also passes the guard and reaches the authorization layer —
//     the documented automation consumers of this surface are unaffected.
//
// The guard semantics under test are the REAL src/lib/auth.ts implementation,
// loaded via a query-specifier module instance (mock.module registrations are
// keyed by specifier; no file mocks the query form — the same technique
// oauth-google.test.ts uses to bind the genuine implementation). The auth and
// teach layers are mocked only to stop the handler right after the guard with
// the standard 401, so no database is touched and the guard decision is the
// only variable under test.

import { describe, test, expect, mock } from 'bun:test'
import type { NextRequest } from 'next/server'

// Real sameOrigin from a dedicated module instance (never mocked by any file).
const realAuth = (await import('../../src/lib/auth?csrf-real')) as unknown as typeof import('@/lib/auth')
const realSameOrigin = realAuth.sameOrigin

const { completeAuthMock } = await import('../helpers/auth-mock')

mock.module('@/lib/auth', () => ({
  ...completeAuthMock(),
  sameOrigin: realSameOrigin,
  requireStudent: async () => null,
}))
mock.module('@/lib/teach', () => ({
  requireAdmin: async () => ({ ok: false, status: 401 as const, error: 'Sign in required' }),
}))
mock.module('@/lib/db', () => ({ db: {} }))

const knowledgeReviewRoute = await import('@/app/api/admin/knowledge/packs/[packId]/review/route')
const pilotConsentRoute = await import('@/app/api/ci5/reviewers/me/pilot-consent/route')
const renewalsRoute = await import('@/app/api/admin/ci5/renewals/route')
const renewalsResolveRoute = await import('@/app/api/admin/ci5/renewals/[demandId]/resolve/route')
const adjudicationsRoute = await import('@/app/api/admin/ci5/adjudications/route')
const languageRevokeRoute = await import('@/app/api/admin/ci5/language/revoke/route')
const languageBenchmarkRoute = await import('@/app/api/admin/ci5/language/benchmark/route')
const assignmentCancelRoute = await import('@/app/api/admin/ci5/assignments/[assignmentId]/cancel/route')
const assignmentReassignRoute = await import('@/app/api/admin/ci5/assignments/[assignmentId]/reassign/route')
const benchmarkRunsRoute = await import('@/app/api/admin/ci5/benchmarks/runs/route')
const ci7ActivateRoute = await import('@/app/api/admin/ci7/pilot/activate/route')
const ci7DeactivateRoute = await import('@/app/api/admin/ci7/pilot/deactivate/route')
const ci7DisagreementsRoute = await import('@/app/api/admin/ci7/disagreements/route')

const BASE = 'http://localhost:3000'

function request(path: string, origin?: string): NextRequest {
  const headers: Record<string, string> = { 'content-type': 'application/json' }
  if (origin) headers.origin = origin
  return new Request(BASE + path, { method: 'POST', headers }) as unknown as NextRequest
}

async function body(res: Response): Promise<Record<string, unknown>> {
  try {
    return (await res.json()) as Record<string, unknown>
  } catch {
    return {}
  }
}

interface GuardedHandler {
  name: string
  call: (req: NextRequest) => Promise<Response>
}

const guardedHandlers: GuardedHandler[] = [
  { name: 'POST /api/admin/knowledge/packs/[packId]/review', call: (r) => knowledgeReviewRoute.POST(r, { params: Promise.resolve({ packId: 'education-pedagogy' }) }) },
  { name: 'POST /api/ci5/reviewers/me/pilot-consent', call: (r) => pilotConsentRoute.POST(r) },
  { name: 'DELETE /api/ci5/reviewers/me/pilot-consent', call: (r) => pilotConsentRoute.DELETE(r) },
  { name: 'POST /api/admin/ci5/renewals', call: (r) => renewalsRoute.POST(r) },
  { name: 'POST /api/admin/ci5/renewals/[demandId]/resolve', call: (r) => renewalsResolveRoute.POST(r, { params: Promise.resolve({ demandId: 'd1' }) }) },
  { name: 'POST /api/admin/ci5/adjudications', call: (r) => adjudicationsRoute.POST(r) },
  { name: 'POST /api/admin/ci5/language/revoke', call: (r) => languageRevokeRoute.POST(r) },
  { name: 'POST /api/admin/ci5/language/benchmark', call: (r) => languageBenchmarkRoute.POST(r) },
  { name: 'POST /api/admin/ci5/assignments/[assignmentId]/cancel', call: (r) => assignmentCancelRoute.POST(r, { params: Promise.resolve({ assignmentId: 'a1' }) }) },
  { name: 'POST /api/admin/ci5/assignments/[assignmentId]/reassign', call: (r) => assignmentReassignRoute.POST(r, { params: Promise.resolve({ assignmentId: 'a1' }) }) },
  { name: 'POST /api/admin/ci5/benchmarks/runs', call: (r) => benchmarkRunsRoute.POST(r) },
  { name: 'POST /api/admin/ci7/pilot/activate', call: (r) => ci7ActivateRoute.POST(r) },
  { name: 'POST /api/admin/ci7/pilot/deactivate', call: (r) => ci7DeactivateRoute.POST(r) },
  { name: 'POST /api/admin/ci7/disagreements', call: (r) => ci7DisagreementsRoute.POST(r) },
]

describe('CSRF origin guard — audited governance surface (API-SURFACE-GOVERNANCE-1 CP-3)', () => {
  for (const h of guardedHandlers) {
    test(`${h.name}: cross-origin Origin header is refused 403 before authorization`, async () => {
      const res = await h.call(request(urlOf(h.name), 'http://evil.example'))
      expect(res.status).toBe(403)
      const b = await body(res)
      expect(b.error).toBe('Invalid origin')
    })

    test(`${h.name}: same-origin Origin header passes the guard (reaches authorization)`, async () => {
      const res = await h.call(request(urlOf(h.name), BASE))
      expect(res.status).toBe(401)
      const b = await body(res)
      expect(b.error).toBe('Sign in required')
    })

    test(`${h.name}: absent Origin header passes the guard (automation clients unaffected)`, async () => {
      const res = await h.call(request(urlOf(h.name)))
      expect(res.status).toBe(401)
      const b = await body(res)
      expect(b.error).toBe('Sign in required')
    })
  }

  test('sameOrigin under test is the real implementation (sanity: semantics not stubbed)', () => {
    expect(realSameOrigin(request(urlOf('POST /api/admin/ci5/renewals'), 'http://evil.example'))).toBe(false)
    expect(realSameOrigin(request(urlOf('POST /api/admin/ci5/renewals')))).toBe(true)
    expect(realSameOrigin(request(urlOf('POST /api/admin/ci5/renewals'), BASE))).toBe(true)
  })
})

function urlOf(name: string): string {
  // derive a representative URL per handler from its display name
  const path = name.split(' ').slice(1).join(' ')
  return path.replace('[packId]', 'education-pedagogy').replace('[demandId]', 'd1').replace('[assignmentId]', 'a1')
}
