import { NextRequest, NextResponse } from 'next/server'
import { guestIdFromQuery, guestIdSchema, assertLearningOwner, rateLimited } from '@/lib/learning/scope'
import { sameOrigin } from '@/lib/auth'
import { listFuturePathGoals, createFuturePathGoal } from '@/lib/learning/futurepath-service'
import { futurePathCreateSchema } from '@/lib/learning/futurepath-dto'
import type { FuturePathDomain } from '@/lib/learning/futurepath-dto'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// /api/learning/futurepath — the learner-stated goal trajectory surface.
//
// GET  — the owner's FuturePath goals with bounded summaries (factual
//        requirement counts + the latest trajectory coverage; no recomputation
//        happens here — the detail surface owns recomputation).
// POST — create a goal. EVERY stored field is learner-stated (title,
//        motivation, outcome note, optional deadline, optional domain+scope
//        pin). Nothing is inferred; a scope pin is validated against the real
//        catalogues; a stated-only goal (no scope) is honest and fully
//        supported.
//
// Ownership follows the established learning contract: validated guestId +
// assertLearningOwner (fail-closed; unclaimed guests are bearers of their own
// opaque id; a signed-in foreign account is 403). Private learner data: always
// no-store. Mutations: sameOrigin + per-owner rate limit.

export async function GET(req: NextRequest) {
  try {
    const guestId = guestIdFromQuery(req)
    if (!guestId || !guestIdSchema.safeParse(guestId).success) {
      return NextResponse.json({ error: 'A valid guestId is required.' }, { status: 400 })
    }
    const owner = await assertLearningOwner(guestId)
    if (!owner.ok) return NextResponse.json({ error: owner.error }, { status: owner.status })

    const { goals, truncated } = await listFuturePathGoals(guestId)
    return NextResponse.json({ goals, truncated }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    console.error('[api/learning/futurepath]', err)
    return NextResponse.json({ error: 'Your FuturePath goals could not be loaded. Try again.' }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  try {
    if (!sameOrigin(req)) {
      return NextResponse.json({ error: 'Cross-origin request blocked' }, { status: 403 })
    }
    const guestId = guestIdFromQuery(req)
    if (!guestId || !guestIdSchema.safeParse(guestId).success) {
      return NextResponse.json({ error: 'A valid guestId is required.' }, { status: 400 })
    }
    const owner = await assertLearningOwner(guestId)
    if (!owner.ok) return NextResponse.json({ error: owner.error }, { status: owner.status })

    if (rateLimited(`futurepath-create:${guestId}`, 10, 3600_000)) {
      return NextResponse.json({ error: 'Too many goal changes in a short time. Try again later.' }, { status: 429 })
    }

    const body: unknown = await req.json()
    const parsed = futurePathCreateSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid goal payload.' }, { status: 400 })
    }
    const data = parsed.data
    if ((data.domain && !data.scopeKey) || (!data.domain && data.scopeKey)) {
      return NextResponse.json({ error: 'A goal scope needs both a domain (EXAM or ACADEMIC) and a scope key.' }, { status: 400 })
    }

    const result = await createFuturePathGoal({
      guestId,
      title: data.title,
      motivation: data.motivation ?? null,
      outcomeNote: data.outcomeNote ?? null,
      targetDate: data.targetDate ?? null,
      domain: (data.domain as FuturePathDomain | null) ?? null,
      scopeKey: data.scopeKey ?? null,
    })
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status })
    return NextResponse.json({ goalId: result.goalId }, { status: 201, headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    console.error('[api/learning/futurepath POST]', err)
    return NextResponse.json({ error: 'The goal could not be created. Try again.' }, { status: 500 })
  }
}
