import { NextRequest, NextResponse } from 'next/server'
import { listScenarioSummaries } from '@/lib/simulation/service'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// GET /api/simulations — Simulation Universe discovery list (SIMULATION-UNIVERSE-1).
// Content only: scenario cards with objectives count, decision count, rubric
// criteria labels and curriculum alignments resolved at read time (honest
// `resolved: false` when a catalogue node is unresolvable). No learner data,
// no decision content — decision prompts exist only inside owned runs.
export async function GET(_req: NextRequest) {
  try {
    const scenarios = await listScenarioSummaries()
    return NextResponse.json({ scenarios }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    console.error('[api/simulations GET]', err)
    return NextResponse.json({ error: 'Could not load the Simulation Universe' }, { status: 500 })
  }
}
