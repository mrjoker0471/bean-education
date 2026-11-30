// ─── ACADEMIC-CATALOG-1 — academic practice start ────────────────────────────
// POST /api/academic/tests/start — start an ACADEMIC attempt from the academic
// catalogue. This is the academic twin of POST /api/tests/start; both produce
// Attempt rows consumed by the SAME shared lifecycle (runner / autosave /
// scoring / timeout / result), so the engine is extended, never copied.
//
// Contracts carried over unchanged:
//   • Questions are selected SERVER-SIDE from VERIFIED academic rows only
//     (ACADEMIC_SELECTABLE_QUESTION) — unverified/rejected rows are invisible.
//   • Practice eligibility requires PRACTICE_MIN_QUESTIONS (4) verified rows.
//   • OFFICIAL PAPER practice: duration / marks / negative marking come from
//     the paper's own authoritative columns; clients cannot override them.
//   • LOCKED TOPIC practice: duration must be one of the EXAM-LOCK-1 presets
//     (30/60/90/120) validated by the same isTopicPracticeDuration gate; the
//     marking scheme still comes from the paper; the runner masks the topic
//     identity while IN_PROGRESS (isLockedAcademicTopicPractice).
//   • Resume: an unfinished IN_PROGRESS attempt for the same guest + title is
//     returned (within duration + 5 min), otherwise ABANDONED.
//   • Visibility: the paper's course must pass canPracticeInCourse for the
//     caller (guests → PUBLIC + PUBLISHED only). Non-visible courses 404.

import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { safeParse, shuffle } from '@/lib/serialize'
import { getSessionStudent } from '@/lib/auth'
import {
  ACADEMIC_SELECTABLE_QUESTION,
  ACADEMIC_OFFICIAL_PAPER_TIMING_MODE,
  canPracticeInCourse,
} from '@/lib/academic'
import { TOPIC_PRACTICE_TIMING_MODE, isTopicPracticeDuration } from '@/lib/exam-lock'
import { PRACTICE_MIN_QUESTIONS } from '@/lib/exam-coverage'
import { z } from 'zod'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const bodySchema = z.object({
  guestId: z.string().min(8).max(64),
  scope: z.enum(['PAPER', 'TOPIC']),
  paperId: z.string().optional(),
  academicTopicId: z.string().optional(),
  // LOCKED TOPIC practice only — validated against the EXAM-LOCK-1 presets.
  durationMin: z.number().int().optional(),
})

interface AcademicTestConfig {
  count: number
  durationMin: number
  marksPerQuestion: number
  negativeMark: number
  timingMode?: string
}

export async function POST(req: NextRequest) {
  try {
    const parsed = bodySchema.safeParse(await req.json())
    if (!parsed.success) return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
    const { guestId, scope, paperId, academicTopicId, durationMin } = parsed.data

    // Viewer context — guests may practice PUBLIC + PUBLISHED courses.
    const student = await getSessionStudent()
    const memberships = student
      ? await db.organizationMembership.findMany({ where: { studentId: student.id, status: 'ACTIVE' }, select: { organizationId: true } })
      : []
    const viewer = {
      studentId: student?.id ?? null,
      role: student?.role ?? null,
      activeOrgIds: memberships.map(m => m.organizationId),
    }

    if (scope === 'PAPER') {
      if (!paperId) return NextResponse.json({ error: 'paperId is required for paper practice' }, { status: 400 })
      const paper = await db.academicPaper.findUnique({
        where: { id: paperId },
        include: { semester: { include: { course: true } } },
      })
      if (!paper || !paper.isActive) return NextResponse.json({ error: 'Paper not found' }, { status: 404 })
      const course = paper.semester.course

      if (!canPracticeInCourse(course, viewer)) {
        return NextResponse.json({ error: 'Paper not found' }, { status: 404 })
      }

      const available = await db.academicQuestion.count({ where: { paperId: paper.id, ...ACADEMIC_SELECTABLE_QUESTION } })
      if (available < PRACTICE_MIN_QUESTIONS) {
        return NextResponse.json(
          { error: 'This paper is not practice-ready yet — verified questions are being added.' },
          { status: 409 },
        )
      }

      // The paper's OWN configuration is authoritative — never a client value.
      const count = Math.min(paper.totalQuestions, available)
      const config: AcademicTestConfig = {
        count,
        durationMin: paper.durationMin,
        marksPerQuestion: paper.marksPerQuestion,
        negativeMark: paper.negativeMark,
        timingMode: ACADEMIC_OFFICIAL_PAPER_TIMING_MODE,
      }
      const title = `${paper.title} — Paper Practice`

      // Resume an unfinished attempt for the same guest + title.
      const existing = await db.attempt.findFirst({
        where: { guestId, status: 'IN_PROGRESS', title },
        orderBy: { startedAt: 'desc' },
      })
      if (existing) {
        const existingConfig = safeParse<AcademicTestConfig>(existing.configJson, config)
        const existingDurationMin = existingConfig.durationMin > 0 ? existingConfig.durationMin : config.durationMin
        const stillValid = Date.now() - existing.startedAt.getTime() < (existingDurationMin + 5) * 60_000
        if (stillValid) return NextResponse.json({ attemptId: existing.id, resumed: true })
        await db.attempt.update({ where: { id: existing.id }, data: { status: 'ABANDONED' } })
      }

      const ids = await db.academicQuestion.findMany({
        where: { paperId: paper.id, ...ACADEMIC_SELECTABLE_QUESTION },
        select: { id: true },
      })
      const chosen = shuffle(ids.map(q => q.id)).slice(0, config.count)
      if (chosen.length < PRACTICE_MIN_QUESTIONS) {
        return NextResponse.json({ error: 'Not enough verified questions available.' }, { status: 409 })
      }

      const attempt = await db.attempt.create({
        data: {
          guestId,
          title,
          examLabel: `${course.title}${paper.paperCode ? ` · ${paper.paperCode}` : ''}`,
          configJson: JSON.stringify(config),
          questionIdsJson: JSON.stringify(chosen),
          answersJson: JSON.stringify({}),
          status: 'IN_PROGRESS',
          source: 'ACADEMIC',
          academicCourseId: course.id,
          academicPaperId: paper.id,
        },
      })
      return NextResponse.json({ attemptId: attempt.id, resumed: false })
    }

    // ── LOCKED TOPIC practice ────────────────────────────────────────────────
    if (!academicTopicId) return NextResponse.json({ error: 'academicTopicId is required for topic practice' }, { status: 400 })
    const topic = await db.academicTopic.findUnique({
      where: { id: academicTopicId },
      include: {
        unit: { include: { paper: { include: { semester: { include: { course: true } } } } } },
      },
    })
    if (!topic) return NextResponse.json({ error: 'Topic not found' }, { status: 404 })
    const paper = topic.unit.paper
    const course = paper.semester.course

    if (!canPracticeInCourse(course, viewer)) {
      return NextResponse.json({ error: 'Topic not found' }, { status: 404 })
    }

    const available = await db.academicQuestion.count({ where: { topicId: topic.id, ...ACADEMIC_SELECTABLE_QUESTION } })
    if (available < PRACTICE_MIN_QUESTIONS) {
      return NextResponse.json(
        { error: 'Not enough verified questions for this topic yet — try the paper practice instead.' },
        { status: 409 },
      )
    }

    // EXAM-LOCK-1 preset gate — identical rule to the government topic practice.
    if (durationMin === undefined) {
      return NextResponse.json(
        { error: 'Choose a practice duration (30, 60, 90 or 120 minutes) before starting a topic test.' },
        { status: 400 },
      )
    }
    if (!isTopicPracticeDuration(durationMin)) {
      return NextResponse.json(
        { error: 'Invalid practice duration — choose 30, 60, 90 or 120 minutes.' },
        { status: 400 },
      )
    }

    const count = Math.min(10, available)
    // Custom practice timing ONLY overrides the duration; the paper's real
    // marking scheme (marks per question, negative marking) is preserved.
    const config: AcademicTestConfig = {
      count,
      durationMin,
      marksPerQuestion: paper.marksPerQuestion,
      negativeMark: paper.negativeMark,
      timingMode: TOPIC_PRACTICE_TIMING_MODE,
    }
    const title = `${topic.title} — Topic Practice`

    const existing = await db.attempt.findFirst({
      where: { guestId, status: 'IN_PROGRESS', title },
      orderBy: { startedAt: 'desc' },
    })
    if (existing) {
      const existingConfig = safeParse<AcademicTestConfig>(existing.configJson, config)
      const existingDurationMin = existingConfig.durationMin > 0 ? existingConfig.durationMin : config.durationMin
      const stillValid = Date.now() - existing.startedAt.getTime() < (existingDurationMin + 5) * 60_000
      if (stillValid) return NextResponse.json({ attemptId: existing.id, resumed: true })
      await db.attempt.update({ where: { id: existing.id }, data: { status: 'ABANDONED' } })
    }

    const ids = await db.academicQuestion.findMany({
      where: { topicId: topic.id, ...ACADEMIC_SELECTABLE_QUESTION },
      select: { id: true },
    })
    const chosen = shuffle(ids.map(q => q.id)).slice(0, config.count)
    if (chosen.length < PRACTICE_MIN_QUESTIONS) {
      return NextResponse.json({ error: 'Not enough verified questions available.' }, { status: 409 })
    }

    const attempt = await db.attempt.create({
      data: {
        guestId,
        title,
        examLabel: `${course.title} · ${paper.title}`,
        configJson: JSON.stringify(config),
        questionIdsJson: JSON.stringify(chosen),
        answersJson: JSON.stringify({}),
        status: 'IN_PROGRESS',
        source: 'ACADEMIC',
        academicCourseId: course.id,
        academicPaperId: paper.id,
        academicTopicId: topic.id,
      },
    })
    return NextResponse.json({ attemptId: attempt.id, resumed: false })
  } catch (err) {
    console.error('[api/academic/tests/start]', err)
    return NextResponse.json({ error: 'Could not start the academic practice' }, { status: 500 })
  }
}
