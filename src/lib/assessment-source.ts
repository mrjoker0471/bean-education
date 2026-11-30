// ─── Shared assessment-source adapter (ACADEMIC-CATALOG-1) ───────────────────
// One dispatch point for "load the questions behind an attempt". The attempt
// lifecycle (runner state, autosave, scoring, result reveal) is source-
// agnostic: it consumes the normalized rows below, and this module resolves
// ids against the right store:
//
//   BANK     → government catalogue `Question` (unchanged behaviour)
//   RIISHE   → AI-generated `RiisheQuestion` set (unchanged behaviour)
//   ACADEMIC → `AcademicQuestion` (new; academic papers/topics never touch
//              the government bank — Question.examId stays a hard FK)
//
// Extracted verbatim from the previous inline branches in
// /api/attempts/[id] and /api/attempts/[id]/result so BANK and RIISHE
// behaviour is preserved exactly while ACADEMIC plugs in as a third arm.

import { db } from '@/lib/db'
import { safeParse } from '@/lib/serialize'

/** Normalized runner question — no answers, no correct index. */
export interface AssessmentRunnerQuestion {
  id: string
  text: string
  options: string[]
  topicName?: string
}

/** Normalized scoring row — the only fields scoreAttempt needs. */
export interface AssessmentScoreRow {
  id: string
  correctIndex: number
  optionCount: number
  topicId: string | null
  topicName: string | null
}

/** Normalized option-count row — the only field autosave merging needs. */
export interface AssessmentOptionCountRow {
  id: string
  optionCount: number
}

/** Normalized result row — revealed only after submission. */
export interface AssessmentResultRow {
  id: string
  text: string
  optionsJson: string
  correctIndex: number
  explanation: string
  topicId: string | null
  topicName: string | null
  sourceType: string
  sourcePaper: string | null
  year: number | null
}

/** The attempt sources the lifecycle understands. */
export type AssessmentSource = 'BANK' | 'RIISHE' | 'ACADEMIC'

export function isAssessmentSource(value: string): value is AssessmentSource {
  return value === 'BANK' || value === 'RIISHE' || value === 'ACADEMIC'
}

function optionCountOf(optionsJson: string | null): number {
  const opts = safeParse<string[]>(optionsJson ?? '', [])
  return Array.isArray(opts) ? opts.length : 0
}

/** Runner view of an attempt's questions (ids ordered as stored). */
export async function loadAssessmentRunnerQuestions(
  source: string,
  questionIdsJson: string,
): Promise<AssessmentRunnerQuestion[]> {
  const ids = safeParse<string[]>(questionIdsJson, [])

  if (source === 'RIISHE') {
    const rows = await db.riisheQuestion.findMany({
      where: { id: { in: ids } },
      select: { id: true, text: true, optionsJson: true, topic: true, order: true },
    })
    const byId = new Map(rows.map(q => [q.id, q]))
    return ids.map(i => byId.get(i)).filter((q): q is NonNullable<typeof q> => !!q).map(q => ({
      id: q.id,
      text: q.text,
      options: safeParse<string[]>(q.optionsJson, []),
      topicName: q.topic ?? undefined,
    }))
  }

  if (source === 'ACADEMIC') {
    const rows = await db.academicQuestion.findMany({
      where: { id: { in: ids } },
      select: { id: true, text: true, optionsJson: true, topic: { select: { title: true } } },
    })
    const byId = new Map(rows.map(q => [q.id, q]))
    return ids.map(i => byId.get(i)).filter((q): q is NonNullable<typeof q> => !!q).map(q => ({
      id: q.id,
      text: q.text,
      options: safeParse<string[]>(q.optionsJson, []),
      topicName: q.topic?.title,
    }))
  }

  const rows = await db.question.findMany({
    where: { id: { in: ids } },
    select: { id: true, text: true, optionsJson: true, topic: { select: { name: true } } },
  })
  const byId = new Map(rows.map(q => [q.id, q]))
  return ids.map(i => byId.get(i)).filter((q): q is NonNullable<typeof q> => !!q).map(q => ({
    id: q.id,
    text: q.text,
    options: safeParse<string[]>(q.optionsJson, []),
    topicName: q.topic?.name,
  }))
}

/** Scoring view of an attempt's questions. */
export async function loadAssessmentScoreRows(
  source: string,
  questionIdsJson: string,
): Promise<AssessmentScoreRow[]> {
  const ids = safeParse<string[]>(questionIdsJson, [])

  if (source === 'RIISHE') {
    const rq = await db.riisheQuestion.findMany({
      where: { id: { in: ids } },
      select: { id: true, correctIndex: true, optionsJson: true, topic: true },
    })
    return rq.map(q => ({
      id: q.id,
      correctIndex: q.correctIndex,
      optionCount: optionCountOf(q.optionsJson),
      topicId: q.topic ? `t:${q.topic}` : null,
      topicName: q.topic ?? null,
    }))
  }

  if (source === 'ACADEMIC') {
    const aq = await db.academicQuestion.findMany({
      where: { id: { in: ids } },
      select: { id: true, correctIndex: true, optionsJson: true, topicId: true, topic: { select: { title: true } } },
    })
    return aq.map(q => ({
      id: q.id,
      correctIndex: q.correctIndex,
      optionCount: optionCountOf(q.optionsJson),
      topicId: q.topicId,
      topicName: q.topic?.title ?? null,
    }))
  }

  const bq = await db.question.findMany({
    where: { id: { in: ids } },
    select: { id: true, correctIndex: true, optionsJson: true, topicId: true, topic: { select: { name: true } } },
  })
  return bq.map(q => ({
    id: q.id,
    correctIndex: q.correctIndex,
    optionCount: optionCountOf(q.optionsJson),
    topicId: q.topicId,
    topicName: q.topic?.name ?? null,
  }))
}

/** Option counts of an attempt's questions (autosave validity bound). */
export async function loadAssessmentOptionCounts(
  source: string,
  ids: string[],
): Promise<Map<string, number>> {
  const counts = new Map<string, number>()

  if (source === 'RIISHE') {
    const rows = await db.riisheQuestion.findMany({ where: { id: { in: ids } }, select: { id: true, optionsJson: true } })
    for (const q of rows) counts.set(q.id, optionCountOf(q.optionsJson))
    return counts
  }

  if (source === 'ACADEMIC') {
    const rows = await db.academicQuestion.findMany({ where: { id: { in: ids } }, select: { id: true, optionsJson: true } })
    for (const q of rows) counts.set(q.id, optionCountOf(q.optionsJson))
    return counts
  }

  const rows = await db.question.findMany({ where: { id: { in: ids } }, select: { id: true, optionsJson: true } })
  for (const q of rows) counts.set(q.id, optionCountOf(q.optionsJson))
  return counts
}

/** Post-submission result view of an attempt's questions. */
export async function loadAssessmentResultRows(
  source: string,
  questionIdsJson: string,
): Promise<AssessmentResultRow[]> {
  const ids = safeParse<string[]>(questionIdsJson, [])

  if (source === 'RIISHE') {
    const rq = await db.riisheQuestion.findMany({ where: { id: { in: ids } } })
    return rq.map(q => ({
      id: q.id,
      text: q.text,
      optionsJson: q.optionsJson,
      correctIndex: q.correctIndex,
      explanation: q.explanation,
      topicId: q.topic ? `t:${q.topic}` : null,
      topicName: q.topic,
      sourceType: 'ORIGINAL',
      sourcePaper: null,
      year: null,
    }))
  }

  if (source === 'ACADEMIC') {
    const aq = await db.academicQuestion.findMany({
      where: { id: { in: ids } },
      select: {
        id: true, text: true, optionsJson: true, correctIndex: true, explanation: true,
        topicId: true, sourceType: true, sourcePaper: true, year: true,
        topic: { select: { title: true } },
      },
    })
    return aq.map(q => ({
      id: q.id,
      text: q.text,
      optionsJson: q.optionsJson,
      correctIndex: q.correctIndex,
      explanation: q.explanation,
      topicId: q.topicId,
      topicName: q.topic?.title ?? null,
      sourceType: q.sourceType,
      sourcePaper: q.sourcePaper,
      year: q.year,
    }))
  }

  const bq = await db.question.findMany({
    where: { id: { in: ids } },
    select: {
      id: true, text: true, optionsJson: true, correctIndex: true, explanation: true,
      topicId: true, sourceType: true, sourcePaper: true, year: true,
      topic: { select: { name: true } },
    },
  })
  return bq.map(q => ({
    id: q.id,
    text: q.text,
    optionsJson: q.optionsJson,
    correctIndex: q.correctIndex,
    explanation: q.explanation,
    topicId: q.topicId,
    topicName: q.topic?.name ?? null,
    sourceType: q.sourceType,
    sourcePaper: q.sourcePaper,
    year: q.year,
  }))
}
