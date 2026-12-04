import { NextRequest, NextResponse } from 'next/server'
import { guestIdFromQuery, guestIdSchema, assertLearningOwner } from '@/lib/learning/scope'
import { buildKnowledgeMap } from '@/lib/learning/graph-service'
import type { GraphDomain } from '@/lib/learning/graph-dto'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// GET /api/learning/graph — the learner's Learning Intelligence Graph.
//
// Read-only. Everything returned is derived from records the owner already has:
// the real exam catalogue joined to the existing Phase 3B evidence tables. The
// route never recomputes mastery, never writes, and never accepts client-supplied
// scores or ownership. Ownership follows the established learning contract:
// validated guestId + assertLearningOwner (fail-closed; unclaimed guests are
// bearers of their own opaque id; a signed-in foreign account is 403).
//
// Params: guestId (required), domain=EXAM|ACADEMIC (optional, default EXAM),
//         examSlug (optional slug — unknown slugs yield an honest empty map, not an error),
//         tz (optional IANA zone for revision due-states).
//
// Private learner data: always no-store.

const EXAM_SLUG_PATTERN = /^[a-z0-9][a-z0-9-_]{0,127}$/

export async function GET(req: NextRequest) {
  try {
    const guestId = guestIdFromQuery(req)
    if (!guestId || !guestIdSchema.safeParse(guestId).success) {
      return NextResponse.json({ error: 'A valid guestId is required.' }, { status: 400 })
    }
    const owner = await assertLearningOwner(guestId)
    if (!owner.ok) return NextResponse.json({ error: owner.error }, { status: owner.status })

    const url = new URL(req.url)
    const domainRaw = (url.searchParams.get('domain') ?? 'EXAM').toUpperCase()
    if (domainRaw !== 'EXAM' && domainRaw !== 'ACADEMIC') {
      return NextResponse.json({ error: 'domain must be EXAM or ACADEMIC.' }, { status: 400 })
    }
    const domain = domainRaw as GraphDomain

    const examSlugRaw = url.searchParams.get('examSlug')
    if (examSlugRaw && !EXAM_SLUG_PATTERN.test(examSlugRaw)) {
      return NextResponse.json({ error: 'examSlug has an invalid format.' }, { status: 400 })
    }

    const map = await buildKnowledgeMap(guestId, {
      domain,
      examSlug: examSlugRaw,
      tz: url.searchParams.get('tz'),
    })
    return NextResponse.json({ map }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    console.error('[api/learning/graph]', err)
    return NextResponse.json({ error: 'The knowledge map could not be loaded. Try again.' }, { status: 500 })
  }
}
