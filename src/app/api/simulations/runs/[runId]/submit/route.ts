import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { guestIdSchema, assertLearningOwner, rateLimited } from '@/lib/learning/scope'
import { sameOrigin } from '@/lib/auth'
import { submitRun } from '@/lib/simulation/service'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// POST /api/simulations/runs/[runId]/submit — finalize a run
// (SIMULATION-UNIVERSE-1). Server-authoritative deterministic evaluation over
// the recorded decisions; undecided points are honest SKIPPED gaps. Idempotent:
// a duplicate submit returns the stored outcome with duplicate:true. Completion
// releases the live-run slot (history accumulates).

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

    if (rateLimited(`sim-submit:${parsed.data.guestId}`, 20, 60_000)) {
      return NextResponse.json({ error: 'Too many submissions. Try again shortly.' }, { status: 429 })
    }

    const result = await submitRun(parsed.data.guestId, runId)
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status })
    return NextResponse.json(result.data, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    console.error('[api/simulations/runs/[runId]/submit POST]', err)
    return NextResponse.json({ error: 'Could not submit the run' }, { status: 500 })
  }
}
