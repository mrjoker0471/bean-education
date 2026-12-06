import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { requireStudent, sameOrigin } from '@/lib/auth'
import { isAcademicModerator } from '@/lib/academic'
import { rateLimited } from '@/lib/learning/scope'
import { verifyDocumentMapping } from '@/lib/learning/document-mapping-service'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// POST /api/learning/documents/mappings/[id]/verify — CURATOR verification
// under the EXISTING permission model (session student with role PYQ_CURATOR
// or ADMIN, per src/lib/academic isAcademicModerator). Verification is a
// separate recorded act: verifiedAt + the curator's student id are stored for
// accountability; it is never derivable from an owner confirmation.
//
// The curator is not the owner: this route takes NO guestId and looks the
// mapping up by id. It never returns document bytes or any document content —
// only mapping facts. A learner without the curator role gets an honest 403;
// no guest session can ever verify.

const bodySchema = z.object({
  mappingId: z.string().optional(), // accepted for client symmetry; the path id is authoritative
})

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    if (!sameOrigin(req)) {
      return NextResponse.json({ error: 'Cross-origin request blocked' }, { status: 403 })
    }
    const student = await requireStudent()
    if (!student) {
      return NextResponse.json({ error: 'Sign in as a BEAN curator to verify mappings.' }, { status: 401 })
    }
    if (!isAcademicModerator(student.role)) {
      return NextResponse.json({ error: 'Only an authorized curator can verify mappings.' }, { status: 403 })
    }
    const { id } = await ctx.params
    let raw: unknown = null
    try {
      raw = await req.json()
    } catch {
      raw = null
    }
    bodySchema.safeParse(raw ?? {})

    if (rateLimited(`mapping-verify:${student.id}`, 30, 60_000)) {
      return NextResponse.json({ error: 'Too many verification requests. Try again shortly.' }, { status: 429 })
    }

    const result = await verifyDocumentMapping(student.id, id, new Date())
    if (!result.ok) {
      if (result.code === 'NOT_FOUND') return NextResponse.json({ error: result.message }, { status: 404 })
      if (result.code === 'MAPPING_STALE') {
        return NextResponse.json({ error: result.message, staleReason: result.staleReason ?? null }, { status: 409 })
      }
      return NextResponse.json({ error: result.message }, { status: 409 })
    }
    return NextResponse.json({ mapping: result.mapping }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    console.error('[api/learning/documents/mappings/verify POST]', err)
    return NextResponse.json({ error: 'The mapping could not be verified. Try again.' }, { status: 500 })
  }
}
