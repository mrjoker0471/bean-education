// ─── BEAN Teacher Intelligence Studio (TIS-1): class evidence aggregate ───────
// GET /api/teach/class-evidence?classSessionId=…
// Consent-gated, aggregate-first class learning evidence for the teacher's OWN
// class. Ownership: the class must belong to the APPROVED TeacherProfile
// resolved from the session cookie — a stranger's class is an honest 404.
// Every byte of the payload is counts/distributions/reasons (the aggregate-only
// schema in dto.ts); no per-learner row or identifier can be represented.

import { NextRequest, NextResponse } from 'next/server'
import { requireApprovedTeacher } from '@/lib/teach'
import { buildClassEvidence } from '@/lib/teacher-intelligence/service'
import { rateLimited } from '@/lib/rate-limit'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function GET(req: NextRequest) {
  const guard = await requireApprovedTeacher()
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status })

  const classSessionId = req.nextUrl.searchParams.get('classSessionId') ?? ''
  if (!classSessionId || classSessionId.length > 64) {
    return NextResponse.json({ error: 'A classSessionId is required.' }, { status: 400 })
  }

  // Per-owner rate limit (fixed-window, scope.ts limiter convention).
  if (rateLimited(`class-evidence:${guard.profile.id}`, 30, 60_000)) {
    return NextResponse.json({ error: 'Too many requests — retry shortly.' }, { status: 429 })
  }

  try {
    const result = await buildClassEvidence(classSessionId, guard.student.id, guard.student.role)
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status })
    return NextResponse.json(result.data, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    console.error('[teach/class-evidence]', err)
    return NextResponse.json({ error: 'Class evidence could not be loaded right now.' }, { status: 500 })
  }
}
