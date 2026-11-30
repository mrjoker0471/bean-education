// ─── ACADEMIC-CATALOG-1 — academic course catalogue (list + create) ──────────
// GET  /api/academic/courses — courses visible to the caller (guests see only
//                               PUBLIC + PUBLISHED; never any curator data)
// POST /api/academic/courses — create a course:
//   • PRIVATE → any signed-in student (owner-scoped)
//   • ORG     → OWNER/ADMIN of that organization (org-scoped, never global)
//   • PUBLIC  → PYQ_CURATOR/ADMIN only (public listing is a curation action)
// Every creation is audited (AcademicAuditEvent, append-only).

import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { sameOrigin, requireStudent } from '@/lib/auth'
import { z } from 'zod'
import {
  ACADEMIC_LIMITS,
  canCreateCourseWithVisibility,
  isAcademicModerator,
  isValidAcademicVisibility,
  slugifyAcademicLabel,
} from '@/lib/academic'
import { resolveAcademicViewer, recordAcademicAudit } from '@/lib/academic-server'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const createSchema = z.object({
  title: z.string().min(ACADEMIC_LIMITS.titleMin).max(ACADEMIC_LIMITS.titleMax),
  code: z.string().max(ACADEMIC_LIMITS.codeMax).optional(),
  programme: z.string().max(ACADEMIC_LIMITS.programmeMax).optional(),
  description: z.string().max(ACADEMIC_LIMITS.descriptionMax).optional(),
  language: z.string().max(ACADEMIC_LIMITS.languageMax).optional(),
  slug: z.string().max(ACADEMIC_LIMITS.slugMax).optional(),
  visibility: z.string().refine(isValidAcademicVisibility, 'visibility must be PRIVATE, ORG or PUBLIC'),
  organizationId: z.string().max(64).optional().nullable(),
  syllabusProvenance: z.string().max(ACADEMIC_LIMITS.sourceRefMax).optional(),
})

export async function GET() {
  try {
    const viewer = await resolveAcademicViewer()

    // Aggregate-only learner response: no curator metadata, no review data.
    // Guests (no session) get PUBLIC + PUBLISHED only — enforced in the where
    // clause, never filtered client-side.
    const courses = await db.academicCourse.findMany({
      where: viewer.studentId
        ? { isActive: true }
        : { isActive: true, visibility: 'PUBLIC', publicationStatus: 'PUBLISHED' },
      orderBy: { createdAt: 'desc' },
      include: { _count: { select: { semesters: true } } },
    })

    const visible = courses.filter(c =>
      (c.visibility === 'PUBLIC' && c.publicationStatus === 'PUBLISHED') ||
      viewer.studentId === c.ownerId ||
      isAcademicModerator(viewer.role) ||
      (c.visibility === 'ORG' && c.organizationId && viewer.activeOrgIds.includes(c.organizationId)),
    )

    return NextResponse.json({
      courses: visible.map(c => ({
        id: c.id,
        slug: c.slug,
        title: c.title,
        code: c.code,
        programme: c.programme,
        description: c.description,
        language: c.language,
        visibility: c.visibility,
        publicationStatus: c.publicationStatus,
        organizationId: c.organizationId,
        semesterCount: c._count.semesters,
        createdAt: c.createdAt.toISOString(),
      })),
    })
  } catch (err) {
    console.error('[api/academic/courses GET]', err)
    return NextResponse.json({ error: 'Failed to load academic courses' }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  try {
    if (!sameOrigin(req)) return NextResponse.json({ error: 'Invalid origin' }, { status: 403 })
    const parsed = createSchema.safeParse(await req.json())
    if (!parsed.success) {
      const detail = parsed.error.issues.map(i => `${i.path.join('.') || 'body'}: ${i.message}`).join('; ')
      return NextResponse.json({ error: `Invalid request — ${detail}` }, { status: 400 })
    }
    const student = await requireStudent()
    if (!student) return NextResponse.json({ error: 'Sign in required' }, { status: 401 })

    const viewer = await resolveAcademicViewer()
    const visibility = parsed.data.visibility as 'PRIVATE' | 'ORG' | 'PUBLIC'
    const organizationId = parsed.data.organizationId?.trim() || null

    if (!canCreateCourseWithVisibility(visibility, { studentId: student.id, role: student.role }, viewer.activeOrgIds, organizationId)) {
      return NextResponse.json(
        { error: 'You do not have permission to create a course with this visibility. PRIVATE courses are owner-scoped, ORG courses need that organization\'s admin, and PUBLIC courses are curator-authorised.' },
        { status: 403 },
      )
    }

    // Unique slug: client-provided or derived from the title; collisions get a
    // numeric suffix so creation never fails on a renamed duplicate.
    const base = slugifyAcademicLabel(parsed.data.slug?.trim() || parsed.data.title) || 'course'
    let slug = base
    for (let i = 2; i <= 50; i++) {
      const clash = await db.academicCourse.findUnique({ where: { slug }, select: { id: true } })
      if (!clash) break
      slug = `${base}-${i}`
    }

    const course = await db.academicCourse.create({
      data: {
        slug,
        title: parsed.data.title.trim(),
        code: parsed.data.code?.trim() || null,
        programme: parsed.data.programme?.trim() || null,
        description: parsed.data.description?.trim() || null,
        language: parsed.data.language?.trim() || 'English',
        ownerId: student.id,
        organizationId,
        visibility,
        publicationStatus: 'DRAFT',
        syllabusProvenance: parsed.data.syllabusProvenance?.trim() || null,
      },
    })

    await recordAcademicAudit(course.id, student.id, student.role, 'COURSE_CREATED', { slug, visibility })

    return NextResponse.json({
      course: {
        id: course.id,
        slug: course.slug,
        title: course.title,
        visibility: course.visibility,
        publicationStatus: course.publicationStatus,
      },
    }, { status: 201 })
  } catch (err) {
    console.error('[api/academic/courses POST]', err)
    return NextResponse.json({ error: 'Failed to create the course' }, { status: 500 })
  }
}
