import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { guestIdSchema, assertLearningOwner, rateLimited } from '@/lib/learning/scope'
import { sameOrigin } from '@/lib/auth'
import { abandonRun } from '@/lib/simulation/service'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// POST /api/simulations/runs/[runId]/abandon — explicit abandon
// (SIMULATION-UNIVERSE-1). Scenarios are deliberately untimed: there is no
// auto-timeout and no auto-abandon — a run ends by submission or by this
// explicit owner action, which releases the live-run slot.

const bodySchema = z.object({ guestId: guestIdSchema })

export async function POST(req: NextRequest, { params }: { params: Promise<{ runId: string }> }) {
  try {
    if (!sameOrigin(req)) {
      return NextResponse.json({ error: 'Cross-origin request blocked' }, { status: 403 })
    }
    const { runId } = await params
    let raw: unknown = null
    try {
      raw = await req.json()
    } catch {
      raw = null
    }
    const parsed = bodySchema.safeParse(raw ?? {})
    if (!parsed.success) {
      return NextResponse.json({ error: 'A valid guestId is required.' }, { status: 400 })
    }
    const owner = await assertLearningOwner(parsed.data.guestId)
    if (!owner.ok) return NextResponse.json({ error: owner.error }, { status: owner.status })

    if (rateLimited(`sim-abandon:${parsed.data.guestId}`, 20, 60_000)) {
      return NextResponse.json({ error: 'Too many requests. Try again shortly.' }, { status: 429 })
    }

    const result = await abandonRun(parsed.data.guestId, runId)
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status })
    return NextResponse.json(result.data, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    console.error('[api/simulations/runs/[runId]/abandon POST]', err)
    return NextResponse.json({ error: 'Could not abandon the run' }, { status: 500 })
  }
}
