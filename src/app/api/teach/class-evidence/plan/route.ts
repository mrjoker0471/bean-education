// ─── BEAN Teacher Intelligence Studio (TIS-1): teacher plan mutations ─────────
// POST /api/teach/class-evidence/plan
// ADD / UPDATE / STATUS / REORDER for the teacher-owned reteach plan of the
// teacher's OWN class. Topics enter ONLY from the evidence-backed priority
// list (enforced server-side — never a free-typed topic). Every mutation is
// audited in the same transaction (append-only TeacherIntelAuditEvent).

import { NextRequest, NextResponse } from 'next/server'
import { sameOrigin } from '@/lib/auth'
import { requireApprovedTeacher } from '@/lib/teach'
import { applyPlanAction } from '@/lib/teacher-intelligence/service'
import { tisPlanActionSchema } from '@/lib/teacher-intelligence/dto'
import { rateLimited } from '@/lib/rate-limit'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return NextResponse.json({ error: 'Cross-origin request blocked' }, { status: 403 })

  const guard = await requireApprovedTeacher()
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status })

  if (rateLimited(`class-evidence-plan:${guard.profile.id}`, 30, 60_000)) {
    return NextResponse.json({ error: 'Too many requests — retry shortly.' }, { status: 429 })
  }

  const body = await req.json().catch(() => null)
  const parsed = tisPlanActionSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid plan action.' }, { status: 400 })
  }

  try {
    const result = await applyPlanAction(undefined, guard.student.id, guard.student.role, parsed.data)
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status })
    return NextResponse.json(result.data, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    console.error('[teach/class-evidence/plan]', err)
    return NextResponse.json({ error: 'The plan could not be updated right now.' }, { status: 500 })
  }
}
