import { NextRequest, NextResponse } from 'next/server'
import { guestIdFromQuery, guestIdSchema, assertLearningOwner } from '@/lib/learning/scope'
import { buildKnowledgeMap } from '@/lib/learning/graph-service'
import { resolveAcademicViewer } from '@/lib/academic-server'
import type { GraphDomain } from '@/lib/learning/graph-dto'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// GET /api/learning/graph — the learner's Learning Intelligence Graph.
//
// Read-only. Everything returned is derived from records the owner already has:
// the real curriculum catalogues joined to the existing evidence tables
// (TopicMastery for the exam domain, AcademicTopicMastery for the academic
// domain). The route never recomputes mastery, never writes, and never accepts
// client-supplied scores or ownership. Ownership follows the established
// learning contract: validated guestId + assertLearningOwner (fail-closed;
// unclaimed guests are bearers of their own opaque id; a signed-in foreign
// account is 403). Academic course visibility follows the established
// ACADEMIC-CATALOG-1 rules (PRIVATE owner-only; ORG active members; PUBLIC when
// PUBLISHED) — a private course of another learner is indistinguishable from a
// nonexistent one.
//
// Params: guestId (required), domain=EXAM|ACADEMIC (optional, default EXAM),
//         examSlug (exam domain), courseSlug (academic domain),
//         tz (optional IANA zone for revision due-states).
//
// Private learner data: always no-store.

const SLUG_PATTERN = /^[a-z0-9][a-z0-9-_]{0,127}$/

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
    if (examSlugRaw && !SLUG_PATTERN.test(examSlugRaw)) {
      return NextResponse.json({ error: 'examSlug has an invalid format.' }, { status: 400 })
    }
    const courseSlugRaw = url.searchParams.get('courseSlug')
    if (courseSlugRaw && !SLUG_PATTERN.test(courseSlugRaw)) {
      return NextResponse.json({ error: 'courseSlug has an invalid format.' }, { status: 400 })
    }

    const academicViewer = domain === 'ACADEMIC' ? await resolveAcademicViewer() : undefined

    const map = await buildKnowledgeMap(
      guestId,
      { domain, examSlug: examSlugRaw, courseSlug: courseSlugRaw, tz: url.searchParams.get('tz') },
      new Date(),
      academicViewer,
    )
    return NextResponse.json({ map }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    console.error('[api/learning/graph]', err)
    return NextResponse.json({ error: 'The knowledge map could not be loaded. Try again.' }, { status: 500 })
  }
}
