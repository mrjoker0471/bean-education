import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { guestIdSchema, assertLearningOwner, rateLimited } from '@/lib/learning/scope'
import { sameOrigin } from '@/lib/auth'
import { remapDocumentMapping } from '@/lib/learning/document-mapping-service'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// POST /api/learning/documents/mappings/[id]/remap — the OWNER corrects a
// mapping (the designed remedy for staleness, and an explicit correction for a
// live one). Remapping is supersession, never mutation: a NEW mapping with
// fresh anchors (current document hash, freshly resolved target) and fresh
// evidence is created owner-confirmed and linked to the old row via
// supersedesMappingId; a LIVE old row is revoked (reason REMAPPED) in the same
// transaction; a STALE old row keeps its stale history. Nothing is silently
// reinterpreted.

const bodySchema = z.object({
  guestId: guestIdSchema,
  nodeId: z.string().min(8).max(200),
  evidenceKind: z.enum(['PAGE', 'SECTION', 'TOPIC_LABEL', 'DOCUMENT']),
  pages: z.array(z.number().int().min(1).max(10000)).max(40).optional(),
  locator: z.string().max(200).optional(),
  note: z.string().max(500).optional(),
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
      return NextResponse.json({ error: 'guestId, nodeId and evidenceKind are required.' }, { status: 400 })
    }
    const { guestId } = parsed.data
    const owner = await assertLearningOwner(guestId)
    if (!owner.ok) return NextResponse.json({ error: owner.error }, { status: owner.status })

    if (rateLimited(`mapping-remap:${guestId}`, 20, 60_000)) {
      return NextResponse.json({ error: 'Too many mapping actions. Try again shortly.' }, { status: 429 })
    }

    const result = await remapDocumentMapping(
      guestId,
      id,
      {
        nodeId: parsed.data.nodeId,
        evidenceKind: parsed.data.evidenceKind,
        pages: parsed.data.pages ?? null,
        locator: parsed.data.locator ?? null,
        note: parsed.data.note ?? null,
      },
      new Date(),
    )
    if (!result.ok) {
      if (result.code === 'NOT_FOUND') return NextResponse.json({ error: result.message }, { status: 404 })
      if (result.code === 'DUPLICATE_LIVE') return NextResponse.json({ error: result.message }, { status: 409 })
      if (result.code === 'REMAPPED_TARGET_INVALID') return NextResponse.json({ error: result.message }, { status: 422 })
      return NextResponse.json({ error: result.message }, { status: 409 })
    }
    return NextResponse.json({ mapping: result.mapping }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    console.error('[api/learning/documents/mappings/remap POST]', err)
    return NextResponse.json({ error: 'The mapping could not be remapped. Try again.' }, { status: 500 })
  }
}
