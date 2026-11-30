// ─── ACADEMIC-CATALOG-1 — academic review action (curator-only) ──────────────
// POST /api/academic/review — curator-only APPROVE/REJECT. The ONLY writer of
// verificationStatus='VERIFIED' in the entire codebase. Rules mirror PYQ:
//   • APPROVE requires a written justification (10–400 chars) and records
//     AcademicReviewEvent in the SAME transaction.
//   • REJECT only from UNVERIFIED (verified rows are never downgraded → 409).
//   • The reviewer identity is the signed-in human session — no AI or
//     programmatic verification path exists anywhere in the product.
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

export async function POST(req: NextRequest) {
  try {
    if (!sameOrigin(req)) return NextResponse.json({ error: 'Invalid origin' }, { status: 403 })
    const parsed = reviewSchema.safeParse(await req.json())
    if (!parsed.success) return NextResponse.json({ error: 'Invalid review request' }, { status: 400 })
    const { questionId, action, note } = parsed.data

    const guard = await requirePyqCurator()
    if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status })
    const reviewer = guard.student

    const question = await db.academicQuestion.findUnique({ where: { id: questionId } })
    if (!question) return NextResponse.json({ error: 'Question not found' }, { status: 404 })

    if (action === 'APPROVE') {
      // A human justification is mandatory — provenance discipline.
      const trimmed = (note ?? '').trim()
      if (trimmed.length < ACADEMIC_LIMITS.reviewNoteMin || trimmed.length > ACADEMIC_LIMITS.reviewNoteMax) {
        return NextResponse.json(
          { error: `A verification note of ${ACADEMIC_LIMITS.reviewNoteMin}–${ACADEMIC_LIMITS.reviewNoteMax} characters is required to approve.` },
          { status: 400 },
        )
      }
      if (question.verificationStatus === 'REJECTED') {
        return NextResponse.json({ error: 'Rejected questions cannot be approved.' }, { status: 409 })
      }
      const updated = await db.$transaction(async tx => {
        const row = await tx.academicQuestion.update({
          where: { id: question.id },
          data: {
            verificationStatus: 'VERIFIED',
            reviewedBy: reviewer.id,
            reviewedAt: new Date(),
            reviewNote: trimmed,
          },
        })
        await tx.academicReviewEvent.create({
          data: {
            questionId: question.id,
            reviewerId: reviewer.id,
            reviewerRole: reviewer.role,
            action: 'APPROVE',
            note: trimmed,
          },
        })
        return row
      })
      return NextResponse.json({
        question: { id: updated.id, verificationStatus: updated.verificationStatus },
      })
    }

    // REJECT — only from UNVERIFIED (verified rows are never downgraded).
    if (question.verificationStatus !== 'UNVERIFIED') {
      return NextResponse.json(
        { error: 'Only unverified rows can be rejected — verified questions keep their recorded verification.' },
        { status: 409 },
      )
    }
    const trimmed = (note ?? '').trim()
    if (trimmed.length < ACADEMIC_LIMITS.reviewNoteMin || trimmed.length > ACADEMIC_LIMITS.reviewNoteMax) {
      return NextResponse.json(
        { error: `A rejection note of ${ACADEMIC_LIMITS.reviewNoteMin}–${ACADEMIC_LIMITS.reviewNoteMax} characters is required.` },
        { status: 400 },
      )
    }
    await db.$transaction(async tx => {
      await tx.academicQuestion.update({
        where: { id: question.id },
        data: { verificationStatus: 'REJECTED', reviewedBy: reviewer.id, reviewedAt: new Date(), reviewNote: trimmed },
      })
      await tx.academicReviewEvent.create({
        data: {
          questionId: question.id,
          reviewerId: reviewer.id,
          reviewerRole: reviewer.role,
          action: 'REJECT',
          note: trimmed,
        },
      })
    })
    return NextResponse.json({ question: { id: question.id, verificationStatus: 'REJECTED' } })
  } catch (err) {
    console.error('[api/academic/review POST]', err)
    return NextResponse.json({ error: 'Review failed — please try again.' }, { status: 500 })
  }
}
