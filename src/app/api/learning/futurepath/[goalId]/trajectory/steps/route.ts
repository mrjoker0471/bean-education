import { NextRequest, NextResponse } from 'next/server'
import { guestIdFromQuery, guestIdSchema, assertLearningOwner, rateLimited } from '@/lib/learning/scope'
import { sameOrigin } from '@/lib/auth'
import { applyFuturePathStepControl } from '@/lib/learning/futurepath-service'
import { futurePathStepControlSchema } from '@/lib/learning/futurepath-dto'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// PATCH /api/learning/futurepath/[goalId]/trajectory/steps — one learner step
// control (DISMISS | RESTORE | MOVE). Controls are carried through every
// recomputation; each change produces a new version whose factual change
// summary names the learner action. Reordering stays WITHIN the evidence stage
// so the dependency discipline stays visible and honest. Returns the resulting
// trajectory (with its version, fingerprint and change summary).

type RouteParams = { params: Promise<{ goalId: string }> }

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

    if (rateLimited(`futurepath-step:${guestId}`, 40, 60_000)) {
      return NextResponse.json({ error: 'Too many changes in a short time. Try again in a moment.' }, { status: 429 })
    }

    const body: unknown = await req.json()
    const parsed = futurePathStepControlSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid step control payload.' }, { status: 400 })
    }
    const data = parsed.data

    const tz = new URL(req.url).searchParams.get('tz')
    const result = await applyFuturePathStepControl(guestId, goalId, data.action, data.stepKey, data.position ?? null, { tz })
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status })
    return NextResponse.json({ trajectory: result.trajectory }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    console.error('[api/learning/futurepath/[goalId]/trajectory/steps PATCH]', err)
    return NextResponse.json({ error: 'The step could not be changed. Try again.' }, { status: 500 })
  }
}
