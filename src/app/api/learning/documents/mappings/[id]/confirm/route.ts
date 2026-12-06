import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { guestIdSchema, assertLearningOwner, rateLimited } from '@/lib/learning/scope'
import { sameOrigin } from '@/lib/auth'
import { confirmDocumentMapping } from '@/lib/learning/document-mapping-service'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// POST /api/learning/documents/mappings/[id]/confirm — the OWNER confirms a
// suggested mapping. The confirmation is the learner's own recorded assertion
// (confirmedAt + the claimant student when signed in) — it is never a curator
// verification and never grants one. A stale mapping is refused: staleness is
// detected and persisted deterministically, and remapping with fresh evidence
// is the remedy.

const bodySchema = z.object({
  guestId: guestIdSchema,
})

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    if (!sameOrigin(req)) {
      return NextResponse.json({ error: 'Cross-origin request blocked' }, { status: 403 })
    }
    const { id } = await ctx.params
    let raw: unknown = null
    try {
      raw = await req.json()
    } catch {
      raw = null
    }
    const parsed = bodySchema.safeParse(raw ?? {})
    if (!parsed.success) {
      return NextResponse.json({ error: 'guestId is required.' }, { status: 400 })
    }
    const { guestId } = parsed.data
    const owner = await assertLearningOwner(guestId)
    if (!owner.ok) return NextResponse.json({ error: owner.error }, { status: owner.status })

    if (rateLimited(`mapping-confirm:${guestId}`, 30, 60_000)) {
      return NextResponse.json({ error: 'Too many mapping actions. Try again shortly.' }, { status: 429 })
    }

    const result = await confirmDocumentMapping(guestId, id, new Date())
    if (!result.ok) {
      if (result.code === 'NOT_FOUND') return NextResponse.json({ error: result.message }, { status: 404 })
      if (result.code === 'MAPPING_STALE') {
        return NextResponse.json({ error: result.message, staleReason: result.staleReason ?? null }, { status: 409 })
      }
      return NextResponse.json({ error: result.message }, { status: 409 })
    }
    return NextResponse.json({ mapping: result.mapping }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    console.error('[api/learning/documents/mappings/confirm POST]', err)
    return NextResponse.json({ error: 'The mapping could not be confirmed. Try again.' }, { status: 500 })
  }
}
