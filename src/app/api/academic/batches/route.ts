// ─── ACADEMIC-CATALOG-1 — academic import history (curator-only) ─────────────
// GET /api/academic/batches — last 50 academic import batches with their first
// 10 row errors each (mirrors /api/pyq/batches).

import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requirePyqCurator } from '@/lib/roles'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function GET() {
  try {
    const guard = await requirePyqCurator()
    if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status })

    const batches = await db.academicImportBatch.findMany({
      orderBy: { createdAt: 'desc' },
      take: 50,
    })

    return NextResponse.json({
      batches: batches.map(b => ({
        id: b.id,
        paperTitle: b.paperTitle,
        courseTitle: b.courseTitle,
        fileName: b.fileName,
        sourceCitation: b.sourceCitation,
        importedBy: b.importedBy,
        totalRows: b.totalRows,
        createdCount: b.createdCount,
        duplicateCount: b.duplicateCount,
        failedCount: b.failedCount,
        errors: safeParseErrors(b.errorsJson).slice(0, 10),
        createdAt: b.createdAt.toISOString(),
      })),
    })
  } catch (err) {
    console.error('[api/academic/batches GET]', err)
    return NextResponse.json({ error: 'Failed to load academic import history' }, { status: 500 })
  }
}

function safeParseErrors(errorsJson: string | null): Array<{ row: number; error: string }> {
  if (!errorsJson) return []
  try {
    const parsed = JSON.parse(errorsJson)
    return Array.isArray(parsed) ? parsed.map(e => ({ row: Number(e.row), error: String(e.error) })) : []
  } catch {
    return []
  }
}
