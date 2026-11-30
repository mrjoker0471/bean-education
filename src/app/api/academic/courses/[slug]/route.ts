// ─── ACADEMIC-CATALOG-1 — course detail (visibility-checked) + publication ───
// GET  /api/academic/courses/[slug] — full course → semester → paper tree for
//      viewers who pass canViewCourse. Papers carry aggregate-only verified
//      counts and practice eligibility (PRACTICE_MIN_QUESTIONS verified
//      questions); no review metadata or curator identities ever leave here.
// POST /api/academic/courses/[slug] — publication transition (DRAFT ↔
//      PUBLISHED), curator-authorised only, audited.

import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { sameOrigin, requireStudent } from '@/lib/auth'
import { z } from 'zod'
import { canTransitionPublication, canViewCourse, isValidAcademicPublicationStatus } from '@/lib/academic'
import { resolveAcademicViewer, recordAcademicAudit } from '@/lib/academic-server'
import { eligibilityFor } from '@/lib/exam-coverage'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const publishSchema = z.object({
  publicationStatus: z.string().refine(isValidAcademicPublicationStatus, 'publicationStatus must be DRAFT or PUBLISHED'),
})

export async function GET(_req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params
    const viewer = await resolveAcademicViewer()

    const course = await db.academicCourse.findUnique({
      where: { slug },
      include: {
        semesters: {
          orderBy: { semesterNumber: 'asc' },
          include: {
            papers: {
              where: { isActive: true },
              orderBy: { order: 'asc' },
              include: {
                _count: { select: { questions: { where: { verificationStatus: 'VERIFIED' } } } },
                units: {
                  orderBy: { order: 'asc' },
                  include: {
                    topics: {
                      orderBy: { order: 'asc' },
                      include: { _count: { select: { questions: { where: { verificationStatus: 'VERIFIED' } } } } },
                    },
                  },
                },
              },
            },
          },
        },
      },
    })
    if (!course || !course.isActive) {
      return NextResponse.json({ error: 'Course not found' }, { status: 404 })
    }

    if (!canViewCourse(course, viewer)) {
      // 404 (not 403) — private course existence is not disclosed to strangers.
      return NextResponse.json({ error: 'Course not found' }, { status: 404 })
    }

    const canManage =
      !!viewer.studentId &&
      (viewer.studentId === course.ownerId ||
        isModerator(viewer.role) ||
        (course.organizationId && viewer.activeOrgIds.includes(course.organizationId)))

    return NextResponse.json({
      course: {
        id: course.id,
        slug: course.slug,
        title: course.title,
        code: course.code,
        programme: course.programme,
        description: course.description,
        language: course.language,
        visibility: course.visibility,
        publicationStatus: course.publicationStatus,
        syllabusProvenance: course.syllabusProvenance,
        canManage,
        semesters: course.semesters.map(sem => ({
          id: sem.id,
          semesterNumber: sem.semesterNumber,
          label: sem.label,
          papers: sem.papers.map(p => ({
            id: p.id,
            title: p.title,
            paperCode: p.paperCode,
            credits: p.credits,
            durationMin: p.durationMin,
            totalQuestions: p.totalQuestions,
            marksPerQuestion: p.marksPerQuestion,
            negativeMark: p.negativeMark,
            language: p.language,
            order: p.order,
            verifiedCount: p._count.questions,
            practiceEligible: eligibilityFor(p._count.questions) === 'READY',
            units: p.units.map(u => ({
              id: u.id,
              title: u.title,
              order: u.order,
              topics: u.topics.map(t => ({
                id: t.id,
                title: t.title,
                order: t.order,
                verifiedCount: t._count.questions,
              })),
            })),
          })),
        })),
      },
    })
  } catch (err) {
    console.error('[api/academic/courses/[slug] GET]', err)
    return NextResponse.json({ error: 'Failed to load the course' }, { status: 500 })
  }
}

function isModerator(role: string | null): boolean {
  return role === 'PYQ_CURATOR' || role === 'ADMIN'
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  try {
    if (!sameOrigin(req)) return NextResponse.json({ error: 'Invalid origin' }, { status: 403 })
    const { slug } = await params
    const parsed = publishSchema.safeParse(await req.json())
    if (!parsed.success) return NextResponse.json({ error: 'Invalid publication request' }, { status: 400 })

    const student = await requireStudent()
    if (!student) return NextResponse.json({ error: 'Sign in required' }, { status: 401 })

    const course = await db.academicCourse.findUnique({ where: { slug } })
    if (!course || !course.isActive) return NextResponse.json({ error: 'Course not found' }, { status: 404 })

    const target = parsed.data.publicationStatus as 'DRAFT' | 'PUBLISHED'
    // Curator-authorised transition — owners and org admins may manage the
    // structure but publication is a platform curation action.
    if (!canTransitionPublication(course, { studentId: student.id, role: student.role }, target)) {
      return NextResponse.json(
        { error: 'Publication is restricted to authorised curators, and the course must actually change state.' },
        { status: 403 },
      )
    }

    await db.academicCourse.update({
      where: { id: course.id },
      data: {
        publicationStatus: target,
        publishedAt: target === 'PUBLISHED' ? new Date() : null,
        publishedBy: target === 'PUBLISHED' ? student.id : null,
      },
    })

    await recordAcademicAudit(course.id, student.id, student.role, target === 'PUBLISHED' ? 'COURSE_PUBLISHED' : 'COURSE_UNPUBLISHED', { slug })

    return NextResponse.json({ ok: true, publicationStatus: target })
  } catch (err) {
    console.error('[api/academic/courses/[slug] POST]', err)
    return NextResponse.json({ error: 'Failed to update the course' }, { status: 500 })
  }
}
