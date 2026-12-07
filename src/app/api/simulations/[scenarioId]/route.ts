import { NextRequest, NextResponse } from 'next/server'
import { getScenarioDetail } from '@/lib/simulation/service'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// GET /api/simulations/[scenarioId] — scenario detail (SIMULATION-UNIVERSE-1).
// Transparent assessment criteria: full objectives and the published rubric
// (criteria + descriptions) are shown BEFORE the learner starts. Decision
// point prompts, options, tiers, feedback and consequences are NOT part of
// this payload — they exist only inside owned runs, revealed progressively.
export async function GET(_req: NextRequest, { params }: { params: Promise<{ scenarioId: string }> }) {
  try {
    const { scenarioId } = await params
    const detail = await getScenarioDetail(scenarioId)
    if (!detail) return NextResponse.json({ error: 'Scenario not found' }, { status: 404 })
    return NextResponse.json(detail, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    console.error('[api/simulations/[scenarioId] GET]', err)
    return NextResponse.json({ error: 'Could not load the scenario' }, { status: 500 })
  }
}
