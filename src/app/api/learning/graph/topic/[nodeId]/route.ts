import { NextRequest, NextResponse } from 'next/server'
import { guestIdFromQuery, guestIdSchema, assertLearningOwner } from '@/lib/learning/scope'
import { buildTopicDetail, buildAcademicTopicDetail } from '@/lib/learning/graph-service'
import { resolveAcademicViewer } from '@/lib/academic-server'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// GET /api/learning/graph/topic/[nodeId] — evidence-backed detail for ONE topic
// in either catalogue. The node id's domain prefix selects the adapter:
//   exam:<exam>:<stage>:<subject>:<unit>:<topic>
//   academic:<course>:<semester>:<paper>:<unit>:<topic>
// Ids are parsed strictly server-side; anything well-formed but unknown (or a
// private academic course the viewer cannot see) is an honest 404. Only the
// owner's own records are ever read — no answer keys, no other learner's
// activity. Private learner data: always no-store.

export async function GET(req: NextRequest, ctx: { params: Promise<{ nodeId: string }> }) {
  try {
    const guestId = guestIdFromQuery(req)
    if (!guestId || !guestIdSchema.safeParse(guestId).success) {
      return NextResponse.json({ error: 'A valid guestId is required.' }, { status: 400 })
    }
    const owner = await assertLearningOwner(guestId)
    if (!owner.ok) return NextResponse.json({ error: owner.error }, { status: owner.status })

    const { nodeId: rawNodeId } = await ctx.params
    const nodeId = decodeURIComponent(rawNodeId)
    const tz = new URL(req.url).searchParams.get('tz')

    if (nodeId.startsWith('academic:')) {
      const viewer = await resolveAcademicViewer()
      const detail = await buildAcademicTopicDetail(guestId, nodeId, new Date(), viewer)
      if (!detail) {
        return NextResponse.json({ error: 'This topic does not exist in the curriculum.' }, { status: 404 })
      }
      return NextResponse.json({ detail }, { headers: { 'Cache-Control': 'no-store' } })
    }

    const detail = await buildTopicDetail(guestId, nodeId, new Date(), tz)
    if (!detail) {
      return NextResponse.json({ error: 'This topic does not exist in the curriculum.' }, { status: 404 })
    }
    return NextResponse.json({ detail }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    console.error('[api/learning/graph/topic]', err)
    return NextResponse.json({ error: 'The topic detail could not be loaded. Try again.' }, { status: 500 })
  }
}
