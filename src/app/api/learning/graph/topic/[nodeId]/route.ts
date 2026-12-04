import { NextRequest, NextResponse } from 'next/server'
import { guestIdFromQuery, guestIdSchema, assertLearningOwner } from '@/lib/learning/scope'
import { buildTopicDetail } from '@/lib/learning/graph-service'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// GET /api/learning/graph/topic/[nodeId] — evidence-backed detail for ONE topic.
//
// nodeId is the domain-qualified graph node id (`exam:<exam>:<stage>:<subject>:
// <unit>:<topic>`). It is parsed strictly server-side; anything well-formed but
// unknown is an honest 404. Only the owner's own records are ever read — no
// answer keys, no other learner's activity. Private learner data: always no-store.

export async function GET(req: NextRequest, ctx: { params: Promise<{ nodeId: string }> }) {
  try {
    const guestId = guestIdFromQuery(req)
    if (!guestId || !guestIdSchema.safeParse(guestId).success) {
      return NextResponse.json({ error: 'A valid guestId is required.' }, { status: 400 })
    }
    const owner = await assertLearningOwner(guestId)
    if (!owner.ok) return NextResponse.json({ error: owner.error }, { status: owner.status })

    const { nodeId } = await ctx.params
    const tz = new URL(req.url).searchParams.get('tz')
    const detail = await buildTopicDetail(guestId, decodeURIComponent(nodeId), new Date(), tz)
    if (!detail) {
      return NextResponse.json({ error: 'This topic does not exist in the curriculum.' }, { status: 404 })
    }
    return NextResponse.json({ detail }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    console.error('[api/learning/graph/topic]', err)
    return NextResponse.json({ error: 'The topic detail could not be loaded. Try again.' }, { status: 500 })
  }
}
