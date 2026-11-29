// ─── Coverage intelligence (EXAM-CONTENT-1) — PYQ_CURATOR / ADMIN only ─────────
// GET /api/pyq/coverage — aggregate-only coverage statistics for the curator
// workspace: catalog counts, question mix by source and verification state,
// per-exam rows, exam drill-down (stage/subject breakdown + paginated topic
// rows) and the real practice-eligibility classification per topic
// (VERIFIED-only selection, minimum 4 — the unchanged /api/tests/start contract).
//
// Authorization: requirePyqCurator() — the same server-side guard as every
// other curation endpoint. The UI tab mirrors this gate; it is never the guard.
// Honesty: no question text, options, answer keys, explanations, review notes
// or private user data exist in any response. Read-only — no database writes.
// Empty catalogue in → honest zeros out.

import { NextRequest, NextResponse } from 'next/server'
import { requirePyqCurator } from '@/lib/roles'
import {
  COVERAGE_SOURCES,
  COVERAGE_STATUSES,
  getCoverageExamDetail,
  getCoverageSummary,
  listCoverageExams,
  type CoverageCountFilter,
  type CoverageSource,
  type CoverageStatus,
} from '@/lib/exam-coverage'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function GET(req: NextRequest) {
  try {
    const guard = await requirePyqCurator()
    if (!guard.ok) {
      return NextResponse.json({ error: guard.error }, { status: guard.status })
    }

    const sp = req.nextUrl.searchParams
    const examParam = sp.get('exam')?.trim() ?? ''
    const stageParam = sp.get('stage')?.trim() ?? ''
    const subjectParam = sp.get('subject')?.trim() ?? ''
    const sourceParam = sp.get('source')?.trim() ?? ''
    const statusParam = sp.get('status')?.trim() ?? ''

    let filter: CoverageCountFilter | undefined
    if (sourceParam) {
      if (!(COVERAGE_SOURCES as readonly string[]).includes(sourceParam)) {
        return NextResponse.json(
          { error: `Invalid source "${sourceParam}" — use ORIGINAL, PYQ_VERIFIED or PYQ_UNVERIFIED.` },
          { status: 400 },
        )
      }
      filter = { ...(filter ?? {}), source: sourceParam as CoverageSource }
    }
    if (statusParam) {
      if (!(COVERAGE_STATUSES as readonly string[]).includes(statusParam)) {
        return NextResponse.json(
          { error: `Invalid status "${statusParam}" — use VERIFIED, UNVERIFIED or REJECTED.` },
          { status: 400 },
        )
      }
      filter = { ...(filter ?? {}), status: statusParam as CoverageStatus }
    }

    // Stage/subject drill-down only makes sense inside an exam context.
    if ((stageParam || subjectParam) && !examParam) {
      return NextResponse.json(
        { error: 'stage/subject filters require an exam context — pass exam=<id-or-slug>.' },
        { status: 400 },
      )
    }

    const limitRaw = sp.get('limit') ?? undefined
    const offsetRaw = sp.get('offset') ?? undefined
    const pagination = {
      limit: limitRaw === undefined ? undefined : Number(limitRaw),
      offset: offsetRaw === undefined ? undefined : Number(offsetRaw),
    }

    if (examParam) {
      const detail = await getCoverageExamDetail(examParam, pagination, {
        stageId: stageParam || undefined,
        subjectId: subjectParam || undefined,
        filter,
      })
      if (!detail) {
        return NextResponse.json({ error: 'Examination not found' }, { status: 404 })
      }
      return NextResponse.json({ view: 'exam', ...detail })
    }

    const [summary, exams] = await Promise.all([getCoverageSummary(filter), listCoverageExams(pagination, filter)])
    return NextResponse.json({ view: 'overview', summary, exams })
  } catch (err) {
    console.error('[api/pyq/coverage GET]', err)
    return NextResponse.json({ error: 'Could not load coverage data' }, { status: 500 })
  }
}
