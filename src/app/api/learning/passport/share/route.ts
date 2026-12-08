import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { guestIdSchema, assertLearningOwner, rateLimited } from '@/lib/learning/scope'
import { sameOrigin } from '@/lib/auth'
import { setPassportSharing } from '@/lib/learning/passport-service'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// POST /api/learning/passport/share — explicit learner sharing consent for the
// passport's online verification path.
//
// enable=true  → creates (or rotates) the verification code. The response
//                carries the verification URL exactly ONCE; BEAN stores only
//                the SHA-256 hash of the secret code. Rotating immediately
//                kills any previously issued link.
// enable=false → withdraws consent; the code stops working immediately.
//
// The passport is PRIVATE BY DEFAULT: downloading it never creates a link.
// Without this explicit consent no verification path exists at all, and no
// public profile or searchable directory exists anywhere. The verification
// reveals only current record facts for this learner's passport — never
// attempts, answers, identities or unrelated records.

const shareBodySchema = z.object({ guestId: guestIdSchema, enable: z.boolean() })

export async function POST(req: NextRequest) {
  try {
    if (!sameOrigin(req)) {
      return NextResponse.json({ error: 'Cross-origin request blocked' }, { status: 403 })
    }
    let raw: unknown = null
    try {
      raw = await req.json()
    } catch {
      raw = null
    }
    const parsed = shareBodySchema.safeParse(raw ?? {})
    if (!parsed.success) {
      return NextResponse.json({ error: 'A valid guestId and enable (boolean) are required.' }, { status: 400 })
    }
    const { guestId, enable } = parsed.data
    const owner = await assertLearningOwner(guestId)
    if (!owner.ok) return NextResponse.json({ error: owner.error }, { status: owner.status })

    if (rateLimited(`passport-share:${guestId}`, 20, 60_000)) {
      return NextResponse.json({ error: 'Too many passport updates. Try again shortly.' }, { status: 429 })
    }

    const result = await setPassportSharing(guestId, enable, new Date())
    if (!result.ok) {
      return NextResponse.json({ error: result.message }, { status: 500 })
    }
    return NextResponse.json(
      { shared: result.shared, sharedAt: result.sharedAt, verificationUrl: result.verificationUrl },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (err) {
    console.error('[api/learning/passport/share POST]', err)
    return NextResponse.json({ error: 'The sharing state could not be updated. Try again.' }, { status: 500 })
  }
}
