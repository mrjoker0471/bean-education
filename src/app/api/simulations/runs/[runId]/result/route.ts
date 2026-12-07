import { NextRequest, NextResponse } from 'next/server'
import { guestIdSchema, assertLearningOwner } from '@/lib/learning/scope'
import { getRunResult } from '@/lib/simulation/service'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// GET /api/simulations/runs/[runId]/result — completion-gated outcome review
// (SIMULATION-UNIVERSE-1). Full rubric reveal (chosen option, tier, feedback,
// consequence, model-band reference per decision), criteria roll-ups, honest
// decision-quality label and the explicit non-mastery disclosure. Available
// only after submission — an in-progress run gets a redirect-style 409.
export async function GET(req: NextRequest, { params }: { params: Promise<{ runId: string }> }) {
  try {
    const { runId } = await params
    const guestId = new URL(req.url).searchParams.get('guestId')
    if (!guestId || !guestIdSchema.safeParse(guestId).success) {
      return NextResponse.json({ error: 'A valid guestId is required.' }, { status: 400 })
    }
    const owner = await assertLearningOwner(guestId)
    if (!owner.ok) return NextResponse.json({ error: owner.error }, { status: owner.status })

    const result = await getRunResult(guestId, runId)
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status })
    return NextResponse.json(result.data, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    console.error('[api/simulations/runs/[runId]/result GET]', err)
    return NextResponse.json({ error: 'Could not load the outcome' }, { status: 500 })
  }
}
