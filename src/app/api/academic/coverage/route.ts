// ─── ACADEMIC-CATALOG-1 — Coverage Intelligence: academic (curator-only) ─────
// GET /api/academic/coverage           — aggregate paper rows (optionally
//                                        scoped by ?course=slug), aggregate-only.
// GET /api/academic/coverage?paper=id  — full paper drill-down (units → topics).
// Government-exam coverage (/api/pyq/coverage → exam-coverage.ts) and this
// academic view are reported SEPARATELY — no merged cross-domain totals exist.

import { NextRequest, NextResponse } from 'next/server'
import { requirePyqCurator } from '@/lib/roles'
import { listAcademicCoveragePapers, getAcademicCoveragePaperDetail } from '@/lib/academic-coverage'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function GET(req: NextRequest) {
  try {
    const guard = await requirePyqCurator()
    if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status })

    const url = new URL(req.url)
    const paperId = url.searchParams.get('paper')
    if (paperId) {
      const detail = await getAcademicCoveragePaperDetail(paperId)
      if (!detail) return NextResponse.json({ error: 'Paper not found' }, { status: 404 })
      return NextResponse.json({ paper: detail })
    }

    const limitRaw = url.searchParams.get('limit')
    const offsetRaw = url.searchParams.get('offset')
    const limit = Math.min(Math.max(Number.parseInt(limitRaw ?? '50', 10) || 50, 1), 100)
    const offset = Math.max(Number.parseInt(offsetRaw ?? '0', 10) || 0, 0)
    const courseSlug = url.searchParams.get('course') ?? undefined

    const { rows, total } = await listAcademicCoveragePapers({ courseSlug, limit, offset })
    return NextResponse.json({ papers: rows, pagination: { limit, offset, total } })
  } catch (err) {
    console.error('[api/academic/coverage GET]', err)
    return NextResponse.json({ error: 'Failed to load academic coverage' }, { status: 500 })
  }
}
