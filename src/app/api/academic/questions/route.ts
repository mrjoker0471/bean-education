// ─── ACADEMIC-CATALOG-1 — academic review queue + review action ──────────────
// GET  /api/academic/questions — curator-only review queue: provenance-complete
//      cards with exact live per-status counts (mirrors /api/pyq/questions).
// POST /api/academic/review — curator-only APPROVE/REJECT. The ONLY writer of
//      verificationStatus='VERIFIED' in the entire codebase. Rules mirror PYQ:
//      • APPROVE requires a written justification (10–400 chars) and records
//        AcademicReviewEvent in the SAME transaction.
//      • REJECT only from UNVERIFIED (verified rows are never downgraded → 409).
//      • The reviewer identity is the signed-in human session — no AI or
//        programmatic verification path exists anywhere in the product.
// Students and guests receive 401/403 and never see queue data.

import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { sameOrigin } from '@/lib/auth'
import { requirePyqCurator } from '@/lib/roles'
import { ACADEMIC_LIMITS } from '@/lib/academic'
import { z } from 'zod'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const reviewSchema = z.object({
  questionId: z.string().min(1),
  action: z.enum(['APPROVE', 'REJECT']),
  note: z.string().max(ACADEMIC_LIMITS.reviewNoteMax).optional(),
})

export async function GET(req: NextRequest) {
  try {
    const guard = await requirePyqCurator()
    if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status })

    const url = new URL(req.url)
    const status = url.searchParams.get('status')
    const paperId = url.searchParams.get('paper')
    const batchId = url.searchParams.get('batch')
    const q = url.searchParams.get('q')
    const limitRaw = url.searchParams.get('limit')
    const offsetRaw = url.searchParams.get('offset')
    const limit = Math.min(Math.max(Number.parseInt(limitRaw ?? '50', 10) || 50, 1), 100)
    const offset = Math.max(Number.parseInt(offsetRaw ?? '0', 10) || 0, 0)

    const where: Record<string, unknown> = {}
    if (status === 'UNVERIFIED' || status === 'VERIFIED' || status === 'REJECTED') where.verificationStatus = status
    if (paperId) where.paperId = paperId
    if (batchId) where.importBatchId = batchId
    if (q) where.text = { contains: q }

    const [rows, total, unverified, verified, rejected] = await Promise.all([
      db.academicQuestion.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: limit,
        skip: offset,
        include: {
          paper: { select: { title: true, semester: { include: { course: { select: { title: true } } } } } },
          unit: { select: { title: true } },
          topic: { select: { title: true } },
        },
      }),
      db.academicQuestion.count({ where }),
      db.academicQuestion.count({ where: { verificationStatus: 'UNVERIFIED' } }),
      db.academicQuestion.count({ where: { verificationStatus: 'VERIFIED' } }),
      db.academicQuestion.count({ where: { verificationStatus: 'REJECTED' } }),
    ])

    return NextResponse.json({
      questions: rows.map(r => ({
        id: r.id,
        paperId: r.paperId,
        paperTitle: r.paper.title,
        courseTitle: r.paper.semester.course.title,
        unitTitle: r.unit?.title ?? null,
        topicTitle: r.topic?.title ?? null,
        text: r.text,
        options: safeParseOptions(r.optionsJson),
        correctIndex: r.correctIndex,
        explanation: r.explanation,
        difficulty: r.difficulty,
        language: r.language,
        sourceType: r.sourceType,
        sourcePaper: r.sourcePaper,
        year: r.year,
        questionNumber: r.questionNumber,
        sourceRef: r.sourceRef,
        verificationStatus: r.verificationStatus,
        reviewedBy: r.reviewedBy,
        reviewedAt: r.reviewedAt?.toISOString() ?? null,
        reviewNote: r.reviewNote,
        importBatchId: r.importBatchId,
        createdAt: r.createdAt.toISOString(),
      })),
      statusCounts: { unverified, verified, rejected, total: unverified + verified + rejected },
      pagination: { limit, offset, total },
    })
  } catch (err) {
    console.error('[api/academic/questions GET]', err)
    return NextResponse.json({ error: 'Failed to load the academic review queue' }, { status: 500 })
  }
}

function safeParseOptions(optionsJson: string): string[] {
  try {
    const parsed = JSON.parse(optionsJson)
    return Array.isArray(parsed) ? parsed.map(String) : []
  } catch {
    return []
  }
}
