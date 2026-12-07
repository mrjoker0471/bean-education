import { NextRequest, NextResponse } from 'next/server'
import { guestIdFromQuery, guestIdSchema, assertLearningOwner, rateLimited } from '@/lib/learning/scope'
import { sameOrigin } from '@/lib/auth'
import { addFuturePathRequirement, removeFuturePathRequirement } from '@/lib/learning/futurepath-service'
import { futurePathRequirementAddSchema } from '@/lib/learning/futurepath-dto'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// /api/learning/futurepath/[goalId]/requirements — the learner's stated
// requirements for one goal.
//
// POST   — add one requirement: a TOPIC-depth graph node inside the goal's own
//          scope. The learner asserts it; the server only verifies that the
//          node parses, belongs to the goal's domain+scope, and resolves in the
//          real catalogue (chain integrity). No equivalence is invented; the
//          requirement is stored with source LEARNER_STATED.
// DELETE — remove one stated requirement (owner-only, ?requirementId=).
//
// Both trigger a trajectory reconciliation afterwards (idempotent — an
// identical recomputation writes nothing).

type RouteParams = { params: Promise<{ goalId: string }> }

export async function POST(req: NextRequest, { params }: RouteParams) {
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

    if (rateLimited(`futurepath-req-add:${guestId}`, 30, 60_000)) {
      return NextResponse.json({ error: 'Too many changes in a short time. Try again in a moment.' }, { status: 429 })
    }

    const body: unknown = await req.json()
    const parsed = futurePathRequirementAddSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid requirement payload.' }, { status: 400 })
    }

    const tz = new URL(req.url).searchParams.get('tz')
    const result = await addFuturePathRequirement(guestId, goalId, parsed.data.nodeId, { tz })
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status })
    return NextResponse.json({ ok: true, requirementId: result.requirementId }, { status: 201, headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    console.error('[api/learning/futurepath/[goalId]/requirements POST]', err)
    return NextResponse.json({ error: 'The requirement could not be added. Try again.' }, { status: 500 })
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

    if (rateLimited(`futurepath-req-del:${guestId}`, 30, 60_000)) {
      return NextResponse.json({ error: 'Too many changes in a short time. Try again in a moment.' }, { status: 429 })
    }

    const requirementId = new URL(req.url).searchParams.get('requirementId')
    if (!requirementId) {
      return NextResponse.json({ error: 'A requirementId is required.' }, { status: 400 })
    }

    const tz = new URL(req.url).searchParams.get('tz')
    const result = await removeFuturePathRequirement(guestId, goalId, requirementId, { tz })
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status })
    return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    console.error('[api/learning/futurepath/[goalId]/requirements DELETE]', err)
    return NextResponse.json({ error: 'The requirement could not be removed. Try again.' }, { status: 500 })
  }
}
