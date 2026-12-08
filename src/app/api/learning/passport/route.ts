import { NextRequest, NextResponse } from 'next/server'
import { guestIdFromQuery, guestIdSchema, assertLearningOwner } from '@/lib/learning/scope'
import { getPassportOwnerView } from '@/lib/learning/passport-service'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// GET /api/learning/passport — the learner's portable learning passport view.
//
// Owner-only (the established learning ownership contract, no-store). The
// response carries the versioned bean-passport-v1 artifact (assembled
// deterministically from EXISTING proof claims and currently-valid
// institution credentials — never from the private account export), the
// honest per-record explanation (why each record qualifies, what was
// excluded and why), and the share state without any secret.
//
// Generation NEVER creates a share link or any shareable surface: the
// passport is private by default; only the explicit share action (a separate
// endpoint) creates the consent-gated verification path.
//
// The assembly recomputes mastery through the EXISTING deterministic engines
// (the same recompute-then-read contract as the graph/twin/proof lists) —
// a stale proof whose demonstrated band no longer holds is excluded with the
// honest reason, never presented as an achievement.

export async function GET(req: NextRequest) {
  try {
    const guestId = guestIdFromQuery(req)
    if (!guestId || !guestIdSchema.safeParse(guestId).success) {
      return NextResponse.json({ error: 'A valid guestId is required.' }, { status: 400 })
    }
    const owner = await assertLearningOwner(guestId)
    if (!owner.ok) return NextResponse.json({ error: owner.error }, { status: owner.status })

    const view = await getPassportOwnerView(guestId, new Date())
    return NextResponse.json(view, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    console.error('[api/learning/passport GET]', err)
    return NextResponse.json({ error: 'The passport could not be assembled. Try again.' }, { status: 500 })
  }
}
