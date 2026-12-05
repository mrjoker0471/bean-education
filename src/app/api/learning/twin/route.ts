import { NextRequest, NextResponse } from 'next/server'
import { guestIdFromQuery, guestIdSchema, assertLearningOwner } from '@/lib/learning/scope'
import { buildLearningTwin } from '@/lib/learning/twin-service'
import { resolveAcademicViewer } from '@/lib/academic-server'
import type { GraphDomain } from '@/lib/learning/graph-dto'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// GET /api/learning/twin — the learner's verified Learning Digital Twin.
//
// Recompute-then-read with an idempotent verified snapshot: the twin state is
// recomputed fresh from the learner's real persisted evidence through the
// EXISTING deterministic engines (recomputeTopicMastery /
// recomputeAcademicTopicMastery → the existing graph map → the twin
// classifier). An identical recomputation writes nothing; a genuinely changed
// source state records exactly one new verified version with a factual
// field-level diff of the previous verified state.
//
// The route NEVER accepts client-supplied mastery, scores, evidence quantities
// or ownership — every authoritative value is computed server-side from real
// records. Ownership follows the established learning contract: validated
// guestId + assertLearningOwner (fail-closed; unclaimed guests are bearers of
// their own opaque id; a signed-in foreign account is 403; unresolvable
// session state is 503). Academic course visibility follows the established
// ACADEMIC-CATALOG-1 rules (PRIVATE owner-only; ORG active members; PUBLIC
// when PUBLISHED) — an invisible course is indistinguishable from a
// nonexistent one (honest 404).
//
// Params: guestId (required), domain=EXAM|ACADEMIC (optional, default EXAM),
//         examSlug (exam domain), courseSlug (academic domain),
//         tz (optional IANA zone, forwarded to the graph for revision states).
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

    const result = await buildLearningTwin(
      guestId,
      { domain, examSlug: examSlugRaw, courseSlug: courseSlugRaw, tz: url.searchParams.get('tz') },
      new Date(),
      academicViewer,
    )
    if (!result) {
      return NextResponse.json({ error: 'This scope does not exist in the curriculum.' }, { status: 404 })
    }
    return NextResponse.json(result, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    console.error('[api/learning/twin]', err)
    return NextResponse.json({ error: 'The learning twin could not be computed. Try again.' }, { status: 500 })
  }
}
