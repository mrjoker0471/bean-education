import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { guestIdSchema, assertLearningOwner, rateLimited } from '@/lib/learning/scope'
import { sameOrigin } from '@/lib/auth'
import { beginRun } from '@/lib/simulation/service'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// POST /api/simulations/[scenarioId]/runs — begin or resume a run
// (SIMULATION-UNIVERSE-1). One IN_PROGRESS run per (owner, scenario): a live
// run is resumed with its recorded decisions intact, never stacked. The
// response carries the sanitized run state (next undecided decision point —
// options with ids and labels only; tiers/feedback/consequences stay
// server-side until each choice is committed).
//
// Ownership: validated guestId + assertLearningOwner (fail-closed 503; signed-in
// foreign claimant 403; unclaimed guests are bearers of their own opaque id).

const bodySchema = z.object({ guestId: guestIdSchema })

export async function POST(req: NextRequest, { params }: { params: Promise<{ scenarioId: string }> }) {
  try {
    if (!sameOrigin(req)) {
      return NextResponse.json({ error: 'Cross-origin request blocked' }, { status: 403 })
    }
    const { scenarioId } = await params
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

    if (rateLimited(`sim-run-start:${parsed.data.guestId}`, 10, 3600_000)) {
      return NextResponse.json({ error: 'Too many scenario starts. Try again shortly.' }, { status: 429 })
    }

    const result = await beginRun(parsed.data.guestId, scenarioId)
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status })
    return NextResponse.json(result.data, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    console.error('[api/simulations/[scenarioId]/runs POST]', err)
    return NextResponse.json({ error: 'Could not start the scenario run' }, { status: 500 })
  }
}
