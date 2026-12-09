// ─── BEAN Education Research Intelligence (ERI-1): governed insight output ────
// GET /api/research/insights?questionId=<fixed-id> — the aggregate output for
// ONE question of the CLOSED catalogue. Administrator-only (requireAdmin);
// strictly parameter-free beyond the pinned questionId (zod .strict() rejects
// any extra query key, so there is no filter/date-range/drill-down surface and
// repeated-query differencing has nothing to work with). Every access is
// audited to the append-only ResearchAuditEvent trail with a cohort-size
// disclosure — never learner identity. The computation is read-only and
// persists nothing; consent is re-read live, so withdrawal changes the next
// result.

import { NextRequest, NextResponse } from 'next/server'
import { sameOrigin } from '@/lib/auth'
import { requireAdmin } from '@/lib/teach'
import { buildResearchInsights } from '@/lib/research-intelligence/service'
import { RESEARCH_AUDIT_ACTION, RESEARCH_AUDIT_ENTITY } from '@/lib/research-intelligence/constants'
import { RESEARCH_DOMAIN, researchInsightsQuerySchema } from '@/lib/research-intelligence/dto'
import { db } from '@/lib/db'
import { rateLimited } from '@/lib/rate-limit'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function GET(req: NextRequest) {
  // CSRF-lite even on reads: the output is governance-sensitive aggregate data
  // and the access is audited; same-origin keeps the audited surface honest.
  if (!sameOrigin(req)) return NextResponse.json({ error: 'Cross-origin request blocked' }, { status: 403 })
  const guard = await requireAdmin()
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status })
  if (rateLimited(`research-insights:${guard.student.id}`, 10, 300_000)) {
    return NextResponse.json({ error: 'Too many requests — retry shortly.' }, { status: 429 })
  }
  const params = Object.fromEntries(req.nextUrl.searchParams.entries())
  const parsed = researchInsightsQuerySchema.safeParse(params)
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Unknown or missing research question — the catalogue is fixed (see /api/research/questions).' },
      { status: 400 },
    )
  }
  let result
  try {
    result = await buildResearchInsights(parsed.data.questionId)
  } catch (err) {
    console.error('[research/insights]', err)
    return NextResponse.json({ error: 'The research computation could not complete right now.' }, { status: 500 })
  }
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status })
  try {
    const p = result.payload
    const examPublished = p.domainDistributions.find(d => d.domain === RESEARCH_DOMAIN.EXAM)?.published
    const academicPublished = p.domainDistributions.find(d => d.domain === RESEARCH_DOMAIN.ACADEMIC)?.published
    await db.researchAuditEvent.create({
      data: {
        entityType: RESEARCH_AUDIT_ENTITY.ACCESS,
        entityId: p.question.id,
        actorId: guard.student.id,
        actorRole: guard.student.role,
        action: RESEARCH_AUDIT_ACTION.INSIGHT_ACCESS,
        detail: `question ${p.question.id} viewed — ${p.population.consentQualifiedLearners} consented / ${p.population.learnersWithEvidence} with evidence; published ${p.population.published}; suppressedAreas ${p.suppression.suppressedAreaRows}; domainRows exam=${examPublished ?? 'n/a'} academic=${academicPublished ?? 'n/a'}`,
      },
    })
  } catch {
    // Audit writes never block the read (the established best-effort convention).
  }
  return NextResponse.json(result.payload, { headers: { 'Cache-Control': 'no-store' } })
}
