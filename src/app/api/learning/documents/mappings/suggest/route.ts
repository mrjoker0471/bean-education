import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { guestIdSchema, assertLearningOwner, rateLimited } from '@/lib/learning/scope'
import { sameOrigin } from '@/lib/auth'
import { suggestDocumentMappings } from '@/lib/learning/document-mapping-service'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// POST /api/learning/documents/mappings/suggest — deterministic curriculum
// suggestions for ONE owned document (RIISHE-PERSONAL-LEARNING-INTELLIGENCE-1).
//
// Suggestions are produced deterministically from the analysis the RIISHE
// pipeline already generated (analysed topic labels matched against the real
// catalogue through the pure engine's scorer). NO new document processing and
// NO new LLM call happens here.
//
// The core invariant: a suggestion is NEVER a verified mapping. Every created
// row is SUGGESTED with origin RIISHE_SUGGESTION and an explicit unverified
// provenance note. No endpoint in this milestone can turn a suggestion into a
// confirmed or verified mapping except the explicit owner-confirm route and
// the role-gated curator-verify route.

const bodySchema = z.object({
  guestId: guestIdSchema,
  documentId: z.string().min(6).max(64),
  domain: z.enum(['EXAM', 'ACADEMIC']).optional(),
})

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
    const parsed = bodySchema.safeParse(raw ?? {})
    if (!parsed.success) {
      return NextResponse.json({ error: 'guestId and documentId are required.' }, { status: 400 })
    }
    const { guestId, documentId } = parsed.data
    const domain = parsed.data.domain ?? 'EXAM'
    const owner = await assertLearningOwner(guestId)
    if (!owner.ok) return NextResponse.json({ error: owner.error }, { status: owner.status })

    if (rateLimited(`mapping-suggest:${guestId}`, 10, 60_000)) {
      return NextResponse.json({ error: 'Too many suggestion requests. Try again shortly.' }, { status: 429 })
    }

    const result = await suggestDocumentMappings(guestId, documentId, domain, new Date())
    if (!result.ok) {
      if (result.code === 'DOCUMENT_NOT_FOUND') {
        return NextResponse.json({ error: result.message }, { status: 404 })
      }
      if (result.code === 'DOCUMENT_NOT_READY') {
        return NextResponse.json({ error: result.message }, { status: 409 })
      }
      return NextResponse.json({ error: result.message }, { status: 422 })
    }
    return NextResponse.json(result.response, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    console.error('[api/learning/documents/mappings/suggest POST]', err)
    return NextResponse.json({ error: 'Suggestions could not be produced. Try again.' }, { status: 500 })
  }
}
