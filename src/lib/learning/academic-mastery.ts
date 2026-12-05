// ─── Deterministic ACADEMIC topic mastery (LEARNING-INTELLIGENCE-FOUNDATION-1) ─
// The academic catalogue's evidence-backed counterpart of the Phase 3B exam
// mastery engine. Identical deterministic semantics, separate table:
//
//   • Evidence unit = DISTINCT answered AcademicQuestions per AcademicTopic.
//   • The LATEST outcome per question wins (attempts stream oldest → newest in
//     deterministic (startedAt, id) pages — no rolling window, no gaps).
//   • Unanswered / out-of-range selections are skipped (no outcome).
//   • Fewer than MIN_EVIDENCE_QUESTIONS distinct answers ⇒ INSUFFICIENT_EVIDENCE.
//   • Bands: ≥80 STRONG, ≥60 DEVELOPING, else LEARNING; a real regression
//     (latest attempt < 60 after a band) ⇒ NEEDS_REVISION. NOT_ASSESSED is the
//     honest absence of a row — never persisted, never fabricated.
//
// Only `source = 'ACADEMIC'` attempts contribute. Rows live in the dedicated
// `AcademicTopicMastery` table — `TopicMastery` (exam catalogue) is never
// touched, and no LLM or client input can write any of this.

import { db } from '@/lib/db'
import { safeParse } from '@/lib/serialize'
import {
  accumulateTopicEvidence,
  accuracyOf,
  mapMasteryStatus,
  type AttemptForEvidence,
  type ScoredQuestionMeta,
  type TopicEvidence,
} from './mastery'

export const ACADEMIC_EVIDENCE_PAGE_SIZE = 200
const ACADEMIC_QUESTION_CHUNK = 500

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, size + i))
  return out
}

interface AcademicAttemptRow {
  id: string
  startedAt: Date
  submittedAt: Date | null
  questionIdsJson: string
  answersJson: string | null
}

/**
 * Recompute AcademicTopicMastery rows for the given owner across ALL submitted
 * ACADEMIC attempts (evidence only grows). When `academicTopicIds` is given,
 * only those topics are rewritten — evidence is still built from every attempt
 * so per-question latest outcomes stay globally correct.
 */
export async function recomputeAcademicTopicMastery(
  guestId: string,
  academicTopicIds?: string[],
): Promise<{ updated: number }> {
  const evidence = new Map<string, TopicEvidence>()

  let cursorId: string | undefined
  for (;;) {
    const page: AcademicAttemptRow[] = await db.attempt.findMany({
      where: { guestId, status: { in: ['SUBMITTED', 'TIMED_OUT'] }, source: 'ACADEMIC' },
      select: { id: true, startedAt: true, submittedAt: true, questionIdsJson: true, answersJson: true },
      orderBy: [{ startedAt: 'asc' }, { id: 'asc' }],
      ...(cursorId ? { cursor: { id: cursorId }, skip: 1 } : {}),
      take: ACADEMIC_EVIDENCE_PAGE_SIZE,
    })
    if (page.length === 0) break

    // Resolve academic question metadata for THIS page only (bounded per page).
    const pageQuestionIds = new Set<string>()
    for (const a of page) for (const id of safeParse<string[]>(a.questionIdsJson, [])) pageQuestionIds.add(id)
    const metaById = new Map<string, ScoredQuestionMeta>()
    for (const ids of chunk([...pageQuestionIds], ACADEMIC_QUESTION_CHUNK)) {
      const rows = await db.academicQuestion.findMany({
        where: { id: { in: ids } },
        select: { id: true, topicId: true, correctIndex: true, optionsJson: true },
      })
      for (const r of rows) {
        metaById.set(r.id, {
          id: r.id,
          topicId: r.topicId,
          correctIndex: r.correctIndex,
          optionCount: safeParse<string[]>(r.optionsJson ?? '', []).length,
        })
      }
    }

    const evidenceAttempts: AttemptForEvidence[] = page.map(a => ({
      id: a.id,
      startedAt: a.startedAt,
      submittedAt: a.submittedAt,
      questionIds: safeParse<string[]>(a.questionIdsJson, []),
      answers: safeParse<Record<string, number>>(a.answersJson ?? '{}', {}),
      questions: safeParse<string[]>(a.questionIdsJson, [])
        .map(id => metaById.get(id))
        .filter((q): q is ScoredQuestionMeta => !!q && !!q.topicId),
    }))
    accumulateTopicEvidence(evidence, evidenceAttempts)

    cursorId = page[page.length - 1].id
    if (page.length < ACADEMIC_EVIDENCE_PAGE_SIZE) break
  }

  const targets = academicTopicIds
    ? [...evidence.entries()].filter(([topicId]) => academicTopicIds.includes(topicId))
    : [...evidence.entries()]
  if (targets.length === 0) return { updated: 0 }

  const targetIds = targets.map(([topicId]) => topicId)
  const [topics, prevRows] = await Promise.all([
    db.academicTopic.findMany({
      where: { id: { in: targetIds } },
      select: { id: true, title: true, unit: { select: { paper: { select: { semester: { select: { course: { select: { title: true } } } } } } } } },
    }),
    db.academicTopicMastery.findMany({ where: { guestId, academicTopicId: { in: targetIds } }, select: { academicTopicId: true, status: true } }),
  ])
  const topicById = new Map(topics.map(t => [t.id, t]))
  const prevByTopic = new Map(prevRows.map(r => [r.academicTopicId, r.status]))

  let updated = 0
  for (const [topicId, ev] of targets) {
    const topic = topicById.get(topicId)
    if (!topic) continue // academic topic vanished — nothing to label
    const { accuracy, correctDistinct, distinct } = accuracyOf(ev)
    const prev = prevByTopic.get(topicId) ?? null
    const { status, statusReason } = mapMasteryStatus(ev, prev)
    const data = {
      topicName: topic.title,
      courseLabel: topic.unit.paper.semester.course.title,
      status,
      statusReason,
      accuracy,
      evidenceQuestions: distinct,
      attemptCount: ev.attemptCount,
      correctDistinct,
      lastActivityAt: ev.lastAttemptAt,
    }
    await db.academicTopicMastery.upsert({
      where: { guestId_academicTopicId: { guestId, academicTopicId: topicId } },
      create: { guestId, academicTopicId: topicId, ...data },
      update: data,
    })
    updated++
  }
  return { updated }
}
