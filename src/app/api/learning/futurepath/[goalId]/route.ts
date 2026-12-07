import { NextRequest, NextResponse } from 'next/server'
import { guestIdFromQuery, guestIdSchema, assertLearningOwner, rateLimited } from '@/lib/learning/scope'
import { sameOrigin } from '@/lib/auth'
import { getFuturePathGoalDetail, updateFuturePathGoal, deleteFuturePathGoal } from '@/lib/learning/futurepath-service'
import { futurePathUpdateSchema } from '@/lib/learning/futurepath-dto'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// /api/learning/futurepath/[goalId] — one learner-stated goal.
//
// GET    — full detail: the stated record (provenance: the learner), the
//          recomputed trajectory (fingerprint-idempotent; an ACTIVE goal
//          recomputes through the existing mastery engines, a PAUSED/COMPLETED/
//          ARCHIVED goal is honestly frozen), the verified twin-snapshot anchor
//          for the goal's scope, the append-only goal events, stage definitions
//          and the verbatim semantics disclosure.
// PATCH  — learner-stated edits and lifecycle transitions (ACTIVE ⇄ PAUSED,
//          ACTIVE → COMPLETED/ARCHIVED, back to ACTIVE). Transitions are
//          validated server-side; anything else is 409.
// DELETE — permanent delete of the goal and its requirement/trajectory/event
//          rows, owner-only.
//
// Ownership: validated guestId + assertLearningOwner + row-level
// goal.guestId === guestId (a stranger's goal is an honest 404 — same answer a
// missing goal gets).

type RouteParams = { params: Promise<{ goalId: string }> }

export async function GET(req: NextRequest, { params }: RouteParams) {
  try {
    const { goalId } = await params
    const guestId = guestIdFromQuery(req)
    if (!guestId || !guestIdSchema.safeParse(guestId).success) {
      return NextResponse.json({ error: 'A valid guestId is required.' }, { status: 400 })
    }
    const owner = await assertLearningOwner(guestId)
    if (!owner.ok) return NextResponse.json({ error: owner.error }, { status: owner.status })

    const tz = new URL(req.url).searchParams.get('tz')
    const detail = await getFuturePathGoalDetail(guestId, goalId, { tz })
    if (!detail) return NextResponse.json({ error: 'No such FuturePath goal.' }, { status: 404 })
    return NextResponse.json({ detail }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    console.error('[api/learning/futurepath/[goalId] GET]', err)
    return NextResponse.json({ error: 'The goal could not be loaded. Try again.' }, { status: 500 })
  }
}

export async function PATCH(req: NextRequest, { params }: RouteParams) {
  try {
    if (!sameOrigin(req)) {
      return NextResponse.json({ error: 'Cross-origin request blocked' }, { status: 403 })
    }
    const { goalId } = await params
    const guestId = guestIdFromQuery(req)
    if (!guestId || !guestIdSchema.safeParse(guestId).success) {
      return NextResponse.json({ error: 'A valid guestId is required.' }, { status: 400 })
    }
    const owner = await assertLearningOwner(guestId)
    if (!owner.ok) return NextResponse.json({ error: owner.error }, { status: owner.status })

    if (rateLimited(`futurepath-update:${guestId}`, 20, 60_000)) {
      return NextResponse.json({ error: 'Too many changes in a short time. Try again in a moment.' }, { status: 429 })
    }

    const body: unknown = await req.json()
    const parsed = futurePathUpdateSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid update payload.' }, { status: 400 })
    }
    const data = parsed.data
    const result = await updateFuturePathGoal({
      guestId,
      goalId,
      title: data.title,
      motivation: data.motivation,
      outcomeNote: data.outcomeNote,
      targetDate: data.targetDate,
      status: data.status,
    })
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status })
    return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    console.error('[api/learning/futurepath/[goalId] PATCH]', err)
    return NextResponse.json({ error: 'The goal could not be updated. Try again.' }, { status: 500 })
  }
}

export async function DELETE(req: NextRequest, { params }: RouteParams) {
  try {
    if (!sameOrigin(req)) {
      return NextResponse.json({ error: 'Cross-origin request blocked' }, { status: 403 })
    }
    const { goalId } = await params
    const guestId = guestIdFromQuery(req)
    if (!guestId || !guestIdSchema.safeParse(guestId).success) {
      return NextResponse.json({ error: 'A valid guestId is required.' }, { status: 400 })
    }
    const owner = await assertLearningOwner(guestId)
    if (!owner.ok) return NextResponse.json({ error: owner.error }, { status: owner.status })

    if (rateLimited(`futurepath-delete:${guestId}`, 10, 60_000)) {
      return NextResponse.json({ error: 'Too many changes in a short time. Try again in a moment.' }, { status: 429 })
    }

    const result = await deleteFuturePathGoal(guestId, goalId)
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status })
    return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    console.error('[api/learning/futurepath/[goalId] DELETE]', err)
    return NextResponse.json({ error: 'The goal could not be deleted. Try again.' }, { status: 500 })
  }
}
