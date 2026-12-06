import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { guestIdFromQuery, guestIdSchema, assertLearningOwner, rateLimited } from '@/lib/learning/scope'
import { sameOrigin } from '@/lib/auth'
import { createDocumentMapping, listDocumentMappings, listMappingsForDocument } from '@/lib/learning/document-mapping-service'
import { resolveAcademicViewer } from '@/lib/academic-server'
import type { GraphDomain } from '@/lib/learning/graph-dto'
import type { DocumentMappingEvidenceKind } from '@/lib/learning/document-mapping-dto'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// /api/learning/documents/mappings — the learner's verified document→curriculum
// mappings (RIISHE-PERSONAL-LEARNING-INTELLIGENCE-1).
//
// GET: the mappings for one curriculum scope, with deterministic staleness
//      finalization and the honest "concepts without mapped material" view.
//      The concept universe is the existing Knowledge Map tree — the same
//      source the graph, twin and proofs use. Private learner data: no-store.
//
// POST: an owner-proposed mapping. The creation IS the learner's own
//       assertion (recorded as OWNER_CONFIRMED with the confirming actor) —
//       it is never a curator verification. The route NEVER accepts a status,
//       verification or target resolution from the client: the target is
//       resolved server-side through the graph grammar and the catalogue.
//
// Ownership: validated guestId + assertLearningOwner (fail-closed 503;
// signed-in foreign claimant 403; unclaimed guests are bearers of their own
// opaque id). Cross-learner isolation is structural: every query is
// owner-scoped.

const SLUG_PATTERN = /^[a-z0-9][a-z0-9-_]{0,127}$/

const EVIDENCE_KINDS: DocumentMappingEvidenceKind[] = ['PAGE', 'SECTION', 'TOPIC_LABEL', 'DOCUMENT']

const createBodySchema = z.object({
  guestId: guestIdSchema,
  documentId: z.string().min(6).max(64),
  nodeId: z.string().min(8).max(200),
  evidenceKind: z.enum(['PAGE', 'SECTION', 'TOPIC_LABEL', 'DOCUMENT']),
  pages: z.array(z.number().int().min(1).max(10000)).max(40).optional(),
  locator: z.string().max(200).optional(),
  note: z.string().max(500).optional(),
})

export async function GET(req: NextRequest) {
  try {
    const guestId = guestIdFromQuery(req)
    if (!guestId || !guestIdSchema.safeParse(guestId).success) {
      return NextResponse.json({ error: 'A valid guestId is required.' }, { status: 400 })
    }
    const owner = await assertLearningOwner(guestId)
    if (!owner.ok) return NextResponse.json({ error: owner.error }, { status: owner.status })

    const url = new URL(req.url)
    const documentIdRaw = url.searchParams.get('documentId')
    if (documentIdRaw) {
      // Per-document mode (RIISHE workspace panel): every mapping of one owned
      // document, both domains. The document must belong to the caller —
      // another learner's documentId is an honest 404, never a leak.
      if (documentIdRaw.length < 6 || documentIdRaw.length > 64) {
        return NextResponse.json({ error: 'documentId has an invalid format.' }, { status: 400 })
      }
      const perDoc = await listMappingsForDocument(guestId, documentIdRaw, new Date())
      if (!perDoc.ok) {
        return NextResponse.json({ error: 'No such study material in your library.' }, { status: 404 })
      }
      return NextResponse.json(perDoc.response, { headers: { 'Cache-Control': 'no-store' } })
    }
    const domainRaw = (url.searchParams.get('domain') ?? 'EXAM').toUpperCase()
    if (domainRaw !== 'EXAM' && domainRaw !== 'ACADEMIC') {
      return NextResponse.json({ error: 'domain must be EXAM or ACADEMIC.' }, { status: 400 })
    }
    const domain = domainRaw as GraphDomain

    const examSlugRaw = url.searchParams.get('examSlug')
    if (examSlugRaw && !SLUG_PATTERN.test(examSlugRaw)) {
      return NextResponse.json({ error: 'examSlug has an invalid format.' }, { status: 400 })
    }
    const courseSlugRaw = url.searchParams.get('courseSlug')
    if (courseSlugRaw && !SLUG_PATTERN.test(courseSlugRaw)) {
      return NextResponse.json({ error: 'courseSlug has an invalid format.' }, { status: 400 })
    }

    const academicViewer = domain === 'ACADEMIC' ? await resolveAcademicViewer() : undefined

    const result = await listDocumentMappings(
      guestId,
      { domain, examSlug: examSlugRaw, courseSlug: courseSlugRaw, tz: url.searchParams.get('tz') },
      new Date(),
      academicViewer,
    )
    if (!result.ok) {
      return NextResponse.json({ error: 'This scope does not exist in the curriculum.' }, { status: 404 })
    }
    return NextResponse.json(result.response, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    console.error('[api/learning/documents/mappings GET]', err)
    return NextResponse.json({ error: 'The document mappings could not be loaded. Try again.' }, { status: 500 })
  }
}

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
    const parsed = createBodySchema.safeParse(raw ?? {})
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'guestId, documentId, nodeId and evidenceKind are required (evidence kind: PAGE, SECTION, TOPIC_LABEL or DOCUMENT).' },
        { status: 400 },
      )
    }
    const { guestId, documentId, nodeId, evidenceKind, pages, locator, note } = parsed.data
    if (!EVIDENCE_KINDS.includes(evidenceKind)) {
      return NextResponse.json({ error: 'evidenceKind must be PAGE, SECTION, TOPIC_LABEL or DOCUMENT.' }, { status: 400 })
    }
    const owner = await assertLearningOwner(guestId)
    if (!owner.ok) return NextResponse.json({ error: owner.error }, { status: owner.status })

    if (rateLimited(`mapping-create:${guestId}`, 20, 60_000)) {
      return NextResponse.json({ error: 'Too many mapping requests. Try again shortly.' }, { status: 429 })
    }

    const result = await createDocumentMapping(
      guestId,
      { documentId, nodeId, evidenceKind, pages: pages ?? null, locator: locator ?? null, note: note ?? null },
      new Date(),
    )
    if (!result.ok) {
      if (result.code === 'DOCUMENT_NOT_FOUND') {
        return NextResponse.json({ error: result.message }, { status: 404 })
      }
      if (result.code === 'NODE_NOT_FOUND' || result.code === 'NODE_NOT_TOPIC') {
        return NextResponse.json({ error: result.message }, { status: 404 })
      }
      if (result.code === 'DUPLICATE_LIVE') {
        return NextResponse.json({ error: result.message }, { status: 409 })
      }
      return NextResponse.json({ error: result.message }, { status: 422 })
    }
    return NextResponse.json({ mapping: result.mapping }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    console.error('[api/learning/documents/mappings POST]', err)
    return NextResponse.json({ error: 'The mapping could not be recorded. Try again.' }, { status: 500 })
  }
}
