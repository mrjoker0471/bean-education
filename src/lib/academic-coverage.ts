// ─── ACADEMIC-CATALOG-1 — Coverage Intelligence: academic view ────────────────
// Aggregate-only coverage over the academic question bank, mirroring the
// discipline of exam-coverage.ts:
//   • every number comes from a real Prisma count/groupBy — never guessed;
//   • eligibility is always computed from UNFILTERED verified counts;
//   • filters only scope which rows appear, never the eligibility math;
//   • responses are aggregate-only — no question text, no review metadata,
//     no curator identities;
//   • government-exam coverage (exam-coverage.ts) and academic coverage are
//     reported SEPARATELY — no merged cross-domain totals exist anywhere.

import { db } from '@/lib/db'
import { PRACTICE_MIN_QUESTIONS, eligibilityFor, normalizePagination } from '@/lib/exam-coverage'

export { PRACTICE_MIN_QUESTIONS }

// Shared pagination contract (same bounds as the government coverage view).
export function normalizeAcademicPagination(limit?: number, offset?: number): { limit: number; offset: number } {
  return normalizePagination({ limit, offset })
}

// ─── Paper rows ──────────────────────────────────────────────────────────────

export interface AcademicPaperCoverageCounters {
  original: number
  aiGenerated: number
  imported: number
  verified: number
  unverified: number
  rejected: number
}

/** Aggregate counters for one paper (single grouped query). */
export async function getAcademicPaperCounters(paperId: string): Promise<AcademicPaperCoverageCounters> {
  const bySourceType = await db.academicQuestion.groupBy({
    by: ['sourceType'],
    where: { paperId },
    _count: { _all: true },
  })
  const byStatus = await db.academicQuestion.groupBy({
    by: ['verificationStatus'],
    where: { paperId },
    _count: { _all: true },
  })
  const srcOf = (t: string) => bySourceType.find(r => r.sourceType === t)?._count._all ?? 0
  const stOf = (s: string) => byStatus.find(r => r.verificationStatus === s)?._count._all ?? 0
  return {
    original: srcOf('ORIGINAL'),
    aiGenerated: srcOf('AI_GENERATED'),
    imported: srcOf('IMPORTED'),
    verified: stOf('VERIFIED'),
    unverified: stOf('UNVERIFIED'),
    rejected: stOf('REJECTED'),
  }
}

/**
 * Coverage rows for the academic workspace, optionally scoped to a course.
 * Eligibility always from the paper's UNFILTERED verified count.
 */
export async function listAcademicCoveragePapers(options: {
  courseSlug?: string
  limit?: number
  offset?: number
}): Promise<{ rows: import('@/lib/types').AcademicCoveragePaperRow[]; total: number }> {
  const { limit, offset } = normalizeAcademicPagination(options.limit, options.offset)
  const courseWhere = options.courseSlug ? { slug: options.courseSlug } : undefined

  const papers = await db.academicPaper.findMany({
    where: courseWhere ? { semester: { course: courseWhere } } : undefined,
    orderBy: [{ semesterId: 'asc' }, { order: 'asc' }],
    include: {
      semester: { include: { course: { select: { slug: true, title: true } } } },
    },
  })
  const total = papers.length
  const page = papers.slice(offset, offset + limit)

  const rows: import('@/lib/types').AcademicCoveragePaperRow[] = []
  for (const paper of page) {
    const c = await getAcademicPaperCounters(paper.id)
    rows.push({
      paperId: paper.id,
      paperTitle: paper.title,
      paperCode: paper.paperCode,
      courseSlug: paper.semester.course.slug,
      courseTitle: paper.semester.course.title,
      semesterNumber: paper.semester.semesterNumber,
      original: c.original,
      aiGenerated: c.aiGenerated,
      imported: c.imported,
      verified: c.verified,
      unverified: c.unverified,
      rejected: c.rejected,
      practiceEligible: eligibilityFor(c.verified) === 'READY',
    })
  }
  return { rows, total }
}

// ─── Paper drill-down (units → topics) ───────────────────────────────────────

export async function getAcademicCoveragePaperDetail(paperId: string): Promise<import('@/lib/types').AcademicCoveragePaperDetail | null> {
  const paper = await db.academicPaper.findUnique({
    where: { id: paperId },
    include: {
      semester: { include: { course: { select: { slug: true, title: true } } } },
      units: { orderBy: { order: 'asc' }, include: { topics: { orderBy: { order: 'asc' } } } },
    },
  })
  if (!paper) return null

  const counters = await getAcademicPaperCounters(paper.id)
  const unitRows: import('@/lib/types').AcademicCoveragePaperDetail['units'] = []
  for (const unit of paper.units) {
    const topicRows: import('@/lib/types').AcademicCoverageTopicRow[] = []
    for (const topic of unit.topics) {
      const byStatus = await db.academicQuestion.groupBy({
        by: ['verificationStatus'],
        where: { topicId: topic.id },
        _count: { _all: true },
      })
      const bySource = await db.academicQuestion.groupBy({
        by: ['sourceType'],
        where: { topicId: topic.id },
        _count: { _all: true },
      })
      const stOf = (s: string) => byStatus.find(r => r.verificationStatus === s)?._count._all ?? 0
      const srcOf = (t: string) => bySource.find(r => r.sourceType === t)?._count._all ?? 0
      const verified = stOf('VERIFIED')
      topicRows.push({
        topicId: topic.id,
        topicTitle: topic.title,
        unitTitle: unit.title,
        paperId: paper.id,
        paperTitle: paper.title,
        original: srcOf('ORIGINAL'),
        aiGenerated: srcOf('AI_GENERATED'),
        imported: srcOf('IMPORTED'),
        verified,
        unverified: stOf('UNVERIFIED'),
        rejected: stOf('REJECTED'),
        practiceEligible: eligibilityFor(verified) === 'READY',
      })
    }
    // Unit-level aggregates from one grouped query (not summed from topics —
    // questions may sit directly under a unit without a topic).
    const unitByStatus = await db.academicQuestion.groupBy({
      by: ['verificationStatus'],
      where: { unitId: unit.id },
      _count: { _all: true },
    })
    const ustOf = (s: string) => unitByStatus.find(r => r.verificationStatus === s)?._count._all ?? 0
    unitRows.push({
      id: unit.id,
      title: unit.title,
      verified: ustOf('VERIFIED'),
      unverified: ustOf('UNVERIFIED'),
      rejected: ustOf('REJECTED'),
      topics: topicRows,
    })
  }

  return {
    paper: {
      paperId: paper.id,
      paperTitle: paper.title,
      paperCode: paper.paperCode,
      courseSlug: paper.semester.course.slug,
      courseTitle: paper.semester.course.title,
      semesterNumber: paper.semester.semesterNumber,
      ...counters,
      practiceEligible: eligibilityFor(counters.verified) === 'READY',
    },
    units: unitRows,
  }
}

// ─── Learner-facing verified counts (aggregate-only) ─────────────────────────

/** Verified-question count for one paper (learner catalogue responses). */
export async function verifiedCountForPaper(paperId: string): Promise<number> {
  return db.academicQuestion.count({ where: { paperId, verificationStatus: 'VERIFIED' } })
}

/** Verified-question count for one academic topic (learner catalogue responses). */
export async function verifiedCountForTopic(topicId: string): Promise<number> {
  return db.academicQuestion.count({ where: { topicId, verificationStatus: 'VERIFIED' } })
}
