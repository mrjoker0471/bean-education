// ─── ACADEMIC-CATALOG-1 — structured academic import (curator-only) ──────────
// POST /api/academic/import — an authorised PYQ_CURATOR or ADMIN imports a
// structured JSON file of academic questions into the academic bank with a
// full audit trail (AcademicImportBatch). Mirrors /api/pyq/import discipline:
//
//   • Every created row is sourceType-per-input + verificationStatus
//     'UNVERIFIED'. This endpoint NEVER creates VERIFIED rows — only the
//     human curator review route may verify. AI never self-reviews.
//   • Duplicate detection is content-based (academicHash over normalized text
//     + options + key); duplicates are counted, never re-inserted.
//   • Wrong foreign ids (unit/topic that do not exist or do not belong to the
//     resolved paper) fail the ROW honestly — not silently dropped.
//   • IMPORTED rows require a sourceRef citation; no fabricated papers,
//     years, publishers, answers or citations; no scraping copyrighted papers.
//   • The batch audit row exists even if every row fails.

import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { sameOrigin } from '@/lib/auth'
import { requirePyqCurator } from '@/lib/roles'
import { z } from 'zod'
import {
  ACADEMIC_LIMITS,
  academicCanonicalSlug,
  computeAcademicHash,
  validateAcademicItem,
  type AcademicItemInput,
} from '@/lib/academic'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const bodySchema = z.object({
  paperId: z.string().min(1, 'paperId is required — academic questions attach to a real academic paper'),
  fileName: z.string().min(1, 'fileName is required').max(200),
  sourceCitation: z.string().max(ACADEMIC_LIMITS.sourceRefMax).optional(),
  items: z.array(z.record(z.string(), z.unknown()))
    .min(1, 'items must contain at least 1 row')
    .max(ACADEMIC_LIMITS.itemsMaxPerImport, `items is capped at ${ACADEMIC_LIMITS.itemsMaxPerImport} rows per import`),
})

interface ImportError { row: number; error: string }

export async function POST(req: NextRequest) {
  try {
    if (!sameOrigin(req)) return NextResponse.json({ error: 'Invalid origin' }, { status: 403 })
    const parsed = bodySchema.safeParse(await req.json())
    if (!parsed.success) {
      const detail = parsed.error.issues.map(i => `${i.path.join('.') || 'body'}: ${i.message}`).join('; ')
      return NextResponse.json({ error: `Invalid request — ${detail}` }, { status: 400 })
    }
    const { paperId, fileName, sourceCitation, items } = parsed.data

    // ── Role gate: academic imports are a curator/admin action — no guest or
    //    plain-student path (identical to the government PYQ import) ──
    const guard = await requirePyqCurator()
    if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status })
    const importedBy = guard.student.id

    // ── Resolve the academic paper (and its course for the audit row) ──
    const paper = await db.academicPaper.findUnique({
      where: { id: paperId },
      include: { semester: { include: { course: true } } },
    })
    if (!paper) {
      return NextResponse.json({ error: 'Unknown paperId — academic rows must attach to a paper that exists in the academic catalogue.' }, { status: 400 })
    }
    const course = paper.semester.course

    // ── Pre-load referenced units/topics so rows can be validated honestly ──
    const unitRefs = distinctRefs(items, 'unitId')
    const topicRefs = distinctRefs(items, 'topicId')
    const [units, topics] = await Promise.all([
      unitRefs.length ? db.academicUnit.findMany({ where: { id: { in: unitRefs } } }) : Promise.resolve([]),
      topicRefs.length ? db.academicTopic.findMany({ where: { id: { in: topicRefs } }, include: { unit: true } }) : Promise.resolve([]),
    ])
    const unitById = new Map(units.map(u => [u.id, u]))
    const topicById = new Map(topics.map(t => [t.id, t]))

    // ── Batch row first: the audit trail exists even if every row fails ──
    const batch = await db.academicImportBatch.create({
      data: {
        courseId: course.id,
        semesterId: paper.semesterId,
        paperId: paper.id,
        paperTitle: paper.title,
        courseTitle: course.title,
        fileName,
        sourceCitation: sourceCitation?.trim() || null,
        importedBy,
        totalRows: items.length,
      },
    })

    // ── Per-row pipeline: validate → hash → dedupe → resolve FKs → create ──
    let createdCount = 0, duplicateCount = 0, failedCount = 0
    const errors: ImportError[] = []
    // A paper's duplicate space is the paper itself: the same question may
    // legitimately exist in another paper; within a paper it is a duplicate.
    const seenHashes = new Set<string>()

    for (let rowIndex = 0; rowIndex < items.length; rowIndex++) {
      const item = items[rowIndex] as AcademicItemInput
      const fail = (error: string) => {
        failedCount++
        errors.push({ row: rowIndex, error })
      }

      // 1. Pure row validation (lengths, enums, answer-key range, provenance)
      const validation = validateAcademicItem(item)
      if (!validation.ok) {
        fail(validation.error)
        continue
      }

      // 2. Optional unit/topic ids — existence + paper membership, honest failures
      let unitId: string | null = null
      let topicId: string | null = null
      if (typeof item.unitId === 'string' && item.unitId.trim()) {
        const unit = unitById.get(item.unitId.trim())
        if (!unit) { fail('unitId does not exist in the academic catalogue'); continue }
        if (unit.paperId !== paper.id) { fail('unitId belongs to a different paper'); continue }
        unitId = unit.id
      }
      if (typeof item.topicId === 'string' && item.topicId.trim()) {
        const topic = topicById.get(item.topicId.trim())
        if (!topic) { fail('topicId does not exist in the academic catalogue'); continue }
        if (topic.unit.paperId !== paper.id) { fail('topicId belongs to a different paper'); continue }
        if (unitId && topic.unitId !== unitId) { fail('topicId does not belong to the provided unitId'); continue }
        // A topic implies its unit even when the row did not name it.
        unitId = topic.unitId
        topicId = topic.id
      }

      // 3. Content hash + duplicate detection (counted, never re-inserted)
      const text = (item.text as string).trim()
      const options = (item.options as string[]).map(o => o.trim())
      const correctIndex = item.correctIndex as number
      const academicHash = computeAcademicHash(text, options, correctIndex)
      if (seenHashes.has(academicHash)) { duplicateCount++; continue }
      const existing = await db.academicQuestion.findFirst({
        where: { paperId: paper.id, academicHash },
        select: { id: true },
      })
      if (existing) { duplicateCount++; continue }
      seenHashes.add(academicHash)

      // 4. Create as UNVERIFIED — verification is a separate reviewed workflow
      const sourceType = typeof item.sourceType === 'string' && item.sourceType ? item.sourceType : 'IMPORTED'
      const language = typeof item.language === 'string' && item.language.trim() ? item.language.trim() : 'English'
      try {
        await db.academicQuestion.create({
          data: {
            paperId: paper.id,
            unitId,
            topicId,
            canonicalSlug: academicCanonicalSlug(paper.id, rowIndex),
            text,
            optionsJson: JSON.stringify(options),
            correctIndex,
            explanation: typeof item.explanation === 'string' ? item.explanation.trim() : '',
            difficulty: typeof item.difficulty === 'string' ? item.difficulty : 'MEDIUM',
            language,
            sourceType,
            sourcePaper: paper.title,
            year: typeof item.year === 'number' ? item.year : null,
            questionNumber: typeof item.questionNumber === 'string' && item.questionNumber.trim() ? item.questionNumber.trim() : null,
            sourceRef: typeof item.sourceRef === 'string' && item.sourceRef.trim() ? item.sourceRef.trim() : null,
            importBatchId: batch.id,
            verificationStatus: 'UNVERIFIED',
            academicHash,
            createdBy: importedBy,
          },
        })
        createdCount++
      } catch (err) {
        console.error(`[api/academic/import] row ${rowIndex} create failed:`, err)
        fail('database error while creating the question row')
      }
    }

    // ── Persist counts + per-row audit, then report honestly ──
    await db.academicImportBatch.update({
      where: { id: batch.id },
      data: {
        createdCount,
        duplicateCount,
        failedCount,
        errorsJson: errors.length ? JSON.stringify(errors) : null,
      },
    })

    return NextResponse.json({
      batchId: batch.id,
      totalRows: items.length,
      createdCount,
      duplicateCount,
      failedCount,
      errors: errors.slice(0, 20),
    })
  } catch (err) {
    console.error('[api/academic/import]', err)
    return NextResponse.json({ error: 'Import failed — please try again.' }, { status: 500 })
  }
}

function distinctRefs(items: Record<string, unknown>[], field: 'unitId' | 'topicId'): string[] {
  const set = new Set<string>()
  for (const item of items) {
    const v = item[field]
    if (typeof v === 'string' && v.trim()) set.add(v.trim())
  }
  return [...set]
}
