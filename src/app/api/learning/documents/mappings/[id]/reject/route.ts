import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { guestIdSchema, assertLearningOwner, rateLimited } from '@/lib/learning/scope'
import { sameOrigin } from '@/lib/auth'
import { rejectDocumentMapping } from '@/lib/learning/document-mapping-service'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// POST /api/learning/documents/mappings/[id]/reject — the OWNER declines a
// suggestion. Rejection is terminal and keeps its history (rejectedAt +
// optional reason); the pair is never re-suggested automatically. A confirmed
// or verified mapping is withdrawn by revoking, not by rejecting.

const bodySchema = z.object({
  guestId: guestIdSchema,
  reason: z.string().max(500).optional(),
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

    if (rateLimited(`mapping-reject:${guestId}`, 30, 60_000)) {
      return NextResponse.json({ error: 'Too many mapping actions. Try again shortly.' }, { status: 429 })
    }

    const result = await rejectDocumentMapping(guestId, id, parsed.data.reason ?? null, new Date())
    if (!result.ok) {
      if (result.code === 'NOT_FOUND') return NextResponse.json({ error: result.message }, { status: 404 })
      return NextResponse.json({ error: result.message }, { status: 409 })
    }
    return NextResponse.json({ mapping: result.mapping }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    console.error('[api/learning/documents/mappings/reject POST]', err)
    return NextResponse.json({ error: 'The suggestion could not be rejected. Try again.' }, { status: 500 })
  }
}
