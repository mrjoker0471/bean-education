import { NextRequest, NextResponse } from 'next/server'
import { guestIdFromQuery, guestIdSchema, assertLearningOwner, rateLimited } from '@/lib/learning/scope'
import { sameOrigin } from '@/lib/auth'
import { recomputeFuturePathGoal } from '@/lib/learning/futurepath-service'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// POST /api/learning/futurepath/[goalId]/trajectory — recompute the goal's
// trajectory now (explicit learner action). Idempotent: an identical
// recomputation writes nothing and reports reproduced: true. An ACTIVE goal
// recomputes through the existing mastery engines; a PAUSED / COMPLETED /
// ARCHIVED goal is honestly frozen (its latest version is returned
// unrecomputed). Returns the resulting trajectory with its version,
// fingerprint and change summary.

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

    if (rateLimited(`futurepath-recompute:${guestId}`, 20, 60_000)) {
      return NextResponse.json({ error: 'Too many recomputations in a short time. Try again in a moment.' }, { status: 429 })
    }

    const tz = new URL(req.url).searchParams.get('tz')
    const result = await recomputeFuturePathGoal(guestId, goalId, { tz })
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status })
    return NextResponse.json(
      { trajectory: result.trajectory, reproduced: result.reproduced },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (err) {
    console.error('[api/learning/futurepath/[goalId]/trajectory POST]', err)
    return NextResponse.json({ error: 'The trajectory could not be recomputed. Try again.' }, { status: 500 })
  }
}
