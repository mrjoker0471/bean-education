import { NextRequest, NextResponse } from 'next/server'
import { guestIdSchema, assertLearningOwner } from '@/lib/learning/scope'
import { listRuns } from '@/lib/simulation/service'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// GET /api/simulations/runs — the owner's scenario run history
// (SIMULATION-UNIVERSE-1). Bounded page (take ≤ 20) with an honest truncation
// flag. Private learner data: ownership check + no-store.
export async function GET(req: NextRequest) {
  try {
    const guestId = new URL(req.url).searchParams.get('guestId')
    if (!guestId || !guestIdSchema.safeParse(guestId).success) {
      return NextResponse.json({ error: 'A valid guestId is required.' }, { status: 400 })
    }
    const owner = await assertLearningOwner(guestId)
    if (!owner.ok) return NextResponse.json({ error: owner.error }, { status: owner.status })

    const result = await listRuns(guestId)
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status })
    return NextResponse.json(result.data, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    console.error('[api/simulations/runs GET]', err)
    return NextResponse.json({ error: 'Could not load run history' }, { status: 500 })
  }
}
