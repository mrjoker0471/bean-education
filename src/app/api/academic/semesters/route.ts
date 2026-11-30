// ─── ACADEMIC-CATALOG-1 — semesters (managed course structure) ───────────────
// POST /api/academic/semesters — create a semester under a manageable course.
// Gated by canManageCourse (owner | org admin | curator); audited.

import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { sameOrigin, requireStudent } from '@/lib/auth'
import { z } from 'zod'
import { ACADEMIC_LIMITS, canManageCourse } from '@/lib/academic'
import { resolveAcademicViewer, recordAcademicAudit } from '@/lib/academic-server'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const semesterSchema = z.object({
  courseId: z.string().min(1),
  semesterNumber: z.number().int().min(ACADEMIC_LIMITS.semesterNumberMin).max(ACADEMIC_LIMITS.semesterNumberMax),
  label: z.string().max(ACADEMIC_LIMITS.titleMax).optional(),
})

export async function POST(req: NextRequest) {
  try {
    if (!sameOrigin(req)) return NextResponse.json({ error: 'Invalid origin' }, { status: 403 })
    const parsed = semesterSchema.safeParse(await req.json())
    if (!parsed.success) {
      const detail = parsed.error.issues.map(i => `${i.path.join('.') || 'body'}: ${i.message}`).join('; ')
      return NextResponse.json({ error: `Invalid request — ${detail}` }, { status: 400 })
    }
    const student = await requireStudent()
    if (!student) return NextResponse.json({ error: 'Sign in required' }, { status: 401 })
    const viewer = await resolveAcademicViewer()

    const course = await db.academicCourse.findUnique({ where: { id: parsed.data.courseId } })
    if (!course || !course.isActive) return NextResponse.json({ error: 'Course not found' }, { status: 404 })

    if (!canManageCourse(course, { studentId: student.id, role: student.role }, viewer.activeOrgIds)) {
      return NextResponse.json({ error: 'You do not have permission to manage this course.' }, { status: 403 })
    }

    const existing = await db.academicSemester.findUnique({
      where: { courseId_semesterNumber: { courseId: course.id, semesterNumber: parsed.data.semesterNumber } },
      select: { id: true },
    })
    if (existing) {
      return NextResponse.json({ error: `Semester ${parsed.data.semesterNumber} already exists for this course.` }, { status: 409 })
    }

    const semester = await db.academicSemester.create({
      data: {
        courseId: course.id,
        semesterNumber: parsed.data.semesterNumber,
        label: parsed.data.label?.trim() || null,
      },
    })
    await recordAcademicAudit(course.id, student.id, student.role, 'SEMESTER_CREATED', { semesterId: semester.id, semesterNumber: semester.semesterNumber })
    return NextResponse.json({ semester: { id: semester.id, semesterNumber: semester.semesterNumber } }, { status: 201 })
  } catch (err) {
    console.error('[api/academic/semesters POST]', err)
    return NextResponse.json({ error: 'Failed to create the semester' }, { status: 500 })
  }
}
