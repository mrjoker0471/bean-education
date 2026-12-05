import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { guestIdFromQuery, guestIdSchema, assertLearningOwner, rateLimited } from '@/lib/learning/scope'
import { sameOrigin } from '@/lib/auth'
import { listLearningProofs, issueLearningProof } from '@/lib/learning/proof-service'
import { resolveAcademicViewer } from '@/lib/academic-server'
import type { GraphDomain } from '@/lib/learning/graph-dto'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// /api/learning/proofs — the learner's evidence-backed proof records.
//
// GET: the learner's proofs for one scope + fresh per-topic eligibility
//      (recompute-then-read through the EXISTING deterministic engines — the
//      same contract as the graph/twin reads). Private learner data: no-store.
//
// POST: issue (or re-issue) one proof. The eligibility decision is made
//       ENTIRELY server-side by the documented deterministic rule over the
//       existing mastery engines' output — the route NEVER accepts mastery,
//       scores, evidence quantities or an eligibility verdict from the client.
//       Deterministic refusals are honest and specific (422 with the missing
//       requirements; 409 for an identical already-active claim).
//
// Ownership: validated guestId + assertLearningOwner (fail-closed 503; signed-in
// foreign claimant 403; unclaimed guests are bearers of their own opaque id).
// Academic course visibility follows the established rules — an invisible
// course is an honest 404.

const SLUG_PATTERN = /^[a-z0-9][a-z0-9-_]{0,127}$/

const issueBodySchema = z.object({
  domain: z.enum(['EXAM', 'ACADEMIC']),
  nodeId: z.string().min(8).max(200),
  kind: z.string().min(1).max(64),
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

    const result = await listLearningProofs(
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
    console.error('[api/learning/proofs GET]', err)
    return NextResponse.json({ error: 'The proof records could not be loaded. Try again.' }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  try {
    if (!sameOrigin(req)) {
      return NextResponse.json({ error: 'Cross-origin request blocked' }, { status: 403 })
    }
    const guestId = guestIdFromQuery(req)
    if (!guestId || !guestIdSchema.safeParse(guestId).success) {
      return NextResponse.json({ error: 'A valid guestId is required.' }, { status: 400 })
    }
    const owner = await assertLearningOwner(guestId)
    if (!owner.ok) return NextResponse.json({ error: owner.error }, { status: owner.status })

    if (rateLimited(`proof-issue:${guestId}`, 20, 60_000)) {
      return NextResponse.json({ error: 'Too many proof requests. Try again shortly.' }, { status: 429 })
    }

    let raw: unknown = null
    try {
      raw = await req.json()
    } catch {
      raw = null
    }
    const parsed = issueBodySchema.safeParse(raw ?? {})
    if (!parsed.success) {
      return NextResponse.json({ error: 'domain, nodeId and kind are required.' }, { status: 400 })
    }
    const { domain, nodeId, kind } = parsed.data

    const academicViewer = domain === 'ACADEMIC' ? await resolveAcademicViewer() : undefined

    const result = await issueLearningProof(guestId, { domain, nodeId, kind: kind as never }, new Date(), academicViewer)
    if (!result.ok) {
      if (result.code === 'SCOPE_NOT_FOUND' || result.code === 'NODE_NOT_FOUND') {
        return NextResponse.json({ error: 'This node does not exist in the curriculum.' }, { status: 404 })
      }
      if (result.code === 'IDENTICAL_ACTIVE') {
        return NextResponse.json(
          { error: 'An identical proof is already active for this topic — recomputing produced the same claim, so nothing new was issued.', activeProofId: result.activeProofId ?? null },
          { status: 409 },
        )
      }
      return NextResponse.json(
        { error: 'This topic does not meet the documented eligibility rule yet.', missingRequirements: result.missingRequirements ?? [] },
        { status: 422 },
      )
    }
    return NextResponse.json({ proof: result.proof }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    console.error('[api/learning/proofs POST]', err)
    return NextResponse.json({ error: 'The proof could not be issued. Try again.' }, { status: 500 })
  }
}
