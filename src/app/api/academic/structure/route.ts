// ─── ACADEMIC-CATALOG-1 — units & topics (managed paper structure) ───────────
// POST /api/academic/structure — create units (each with optional topics) for
// a manageable paper in one call. Gated by canManageCourse; audited.

import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { sameOrigin, requireStudent } from '@/lib/auth'
import { z } from 'zod'
import { ACADEMIC_LIMITS, canManageCourse } from '@/lib/academic'
import { resolveAcademicViewer, recordAcademicAudit } from '@/lib/academic-server'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const structureSchema = z.object({
  paperId: z.string().min(1),
  units: z.array(z.object({
    title: z.string().min(ACADEMIC_LIMITS.unitTitleMin).max(ACADEMIC_LIMITS.titleMax),
    order: z.number().int().min(0).max(1000).optional(),
    topics: z.array(z.object({
      title: z.string().min(ACADEMIC_LIMITS.topicTitleMin).max(ACADEMIC_LIMITS.titleMax),
      order: z.number().int().min(0).max(1000).optional(),
    })).max(50).optional(),
  })).min(1).max(30),
})

export async function POST(req: NextRequest) {
  try {
    if (!sameOrigin(req)) return NextResponse.json({ error: 'Invalid origin' }, { status: 403 })
    const parsed = structureSchema.safeParse(await req.json())
    if (!parsed.success) {
      const detail = parsed.error.issues.map(i => `${i.path.join('.') || 'body'}: ${i.message}`).join('; ')
      return NextResponse.json({ error: `Invalid request — ${detail}` }, { status: 400 })
    }
    const student = await requireStudent()
    if (!student) return NextResponse.json({ error: 'Sign in required' }, { status: 401 })
    const viewer = await resolveAcademicViewer()

    const paper = await db.academicPaper.findUnique({
      where: { id: parsed.data.paperId },
      include: { semester: { include: { course: true } } },
    })
    if (!paper || !paper.isActive || !paper.semester.course.isActive) {
      return NextResponse.json({ error: 'Paper not found' }, { status: 404 })
    }
    const course = paper.semester.course

    if (!canManageCourse(course, { studentId: student.id, role: student.role }, viewer.activeOrgIds)) {
      return NextResponse.json({ error: 'You do not have permission to manage this course.' }, { status: 403 })
    }

    const createdUnits: Array<{ id: string; title: string; topics: Array<{ id: string; title: string }> }> = []
    for (const [unitIndex, unitInput] of parsed.data.units.entries()) {
      const unit = await db.academicUnit.create({
        data: {
          paperId: paper.id,
          title: unitInput.title.trim(),
          order: unitInput.order ?? unitIndex,
        },
      })
      const createdTopics: Array<{ id: string; title: string }> = []
      for (const [topicIndex, topicInput] of (unitInput.topics ?? []).entries()) {
        const topic = await db.academicTopic.create({
          data: {
            unitId: unit.id,
            title: topicInput.title.trim(),
            order: topicInput.order ?? topicIndex,
          },
        })
        createdTopics.push({ id: topic.id, title: topic.title })
      }
      createdUnits.push({ id: unit.id, title: unit.title, topics: createdTopics })
    }

    await recordAcademicAudit(course.id, student.id, student.role, 'STRUCTURE_CREATED', {
      paperId: paper.id,
      units: createdUnits.length,
      topics: createdUnits.reduce((n, u) => n + u.topics.length, 0),
    })

    return NextResponse.json({ units: createdUnits }, { status: 201 })
  } catch (err) {
    console.error('[api/academic/structure POST]', err)
    return NextResponse.json({ error: 'Failed to create the paper structure' }, { status: 500 })
  }
}
