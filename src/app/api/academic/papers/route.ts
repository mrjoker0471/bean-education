// ─── ACADEMIC-CATALOG-1 — papers (managed course structure) ──────────────────
// POST /api/academic/papers — create a paper under a manageable semester. The
// paper's official assessment configuration (durationMin / marks per question /
// negative marking / total questions) is authoritative once created — paper
// practice always uses these values and clients can never override them.
// Gated by canManageCourse (owner | org admin | curator); audited.

import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { sameOrigin, requireStudent } from '@/lib/auth'
import { z } from 'zod'
import { ACADEMIC_LIMITS, canManageCourse } from '@/lib/academic'
import { resolveAcademicViewer, recordAcademicAudit } from '@/lib/academic-server'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const paperSchema = z.object({
  semesterId: z.string().min(1),
  title: z.string().min(ACADEMIC_LIMITS.titleMin).max(ACADEMIC_LIMITS.titleMax),
  paperCode: z.string().max(ACADEMIC_LIMITS.codeMax).optional(),
  credits: z.number().int().min(0).max(ACADEMIC_LIMITS.creditsMax).optional(),
  durationMin: z.number().int().min(ACADEMIC_LIMITS.durationMinMin).max(ACADEMIC_LIMITS.durationMinMax),
  totalQuestions: z.number().int().min(ACADEMIC_LIMITS.totalQuestionsMin).max(ACADEMIC_LIMITS.totalQuestionsMax),
  marksPerQuestion: z.number().min(0).max(100).optional(),
  negativeMark: z.number().min(0).max(100).optional(),
  language: z.string().max(ACADEMIC_LIMITS.languageMax).optional(),
  syllabusProvenance: z.string().max(ACADEMIC_LIMITS.sourceRefMax).optional(),
  order: z.number().int().min(0).max(1000).optional(),
})

export async function POST(req: NextRequest) {
  try {
    if (!sameOrigin(req)) return NextResponse.json({ error: 'Invalid origin' }, { status: 403 })
    const parsed = paperSchema.safeParse(await req.json())
    if (!parsed.success) {
      const detail = parsed.error.issues.map(i => `${i.path.join('.') || 'body'}: ${i.message}`).join('; ')
      return NextResponse.json({ error: `Invalid request — ${detail}` }, { status: 400 })
    }
    const student = await requireStudent()
    if (!student) return NextResponse.json({ error: 'Sign in required' }, { status: 401 })
    const viewer = await resolveAcademicViewer()

    const semester = await db.academicSemester.findUnique({
      where: { id: parsed.data.semesterId },
      include: { course: true },
    })
    if (!semester || !semester.course.isActive) return NextResponse.json({ error: 'Semester not found' }, { status: 404 })
    const course = semester.course

    if (!canManageCourse(course, { studentId: student.id, role: student.role }, viewer.activeOrgIds)) {
      return NextResponse.json({ error: 'You do not have permission to manage this course.' }, { status: 403 })
    }

    const paper = await db.academicPaper.create({
      data: {
        semesterId: semester.id,
        title: parsed.data.title.trim(),
        paperCode: parsed.data.paperCode?.trim() || null,
        credits: parsed.data.credits ?? null,
        durationMin: parsed.data.durationMin,
        totalQuestions: parsed.data.totalQuestions,
        marksPerQuestion: parsed.data.marksPerQuestion ?? 1,
        negativeMark: parsed.data.negativeMark ?? 0,
        language: parsed.data.language?.trim() || 'English',
        syllabusProvenance: parsed.data.syllabusProvenance?.trim() || null,
        order: parsed.data.order ?? 0,
      },
    })
    await recordAcademicAudit(course.id, student.id, student.role, 'PAPER_CREATED', { paperId: paper.id, semesterId: semester.id, durationMin: paper.durationMin })
    return NextResponse.json({ paper: { id: paper.id, title: paper.title } }, { status: 201 })
  } catch (err) {
    console.error('[api/academic/papers POST]', err)
    return NextResponse.json({ error: 'Failed to create the paper' }, { status: 500 })
  }
}
