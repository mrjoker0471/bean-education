import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { guestIdSchema, assertLearningOwner, rateLimited } from '@/lib/learning/scope'
import { sameOrigin } from '@/lib/auth'
import { getRunState, recordDecision } from '@/lib/simulation/service'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// /api/simulations/runs/[runId] — sanitized run state + decision commits
// (SIMULATION-UNIVERSE-1).
//
// GET: the runner's state — next undecided decision point with options carrying
//      ids and labels ONLY. Rubric tiers, per-option feedback and consequences
//      never appear here: they are revealed for the chosen option only, after
//      the commit, and in full only after completion.
//
// PATCH: record one committed choice. Strict sequence (the decision must be the
//      next undecided point — a racing/stale write gets 409 + expectedDecisionId),
//      idempotent replay of the identical choice, committed decisions immutable.
//      Per-owner rate limit; sameOrigin CSRF; ownership fail-closed.

const guestIdQuerySchema = z.string().min(8).max(64)

const patchBodySchema = z.object({
  guestId: guestIdSchema,
  decisionId: z.string().min(1).max(64),
  optionId: z.string().min(1).max(64),
})

export async function GET(req: NextRequest, { params }: { params: Promise<{ runId: string }> }) {
  try {
    const { runId } = await params
    const guestId = new URL(req.url).searchParams.get('guestId')
    if (!guestId || !guestIdQuerySchema.safeParse(guestId).success) {
      return NextResponse.json({ error: 'A valid guestId is required.' }, { status: 400 })
    }
    const owner = await assertLearningOwner(guestId)
    if (!owner.ok) return NextResponse.json({ error: owner.error }, { status: owner.status })

    const result = await getRunState(guestId, runId)
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status })
    return NextResponse.json(result.data, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    console.error('[api/simulations/runs/[runId] GET]', err)
    return NextResponse.json({ error: 'Could not load the run' }, { status: 500 })
  }
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ runId: string }> }) {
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
    const parsed = patchBodySchema.safeParse(raw ?? {})
    if (!parsed.success) {
      return NextResponse.json({ error: 'guestId, decisionId and optionId are required.' }, { status: 400 })
    }
    const { guestId, decisionId, optionId } = parsed.data
    const owner = await assertLearningOwner(guestId)
    if (!owner.ok) return NextResponse.json({ error: owner.error }, { status: owner.status })

    if (rateLimited(`sim-decision:${guestId}`, 60, 60_000)) {
      return NextResponse.json({ error: 'Too many decisions recorded. Try again shortly.' }, { status: 429 })
    }

    const result = await recordDecision(guestId, runId, decisionId, optionId)
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, ...(result.expectedDecisionId ? { expectedDecisionId: result.expectedDecisionId } : {}) },
        { status: result.status, headers: { 'Cache-Control': 'no-store' } },
      )
    }
    return NextResponse.json(result.data, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    console.error('[api/simulations/runs/[runId] PATCH]', err)
    return NextResponse.json({ error: 'Could not record the decision' }, { status: 500 })
  }
}
