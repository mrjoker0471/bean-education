// ─── API-SURFACE-GOVERNANCE-1 CP-4: route-level contract + authorization ──────
// regression suite for the six audited P1-surface routes that previously had
// lib-level-only or import-only coverage (docs/API-SURFACE-GOVERNANCE-1.md
// §6.6). Mirrors the established real-route test style (BF8/D8/A7/LG10):
// isolated SQLite DB, real route handlers, real requireAdmin/requireStudent
// authorization logic, real fleet-lib behaviour.
//
//   S1  /api/admin/ci5/renewals — GET/POST: 401 anonymous, 403 non-admin,
//       201 golden, 409 duplicate OPEN demand, 400 short detail, GET lists
//   S2  /api/admin/ci5/renewals/[demandId]/resolve — 401/403, 404 unknown,
//       400 short resolution, 200 golden, 409 already-resolved
//   S3  /api/admin/ci5/language/revoke — 401/403, 400 TRANSCRIPTION,
//       404 unknown binding, 200 golden REVOKED (history preserved), 409
//       re-revoke
//   S4  /api/admin/ci5/language/benchmark — 401/403, honest 200 ran:false
//       without a model adapter
//   S5  /api/admin/ci5/audit-export — 401/403, 200 attachment with all ten
//       ledger keys, JSON round-trip
//   S6  /api/admin/ci5/assignments/[assignmentId]/cancel — 401/403, 400 short
//       reason, 404 unknown, 200 golden CANCELLED, 409 re-cancel
//   S7  CSRF origin guard (CP-3): for all 14 mutating handlers of the audited
//       surface, a cross-origin Origin header is refused 403 'Invalid origin'
//       before authorization, while same-origin and Origin-less requests pass
//       the guard and reach the authorization layer (automation unaffected).
//       The REAL sameOrigin implementation (src/lib/auth.ts) is bound via a
//       query-specifier module instance — no file mocks the query form.
//
// All suites share ONE mock registration set (isolated SQLite client + the
// controlled authState) so file-order can never flip behaviour between them:
// per-test behaviour is controlled exclusively by setSession() and the
// csrfGuardActive flag.

import { describe, test, expect, beforeAll, mock } from 'bun:test'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { PrismaClient } from '@prisma/client'
import type { NextRequest } from 'next/server'

const dir = mkdtempSync(join(tmpdir(), 'bean-govcp4-'))
const isolatedUrl = `file:${join(dir, 'govcp4.db')}`
execFileSync('node_modules/.bin/prisma', ['migrate', 'deploy'], {
  cwd: process.cwd(),
  env: { ...process.env, DATABASE_URL: isolatedUrl },
  stdio: 'pipe',
  timeout: 180_000,
})
const client = new PrismaClient({ datasources: { db: { url: isolatedUrl } } })
mock.module('@/lib/db', () => ({ db: client }))

const { completeAuthMock } = await import('../helpers/auth-mock')

// REAL sameOrigin, loaded from a dedicated query-specifier module instance.
const realAuth = (await import('../../src/lib/auth?gov-cp4-real-sameorigin')) as unknown as typeof import('@/lib/auth')
const realSameOrigin = realAuth.sameOrigin

/**
 * When false (contract suites S1–S6): guard stubbed true — the contract layer
 * is the variable under test, matching the auth-mock pattern.
 * When true (suite S7): the REAL guard semantics decide, so cross-origin
 * refusals are proven against the genuine implementation.
 */
let csrfGuardActive = false

const ADMIN = { id: 'gov-admin-1', email: 'gov-admin@bean.example', displayName: 'Gov Admin', learningLevel: null, role: 'ADMIN', onboardedAt: null, signupIntent: null }
const STUDENT = { id: 'gov-student-1', email: 'gov-student@bean.example', displayName: 'Plain Student', learningLevel: null, role: 'STUDENT', onboardedAt: null, signupIntent: null }
const BILINGUAL = { id: 'gov-bilingual-1', email: 'gov-bilingual@bean.example', displayName: 'Tamil Bilingual', learningLevel: null, role: 'STUDENT', onboardedAt: null, signupIntent: null }
const DOMAIN_REVIEWER = { id: 'gov-domain-1', email: 'gov-domain@bean.example', displayName: 'Math Reviewer', learningLevel: null, role: 'STUDENT', onboardedAt: null, signupIntent: null }

const authState = { student: STUDENT as Record<string, unknown> | null }
mock.module('@/lib/auth', () =>
  completeAuthMock({
    requireStudent: async () => authState.student as never,
    getSessionStudent: async () => authState.student as never,
    sameOrigin: (r: unknown) => (csrfGuardActive ? realSameOrigin(r as NextRequest) : true),
  }),
)

import '@/lib/ci/fleet/packs/index'
import {
  submitReviewerApplication,
  beginQualificationReview,
  decideReviewerQualification,
  activateReviewer,
  resolveReviewerProfile,
  resolveReviewerProfileById,
  reviewerDbFromPrisma,
  type AdminActor,
} from '@/lib/ci/fleet/reviewers'
import { createAssignment, assignmentDbFromPrisma } from '@/lib/ci/fleet/assignments'
import { persistLanguageMeasurement, recordLanguageCapabilityReview, languageGovernanceDbFromPrisma, computeBenchmarkChecksum, type LanguageGovernanceDb } from '@/lib/ci/fleet/language-governance'

const renewalsRoute = await import('@/app/api/admin/ci5/renewals/route')
const resolveRoute = await import('@/app/api/admin/ci5/renewals/[demandId]/resolve/route')
const revokeRoute = await import('@/app/api/admin/ci5/language/revoke/route')
const benchmarkRoute = await import('@/app/api/admin/ci5/language/benchmark/route')
const auditExportRoute = await import('@/app/api/admin/ci5/audit-export/route')
const cancelRoute = await import('@/app/api/admin/ci5/assignments/[assignmentId]/cancel/route')
const knowledgeReviewRoute = await import('@/app/api/admin/knowledge/packs/[packId]/review/route')
const pilotConsentRoute = await import('@/app/api/ci5/reviewers/me/pilot-consent/route')
const adjudicationsRoute = await import('@/app/api/admin/ci5/adjudications/route')
const reassignRoute = await import('@/app/api/admin/ci5/assignments/[assignmentId]/reassign/route')
const runsRoute = await import('@/app/api/admin/ci5/benchmarks/runs/route')
const activateRoute = await import('@/app/api/admin/ci7/pilot/activate/route')
const deactivateRoute = await import('@/app/api/admin/ci7/pilot/deactivate/route')
const disagreementsRoute = await import('@/app/api/admin/ci7/disagreements/route')

const admin: AdminActor = { kind: 'ADMIN', studentId: ADMIN.id, displayName: 'Gov Admin' }
const rdb = reviewerDbFromPrisma(client as never)
const gdb = languageGovernanceDbFromPrisma(client as never) as unknown as LanguageGovernanceDb
const adb = assignmentDbFromPrisma(client as never)

function setSession(student: Record<string, unknown> | null) {
  authState.student = student
}

function req(path: string, method: string, body?: unknown, origin?: string): NextRequest {
  const headers: Record<string, string> = { 'content-type': 'application/json' }
  if (origin) headers.origin = origin
  return new Request('http://localhost:3000' + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  }) as unknown as NextRequest
}

async function j(res: Response): Promise<Record<string, unknown>> {
  try {
    return (await res.json()) as Record<string, unknown>
  } catch {
    return {}
  }
}

const CHECKSUM = computeBenchmarkChecksum([{ id: 'gov-case-1', language: 'ta', task: 'TERMINOLOGY', user: 'fixture user text', detail: 'fixture detail' }])
const ALL_OK = Object.fromEntries(
  ['meaning_preservation', 'domain_terminology', 'grammar', 'naturalness', 'script_correctness', 'mathematical_notation', 'scientific_symbols', 'code_switching', 'regional_register', 'dialect_differences', 'ambiguous_wording', 'unsupported_claims', 'safety_refusal_accuracy'].map((id) => [id, { status: 'OK', notes: 'fixture' }]),
) as Record<string, { status: 'OK' | 'ISSUE' | 'NOT_ASSESSED'; notes?: string }>

let BILINGUAL_PROFILE_ID = ''
let DOMAIN_PROFILE_ID = ''

async function makeBilingualReviewer(studentId: string, displayName: string): Promise<string> {
  await submitReviewerApplication(rdb, { studentId, displayName }, { category: 'BILINGUAL_LANGUAGE', qualificationCategory: 'fixture bilingual', conflictOfInterest: 'none declared (governance CP-4 fixture)' })
  const profile = await resolveReviewerProfile(rdb, studentId)
  await beginQualificationReview(rdb, admin, profile!.id, 'fixture bilingual review')
  await decideReviewerQualification(rdb, admin, profile!.id, {
    decision: 'APPROVED',
    rationale: 'fixture bilingual qualification for governance CP-4 contract tests',
    verificationStatus: 'REFERENCED_VERIFIED',
    verificationNote: 'synthetic fixture — no real credentials exist',
    scope: { approvedLanguages: [{ tag: 'ta', tasks: ['TERMINOLOGY'] }] },
  })
  await activateReviewer(rdb, admin, profile!.id)
  return profile!.id
}

async function makeDomainReviewer(studentId: string, displayName: string): Promise<string> {
  await submitReviewerApplication(rdb, { studentId, displayName }, { category: 'DOMAIN_EXPERT', qualificationCategory: 'fixture qualification', conflictOfInterest: 'none declared' })
  const profile = await resolveReviewerProfile(rdb, studentId)
  await beginQualificationReview(rdb, admin, profile!.id, 'fixture review')
  await decideReviewerQualification(rdb, admin, profile!.id, {
    decision: 'APPROVED',
    rationale: 'fixture qualification for governance CP-4 cancel-route tests',
    verificationStatus: 'REFERENCED_VERIFIED',
    verificationNote: 'synthetic fixture — no real credentials exist',
    scope: { approvedDomains: ['mathematics-statistics'] },
  })
  await activateReviewer(rdb, admin, profile!.id)
  return profile!.id
}

beforeAll(async () => {
  BILINGUAL_PROFILE_ID = await makeBilingualReviewer(BILINGUAL.id, 'Tamil Bilingual')
  DOMAIN_PROFILE_ID = await makeDomainReviewer(DOMAIN_REVIEWER.id, 'Math Reviewer')
}, 120_000)

// ─── S1: renewals collection ──────────────────────────────────────────────────

describe('S1 /api/admin/ci5/renewals — route contract + authorization', () => {
  test('401 anonymous on GET and POST', async () => {
    setSession(null)
    const g = await renewalsRoute.GET(req('/api/admin/ci5/renewals?status=OPEN', 'GET'))
    expect(g.status).toBe(401)
    const p = await renewalsRoute.POST(req('/api/admin/ci5/renewals', 'POST', { subjectType: 'DOMAIN_PACK', subjectKey: 'education-pedagogy', trigger: 'PACK_CHANGED', detail: 'the pack content changed — re-review required before reuse' }))
    expect(p.status).toBe(401)
  })

  test('403 signed-in STUDENT on GET and POST', async () => {
    setSession(STUDENT)
    const g = await renewalsRoute.GET(req('/api/admin/ci5/renewals', 'GET'))
    expect(g.status).toBe(403)
    const p = await renewalsRoute.POST(req('/api/admin/ci5/renewals', 'POST', { subjectType: 'DOMAIN_PACK', subjectKey: 'education-pedagogy', trigger: 'PACK_CHANGED', detail: 'the pack content changed — re-review required before reuse' }))
    expect(p.status).toBe(403)
  })

  test('400 invalid JSON body', async () => {
    setSession(ADMIN)
    const p = await renewalsRoute.POST(new Request('http://localhost:3000/api/admin/ci5/renewals', { method: 'POST', headers: { 'content-type': 'application/json' }, body: 'not json' }) as unknown as NextRequest)
    expect(p.status).toBe(400)
  })

  test('201 golden demand, 409 duplicate OPEN demand, 400 short detail', async () => {
    setSession(ADMIN)
    const good = await renewalsRoute.POST(req('/api/admin/ci5/renewals', 'POST', { subjectType: 'DOMAIN_PACK', subjectKey: 'education-pedagogy', trigger: 'PACK_CHANGED', detail: 'the pack content changed — re-review required before reuse' }))
    expect(good.status).toBe(201)
    const created = await j(good)
    expect((created.demand as Record<string, unknown>).status).toBe('OPEN')

    const dup = await renewalsRoute.POST(req('/api/admin/ci5/renewals', 'POST', { subjectType: 'DOMAIN_PACK', subjectKey: 'education-pedagogy', trigger: 'PACK_CHANGED', detail: 'a second demand for the same subject and trigger must refuse' }))
    expect(dup.status).toBe(409)

    const short = await renewalsRoute.POST(req('/api/admin/ci5/renewals', 'POST', { subjectType: 'DOMAIN_PACK', subjectKey: 'education-pedagogy', trigger: 'PACK_CHANGED', detail: 'too short' }))
    expect(short.status).toBe(400)
  })

  test('200 GET lists the recorded demand (status filter honoured)', async () => {
    setSession(ADMIN)
    const res = await renewalsRoute.GET(req('/api/admin/ci5/renewals?status=OPEN', 'GET'))
    expect(res.status).toBe(200)
    const b = await j(res)
    const demands = b.demands as Array<Record<string, unknown>>
    expect(demands.length).toBe(1)
    expect(demands[0].subjectKey).toBe('education-pedagogy')
    expect(demands[0].trigger).toBe('PACK_CHANGED')
    expect(demands[0].demandedBy).toBe(ADMIN.id)
  })
})

// ─── S2: renewals resolve ─────────────────────────────────────────────────────

describe('S2 /api/admin/ci5/renewals/[demandId]/resolve — route contract + authorization', () => {
  let demandId = ''

  beforeAll(async () => {
    setSession(ADMIN)
    const p = await renewalsRoute.POST(req('/api/admin/ci5/renewals', 'POST', { subjectType: 'LANGUAGE_CAPABILITY', subjectKey: 'ta/TERMINOLOGY', trigger: 'BENCHMARK_UPDATED', detail: 'the terminology benchmark was re-run — demand created for the resolve route test' }))
    expect(p.status).toBe(201)
    demandId = ((await j(p)).demand as Record<string, unknown>).id as string
  })

  test('401 anonymous and 403 STUDENT', async () => {
    setSession(null)
    const anon = await resolveRoute.POST(req(`/api/admin/ci5/renewals/${demandId}/resolve`, 'POST', { resolution: 'the benchmark was re-measured and the demand is closed' }), { params: Promise.resolve({ demandId }) })
    expect(anon.status).toBe(401)
    setSession(STUDENT)
    const nonAdmin = await resolveRoute.POST(req(`/api/admin/ci5/renewals/${demandId}/resolve`, 'POST', { resolution: 'the benchmark was re-measured and the demand is closed' }), { params: Promise.resolve({ demandId }) })
    expect(nonAdmin.status).toBe(403)
  })

  test('404 unknown demand, 400 short resolution', async () => {
    setSession(ADMIN)
    const missing = await resolveRoute.POST(req('/api/admin/ci5/renewals/nope/resolve', 'POST', { resolution: 'resolution text for a demand that does not exist' }), { params: Promise.resolve({ demandId: 'nope' }) })
    expect(missing.status).toBe(404)
    const short = await resolveRoute.POST(req(`/api/admin/ci5/renewals/${demandId}/resolve`, 'POST', { resolution: 'short' }), { params: Promise.resolve({ demandId }) })
    expect(short.status).toBe(400)
  })

  test('200 golden resolve records status + resolvedBy; re-resolve 409', async () => {
    setSession(ADMIN)
    const res = await resolveRoute.POST(req(`/api/admin/ci5/renewals/${demandId}/resolve`, 'POST', { resolution: 'the benchmark was re-measured and the demand is closed' }), { params: Promise.resolve({ demandId }) })
    expect(res.status).toBe(200)
    const b = await j(res)
    const demand = b.demand as Record<string, unknown>
    expect(demand.status).toBe('RESOLVED')
    expect(demand.resolvedBy).toBe(ADMIN.id)

    const again = await resolveRoute.POST(req(`/api/admin/ci5/renewals/${demandId}/resolve`, 'POST', { resolution: 'a second resolution attempt on a closed demand refuses' }), { params: Promise.resolve({ demandId }) })
    expect(again.status).toBe(409)
  })
})

// ─── S3: language revoke ──────────────────────────────────────────────────────

describe('S3 /api/admin/ci5/language/revoke — route contract + authorization', () => {
  const PROVIDER = 'gov-route-provider'
  const MODEL = 'gov-route-model-1'

  async function seedApprovedBinding(): Promise<void> {
    const reviewer = (await resolveReviewerProfileById(rdb, BILINGUAL_PROFILE_ID))!
    const m = await persistLanguageMeasurement(gdb, {
      languageTag: 'ta',
      task: 'TERMINOLOGY',
      passed: true,
      testRef: `ci4-lang-bench-1 (5/5 cases)`,
      measuredAt: new Date(),
      modelProvider: PROVIDER,
      modelVersion: MODEL,
      benchmarkVersion: 'ci4-lang-bench-1',
      benchmarkChecksum: CHECKSUM,
      caseCount: 5,
      passedCount: 5,
    })
    expect(m.ok).toBe(true)
    const approval = await recordLanguageCapabilityReview(gdb, reviewer, {
      measurementId: (m as { ok: true; value: { id: string } }).value.id,
      decision: 'APPROVED',
      rationale: 'fixture approval that the revoke route will revoke with history preserved',
      evidence: ALL_OK,
    })
    expect(approval.ok).toBe(true)
  }

  test('401 anonymous and 403 STUDENT', async () => {
    setSession(null)
    const anon = await revokeRoute.POST(req('/api/admin/ci5/language/revoke', 'POST', { task: 'TERMINOLOGY', languageTag: 'ta', reason: 'fixture revocation attempt by an anonymous caller here' }))
    expect(anon.status).toBe(401)
    setSession(STUDENT)
    const nonAdmin = await revokeRoute.POST(req('/api/admin/ci5/language/revoke', 'POST', { task: 'TERMINOLOGY', languageTag: 'ta', reason: 'fixture revocation attempt by a non-admin caller' }))
    expect(nonAdmin.status).toBe(403)
  })

  test('400 TRANSCRIPTION is structurally irrevocable', async () => {
    setSession(ADMIN)
    const res = await revokeRoute.POST(req('/api/admin/ci5/language/revoke', 'POST', { task: 'TRANSCRIPTION', languageTag: 'ta', reason: 'attempting to revoke a task that was never verified' }))
    expect(res.status).toBe(400)
  })

  test('404 unknown binding; 200 golden REVOKED with preserved history; 409 re-revoke', async () => {
    setSession(ADMIN)
    const unknown = await revokeRoute.POST(req('/api/admin/ci5/language/revoke', 'POST', { task: 'TERMINOLOGY', languageTag: 'ta', reason: 'revoking a binding that has no status row refuses with 404' }))
    expect(unknown.status).toBe(404)

    await seedApprovedBinding()
    const golden = await revokeRoute.POST(req('/api/admin/ci5/language/revoke', 'POST', {
      task: 'TERMINOLOGY',
      languageTag: 'ta',
      modelProvider: PROVIDER,
      modelVersion: MODEL,
      benchmarkVersion: 'ci4-lang-bench-1',
      reason: 'the terminology reference set changed materially — the approval no longer applies (route fixture)',
    }))
    expect(golden.status).toBe(200)
    const b = await j(golden)
    const binding = b.binding as Record<string, unknown>
    expect(binding.status).toBe('REVOKED')
    expect(binding.basis).toBe('REVOKED')
    expect(String(b.note)).toContain('historical review rows')

    // history preserved: the approval review row survives
    const rows = await client.languageCapabilityStatus.findFirst({ where: { languageTag: 'ta', task: 'TERMINOLOGY', modelVersion: MODEL } })
    expect(rows?.status).toBe('REVOKED')
    expect(rows?.approvalCount).toBe(1)

    const again = await revokeRoute.POST(req('/api/admin/ci5/language/revoke', 'POST', {
      task: 'TERMINOLOGY',
      languageTag: 'ta',
      modelProvider: PROVIDER,
      modelVersion: MODEL,
      benchmarkVersion: 'ci4-lang-bench-1',
      reason: 'a second revocation of an already-revoked binding must refuse',
    }))
    expect(again.status).toBe(409)
  })
})

// ─── S4: language benchmark (honest non-run) ──────────────────────────────────

describe('S4 /api/admin/ci5/language/benchmark — route contract + authorization', () => {
  test('401 anonymous and 403 STUDENT', async () => {
    setSession(null)
    const anon = await benchmarkRoute.POST(req('/api/admin/ci5/language/benchmark', 'POST'))
    expect(anon.status).toBe(401)
    setSession(STUDENT)
    const nonAdmin = await benchmarkRoute.POST(req('/api/admin/ci5/language/benchmark', 'POST'))
    expect(nonAdmin.status).toBe(403)
  })

  test('200 honest non-run without a model adapter — nothing measured, nothing recorded', async () => {
    // force the honest non-run exactly like BF8 does (ci5-benchmark-programme)
    const { setCiModelAdapterForProcess, resetCiModelAdapterForTests } = await import('@/lib/ci/model-adapter')
    setCiModelAdapterForProcess(null)
    try {
      setSession(ADMIN)
      const res = await benchmarkRoute.POST(req('/api/admin/ci5/language/benchmark', 'POST'))
      expect(res.status).toBe(200)
      const b = await j(res)
      expect(b.ran).toBe(false)
      expect(b.persisted).toBe(0)
      expect(String(b.note)).toContain('nothing measured, nothing recorded')
    } finally {
      resetCiModelAdapterForTests()
    }
  })
})

// ─── S5: audit export ─────────────────────────────────────────────────────────

describe('S5 /api/admin/ci5/audit-export — route contract + authorization', () => {
  test('401 anonymous and 403 STUDENT', async () => {
    setSession(null)
    const anon = await auditExportRoute.GET(req('/api/admin/ci5/audit-export', 'GET'))
    expect(anon.status).toBe(401)
    setSession(STUDENT)
    const nonAdmin = await auditExportRoute.GET(req('/api/admin/ci5/audit-export', 'GET'))
    expect(nonAdmin.status).toBe(403)
  })

  test('200 golden: attachment header + all ten ledger keys + JSON round-trip', async () => {
    setSession(ADMIN)
    const res = await auditExportRoute.GET(req('/api/admin/ci5/audit-export', 'GET'))
    expect(res.status).toBe(200)
    const disposition = res.headers.get('content-disposition')
    expect(disposition).toContain('attachment')
    expect(disposition).toContain('bean-ci5-audit-')
    const text = await res.text()
    const doc = JSON.parse(text) as Record<string, unknown>
    for (const key of ['exportedAt', 'reviewerEvents', 'reviewerProfiles', 'assignments', 'assignmentEvents', 'packReviews', 'languageMeasurements', 'languageReviews', 'languageStatuses', 'reportAudits', 'renewalDemands']) {
      expect(Array.isArray(doc[key]) || typeof doc[key] === 'string').toBe(true)
    }
    expect(Array.isArray(doc.renewalDemands)).toBe(true)
    expect((doc.renewalDemands as unknown[]).length).toBeGreaterThanOrEqual(2) // S1 + S2 fixtures
    expect((doc.reviewerProfiles as unknown[]).length).toBeGreaterThanOrEqual(2) // bilingual + domain fixtures
  })
})

// ─── S6: assignment cancel ────────────────────────────────────────────────────

describe('S6 /api/admin/ci5/assignments/[assignmentId]/cancel — route contract + authorization', () => {
  const PACK_CHECKSUM = 'b'.repeat(64)

  async function seedOpenAssignment(): Promise<string> {
    const profile = (await resolveReviewerProfileById(rdb, DOMAIN_PROFILE_ID))!
    const res = await createAssignment(adb, admin, profile, {
      subjectType: 'DOMAIN_PACK',
      subjectKey: 'mathematics-statistics',
      subjectVersion: '1.0.0',
      subjectChecksum: PACK_CHECKSUM,
      riskClass: 'STANDARD',
      coiCheck: 'NONE_DECLARED',
    })
    expect(res.ok).toBe(true)
    return (res as { ok: true; assignment: { id: string } }).assignment.id
  }

  test('401 anonymous and 403 STUDENT', async () => {
    setSession(null)
    const anon = await cancelRoute.POST(req('/api/admin/ci5/assignments/a1/cancel', 'POST', { reason: 'fixture cancellation attempt by an anonymous caller' }), { params: Promise.resolve({ assignmentId: 'a1' }) })
    expect(anon.status).toBe(401)
    setSession(STUDENT)
    const nonAdmin = await cancelRoute.POST(req('/api/admin/ci5/assignments/a1/cancel', 'POST', { reason: 'fixture cancellation attempt by a non-admin caller' }), { params: Promise.resolve({ assignmentId: 'a1' }) })
    expect(nonAdmin.status).toBe(403)
  })

  test('400 short reason; 404 unknown assignment', async () => {
    setSession(ADMIN)
    const short = await cancelRoute.POST(req('/api/admin/ci5/assignments/a1/cancel', 'POST', { reason: 'nope' }), { params: Promise.resolve({ assignmentId: 'a1' }) })
    expect(short.status).toBe(400)
    const missing = await cancelRoute.POST(req('/api/admin/ci5/assignments/nope/cancel', 'POST', { reason: 'cancelling an assignment that does not exist refuses' }), { params: Promise.resolve({ assignmentId: 'nope' }) })
    expect(missing.status).toBe(404)
  })

  test('200 golden CANCELLED with append-only audit event; re-cancel 409', async () => {
    setSession(ADMIN)
    const assignmentId = await seedOpenAssignment()
    const res = await cancelRoute.POST(req(`/api/admin/ci5/assignments/${assignmentId}/cancel`, 'POST', { reason: 'the reviewer became unavailable before starting — cancelling with a reasoned audit trail' }), { params: Promise.resolve({ assignmentId }) })
    expect(res.status).toBe(200)
    const b = await j(res)
    const assignment = b.assignment as Record<string, unknown>
    expect(assignment.status).toBe('CANCELLED')

    // append-only audit event recorded with the admin actor
    const events = await client.expertReviewAssignmentEvent.findMany({ where: { assignmentId }, orderBy: { createdAt: 'asc' } })
    const cancelled = events.find((e) => e.eventType === 'CANCELLED')
    expect(cancelled?.actorKind).toBe('ADMIN')

    const again = await cancelRoute.POST(req(`/api/admin/ci5/assignments/${assignmentId}/cancel`, 'POST', { reason: 'a second cancellation attempt on a closed assignment refuses' }), { params: Promise.resolve({ assignmentId }) })
    expect(again.status).toBe(409)
  })
})

// ─── S7: CSRF origin guard over the full audited surface (CP-3 proof) ─────────

const BASE = 'http://localhost:3000'

function csrfReq(path: string, origin?: string): NextRequest {
  const headers: Record<string, string> = { 'content-type': 'application/json' }
  if (origin) headers.origin = origin
  return new Request(BASE + path, { method: 'POST', headers }) as unknown as NextRequest
}

const guardedHandlers: Array<{ name: string; call: (r: NextRequest) => Promise<Response>; path: string }> = [
  { name: 'POST /api/admin/knowledge/packs/[packId]/review', path: '/api/admin/knowledge/packs/education-pedagogy/review', call: (r) => knowledgeReviewRoute.POST(r, { params: Promise.resolve({ packId: 'education-pedagogy' }) }) },
  { name: 'POST /api/ci5/reviewers/me/pilot-consent', path: '/api/ci5/reviewers/me/pilot-consent', call: (r) => pilotConsentRoute.POST(r) },
  { name: 'DELETE /api/ci5/reviewers/me/pilot-consent', path: '/api/ci5/reviewers/me/pilot-consent', call: (r) => pilotConsentRoute.DELETE(r) },
  { name: 'POST /api/admin/ci5/renewals', path: '/api/admin/ci5/renewals', call: (r) => renewalsRoute.POST(r) },
  { name: 'POST /api/admin/ci5/renewals/[demandId]/resolve', path: '/api/admin/ci5/renewals/d1/resolve', call: (r) => resolveRoute.POST(r, { params: Promise.resolve({ demandId: 'd1' }) }) },
  { name: 'POST /api/admin/ci5/adjudications', path: '/api/admin/ci5/adjudications', call: (r) => adjudicationsRoute.POST(r) },
  { name: 'POST /api/admin/ci5/language/revoke', path: '/api/admin/ci5/language/revoke', call: (r) => revokeRoute.POST(r) },
  { name: 'POST /api/admin/ci5/language/benchmark', path: '/api/admin/ci5/language/benchmark', call: (r) => benchmarkRoute.POST(r) },
  { name: 'POST /api/admin/ci5/assignments/[assignmentId]/cancel', path: '/api/admin/ci5/assignments/a1/cancel', call: (r) => cancelRoute.POST(r, { params: Promise.resolve({ assignmentId: 'a1' }) }) },
  { name: 'POST /api/admin/ci5/assignments/[assignmentId]/reassign', path: '/api/admin/ci5/assignments/a1/reassign', call: (r) => reassignRoute.POST(r, { params: Promise.resolve({ assignmentId: 'a1' }) }) },
  { name: 'POST /api/admin/ci5/benchmarks/runs', path: '/api/admin/ci5/benchmarks/runs', call: (r) => runsRoute.POST(r) },
  { name: 'POST /api/admin/ci7/pilot/activate', path: '/api/admin/ci7/pilot/activate', call: (r) => activateRoute.POST(r) },
  { name: 'POST /api/admin/ci7/pilot/deactivate', path: '/api/admin/ci7/pilot/deactivate', call: (r) => deactivateRoute.POST(r) },
  { name: 'POST /api/admin/ci7/disagreements', path: '/api/admin/ci7/disagreements', call: (r) => disagreementsRoute.POST(r) },
]

describe('S7 CSRF origin guard — audited governance surface (API-SURFACE-GOVERNANCE-1 CP-3)', () => {
  for (const h of guardedHandlers) {
    test(`${h.name}: cross-origin Origin header refused 403 before authorization`, async () => {
      csrfGuardActive = true
      try {
        setSession(STUDENT) // would be 403 role-denial if the guard failed to fire
        const res = await h.call(csrfReq(h.path, 'http://evil.example'))
        expect(res.status).toBe(403)
        expect(((await res.json()) as Record<string, unknown>).error).toBe('Invalid origin')
      } finally {
        csrfGuardActive = false
      }
    })

    test(`${h.name}: same-origin request passes the guard (reaches authorization)`, async () => {
      csrfGuardActive = true
      try {
        setSession(null) // unauthenticated → authorization layer refuses 401, NOT 403 origin
        const res = await h.call(csrfReq(h.path, BASE))
        expect(res.status).toBe(401)
        expect(((await res.json()) as Record<string, unknown>).error).toBe('Sign in required')
      } finally {
        csrfGuardActive = false
        setSession(STUDENT)
      }
    })

    test(`${h.name}: absent Origin header passes the guard (automation clients unaffected)`, async () => {
      csrfGuardActive = true
      try {
        setSession(null)
        const res = await h.call(csrfReq(h.path))
        expect(res.status).toBe(401)
        expect(((await res.json()) as Record<string, unknown>).error).toBe('Sign in required')
      } finally {
        csrfGuardActive = false
        setSession(STUDENT)
      }
    })
  }

  test('sameOrigin under test is the real implementation (semantics sanity)', () => {
    csrfGuardActive = true
    try {
      expect(realSameOrigin(csrfReq('/api/admin/ci5/renewals', 'http://evil.example'))).toBe(false)
      expect(realSameOrigin(csrfReq('/api/admin/ci5/renewals'))).toBe(true) // no-origin call
      expect(realSameOrigin(csrfReq('/api/admin/ci5/renewals', BASE))).toBe(true)
    } finally {
      csrfGuardActive = false
    }
  })
})
