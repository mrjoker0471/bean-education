// ─── Coordinated AI Education Workforce (CAEW-1): governed study review ───────
// POST /api/learning/workforce/study-review — run one coordinated review for
// the requesting learner's OWN scope (owner-initiated; the guestId follows the
// documented bearer contract with the fail-closed ownership guards).
// GET  /api/learning/workforce/study-review — the owner's bounded history, or
//      one stored review via ?reviewId= (strictly owner-scoped; a stranger's
//      id is an honest 404 indistinguishable from nonexistent).
//
// Route posture (the API-SURFACE-GOVERNANCE conventions):
//   • sameOrigin on the mutating POST; zod .strict() body (any extra field is
//     a 400 — there is no free-parameter surface);
//   • per-owner rate limits on both verbs (the run costs at most one model
//     call; the replay window collapses duplicates at zero model cost);
//   • no-store on every response (owner-private data);
//   • the route NEVER accepts a studentId, mastery value, score, eligibility
//     verdict or recommendation from the client — everything authoritative is
//     computed server-side from the owner's own records.

import { NextRequest, NextResponse } from 'next/server'
import { sameOrigin, getSessionStudent } from '@/lib/auth'
import { assertLearningOwner, guestIdFromQuery, guestIdSchema, rateLimited, resolveLearnerTimezone } from '@/lib/learning/scope'
import {
  WORKFORCE_LIST_RATE_LIMIT,
  WORKFORCE_LIST_RATE_WINDOW_MS,
  WORKFORCE_RUN_RATE_LIMIT,
  WORKFORCE_RUN_RATE_WINDOW_MS,
} from '@/lib/workforce/constants'
import { workforceRunRequestSchema } from '@/lib/workforce/contracts'
import { getStudyReview, listStudyReviews, runStudyReview } from '@/lib/workforce/service'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 60

/** Owner scope from the server-side session + validated guestId (never from the body). */
async function ownerScope(guestId: string) {
  const owner = await assertLearningOwner(guestId)
  if (!owner.ok) return owner
  let student: { id: string; role: string } | null = null
  try {
    const s = await getSessionStudent()
    student = s ? { id: s.id, role: s.role } : null
  } catch {
    // assertLearningOwner already failed closed on session-resolution errors;
    // reaching here means no session exists — the documented guest-bearer mode.
    student = null
  }
  return { ok: true as const, guestId, studentId: student?.id ?? null, actorRole: student?.role ?? 'GUEST' }
}

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return NextResponse.json({ error: 'Cross-origin request blocked' }, { status: 403 })

  let raw: unknown = null
  try {
    raw = await req.json()
  } catch {
    raw = null
  }
  const parsed = workforceRunRequestSchema.safeParse(raw ?? {})
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid request — the run parameters are fixed and strictly validated.' }, { status: 400 })
  }
  const body = parsed.data

  const guestCheck = guestIdSchema.safeParse(body.guestId)
  if (!guestCheck.success) return NextResponse.json({ error: 'A valid guestId is required.' }, { status: 400 })

  const scope = await ownerScope(body.guestId)
  if (!scope.ok) return NextResponse.json({ error: scope.error }, { status: scope.status })

  if (rateLimited(`workforce-run:${scope.studentId ?? scope.guestId}`, WORKFORCE_RUN_RATE_LIMIT, WORKFORCE_RUN_RATE_WINDOW_MS)) {
    return NextResponse.json({ error: 'Too many study reviews — try again shortly.' }, { status: 429 })
  }

  const result = await runStudyReview({
    guestId: body.guestId,
    studentId: scope.studentId,
    actorRole: scope.actorRole,
    domain: body.domain,
    examSlug: body.examSlug ?? null,
    courseSlug: body.courseSlug ?? null,
    tz: resolveLearnerTimezone(body.tz ?? null),
  })
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status })
  return NextResponse.json(result.response, { headers: { 'Cache-Control': 'no-store' } })
}

export async function GET(req: NextRequest) {
  const guestId = guestIdFromQuery(req)
  if (!guestId) return NextResponse.json({ error: 'A valid guestId is required.' }, { status: 400 })

  const scope = await ownerScope(guestId)
  if (!scope.ok) return NextResponse.json({ error: scope.error }, { status: scope.status })

  if (rateLimited(`workforce-list:${scope.studentId ?? scope.guestId}`, WORKFORCE_LIST_RATE_LIMIT, WORKFORCE_LIST_RATE_WINDOW_MS)) {
    return NextResponse.json({ error: 'Too many requests — try again shortly.' }, { status: 429 })
  }

  const url = new URL(req.url)
  const reviewId = url.searchParams.get('reviewId')
  if (reviewId) {
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(reviewId)) {
      return NextResponse.json({ error: 'Invalid review id.' }, { status: 400 })
    }
    const single = await getStudyReview(reviewId, { guestId: scope.guestId, studentId: scope.studentId }, scope.actorRole)
    if (!single.ok) return NextResponse.json({ error: single.error }, { status: single.status })
    return NextResponse.json(single.payload, { headers: { 'Cache-Control': 'no-store' } })
  }

  const list = await listStudyReviews({ guestId: scope.guestId, studentId: scope.studentId })
  return NextResponse.json(list, { headers: { 'Cache-Control': 'no-store' } })
}
