// ─── BEAN Education Research Intelligence (ERI-1): fixed question catalogue ───
// GET /api/research/questions — the CLOSED catalogue of reviewed research
// questions with their methodology metadata (population definition, observation
// window, missing-evidence treatment, limitations). Administrator-only: the
// governed research workspace is an internal preview surface, not a public or
// external-researcher API (audit §18). No data is computed here — methodology
// only — so this route never touches learner evidence.

import { NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/teach'
import { buildResearchQuestionsPayload } from '@/lib/research-intelligence/service'
import { rateLimited } from '@/lib/rate-limit'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function GET() {
  const guard = await requireAdmin()
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status })
  if (rateLimited(`research-questions:${guard.student.id}`, 30, 60_000)) {
    return NextResponse.json({ error: 'Too many requests — retry shortly.' }, { status: 429 })
  }
  return NextResponse.json(buildResearchQuestionsPayload(), { headers: { 'Cache-Control': 'no-store' } })
}
