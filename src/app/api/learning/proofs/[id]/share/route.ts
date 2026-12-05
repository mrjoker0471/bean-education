import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { guestIdFromQuery, guestIdSchema, assertLearningOwner, rateLimited } from '@/lib/learning/scope'
import { sameOrigin } from '@/lib/auth'
import { setProofSharing } from '@/lib/learning/proof-service'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// POST /api/learning/proofs/[id]/share — explicit learner sharing consent.
//
// enable=true  → creates (or rotates) the verification link. The response
//                carries the full verification URL exactly once; the issuer
//                stores only the SHA-256 hash of the secret code. Rotating
//                immediately kills any previously issued link.
// enable=false → withdraws consent; the link stops working immediately.
//
// Proofs are PRIVATE BY DEFAULT: without this explicit consent no
// verification link exists at all, and no public profile or searchable
// directory exists anywhere. The verification link reveals only claim facts
// and evidence numbers — never attempts, never answers, never identities.

const shareBodySchema = z.object({ enable: z.boolean() })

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

    if (rateLimited(`proof-share:${guestId}`, 30, 60_000)) {
      return NextResponse.json({ error: 'Too many sharing updates. Try again shortly.' }, { status: 429 })
    }

    let raw: unknown = null
    try {
      raw = await req.json()
    } catch {
      raw = null
    }
    const parsed = shareBodySchema.safeParse(raw ?? {})
    if (!parsed.success) {
      return NextResponse.json({ error: 'enable (boolean) is required.' }, { status: 400 })
    }

    const result = await setProofSharing(guestId, id, parsed.data.enable, new Date())
    if (!result.ok) {
      if (result.code === 'NOT_FOUND') {
        return NextResponse.json({ error: 'No such proof record.' }, { status: 404 })
      }
      return NextResponse.json({ error: result.message }, { status: 409 })
    }
    return NextResponse.json(
      { proof: result.proof, verificationUrl: result.verificationUrl ?? null },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (err) {
    console.error('[api/learning/proofs/share]', err)
    return NextResponse.json({ error: 'Sharing could not be updated. Try again.' }, { status: 500 })
  }
}
