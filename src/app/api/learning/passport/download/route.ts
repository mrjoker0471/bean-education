import { NextRequest, NextResponse } from 'next/server'
import { guestIdFromQuery, guestIdSchema, assertLearningOwner } from '@/lib/learning/scope'
import { getPassportArtifact } from '@/lib/learning/passport-service'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// GET /api/learning/passport/download — the portable bean-passport-v1 export.
//
// Owner-only (established learning ownership contract, no-store). Downloading
// is the learner's privacy right, exactly like the single-proof artifact and
// the account export — it is NOT a sharing action and creates no link, no
// consent state and no public surface of any kind.
//
// The artifact carries the frozen records, the whole-passport integrity hash,
// the pseudonymous passport learner reference, the documented offline
// integrity recipe (scoped honestly to integrity only), and the honest
// privacy flags. It never contains attempt records, answer keys, the
// internal learner identity, internal database ids, or the private
// account-export payload — and it never claims compliance with external
// standards it does not implement.

export async function GET(req: NextRequest) {
  try {
    const guestId = guestIdFromQuery(req)
    if (!guestId || !guestIdSchema.safeParse(guestId).success) {
      return NextResponse.json({ error: 'A valid guestId is required.' }, { status: 400 })
    }
    const owner = await assertLearningOwner(guestId)
    if (!owner.ok) return NextResponse.json({ error: owner.error }, { status: owner.status })

    const artifact = await getPassportArtifact(guestId, new Date())
    return NextResponse.json(artifact, {
      headers: {
        'Cache-Control': 'no-store',
        'Content-Disposition': 'attachment; filename="bean-passport-v1.json"',
      },
    })
  } catch (err) {
    console.error('[api/learning/passport/download]', err)
    return NextResponse.json({ error: 'The passport artifact could not be assembled. Try again.' }, { status: 500 })
  }
}
