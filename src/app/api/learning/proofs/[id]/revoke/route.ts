import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { guestIdFromQuery, guestIdSchema, assertLearningOwner, rateLimited } from '@/lib/learning/scope'
import { sameOrigin } from '@/lib/auth'
import { revokeLearningProof } from '@/lib/learning/proof-service'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// POST /api/learning/proofs/[id]/revoke — learner revocation.
//
// Lifecycle only: the frozen claim and its integrity hash are never rewritten.
// Revoking a proof immediately changes what any verification link reports
// (status REVOKED — detected, not hidden). Only the owner can revoke; only an
// ACTIVE proof can be revoked (revoking a superseded/revoked record is an
// honest 409, not a silent no-op).

const revokeBodySchema = z.object({})

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    if (!sameOrigin(req)) {
      return NextResponse.json({ error: 'Cross-origin request blocked' }, { status: 403 })
    }
    const guestId = guestIdFromQuery(req)
    if (!guestId || !guestIdSchema.safeParse(guestId).success) {
      return NextResponse.json({ error: 'A valid guestId is required.' }, { status: 400 })
    }
    const owner = await assertLearningOwner(guestId)
    if (!owner.ok) return NextResponse.json({ error: owner.error }, { status: owner.status })

    const { id } = await ctx.params
    if (!id || !guestIdSchema.safeParse(id).success) {
      return NextResponse.json({ error: 'A valid proof id is required.' }, { status: 400 })
    }

    if (rateLimited(`proof-revoke:${guestId}`, 30, 60_000)) {
      return NextResponse.json({ error: 'Too many proof updates. Try again shortly.' }, { status: 429 })
    }

    let raw: unknown = null
    try {
      raw = await req.json()
    } catch {
      raw = null
    }
    const parsed = revokeBodySchema.safeParse(raw ?? {})
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
    }

    const result = await revokeLearningProof(guestId, id, new Date())
    if (!result.ok) {
      if (result.code === 'NOT_FOUND') {
        return NextResponse.json({ error: 'No such proof record.' }, { status: 404 })
      }
      return NextResponse.json({ error: result.message }, { status: 409 })
    }
    return NextResponse.json({ proof: result.proof }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    console.error('[api/learning/proofs/revoke]', err)
    return NextResponse.json({ error: 'The proof could not be revoked. Try again.' }, { status: 500 })
  }
}
