import { NextRequest, NextResponse } from 'next/server'
import { guestIdFromQuery, guestIdSchema, assertLearningOwner } from '@/lib/learning/scope'
import { buildProofArtifactFor } from '@/lib/learning/proof-service'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// GET /api/learning/proofs/[id]/artifact — the portable "bean-proof-v1" export.
//
// Owner-only (established learning ownership contract, no-store). The artifact
// carries the frozen claim, its integrity hash, a pseudonymous learner
// reference, the documented offline integrity recipe, and honest privacy
// flags. It never contains attempt records, answer keys or the internal
// learner identity — and it never claims compliance with external standards
// it does not implement.

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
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

    const result = await buildProofArtifactFor(guestId, id)
    if (!result.ok) {
      if (result.code === 'NOT_FOUND') {
        return NextResponse.json({ error: 'No such proof record.' }, { status: 404 })
      }
      return NextResponse.json({ error: result.message }, { status: 422 })
    }
    return NextResponse.json(result.artifact, {
      headers: {
        'Cache-Control': 'no-store',
        'Content-Disposition': 'attachment; filename="bean-proof.json"',
      },
    })
  } catch (err) {
    console.error('[api/learning/proofs/artifact]', err)
    return NextResponse.json({ error: 'The proof artifact could not be assembled. Try again.' }, { status: 500 })
  }
}
