// ─── BEAN Teacher Intelligence Studio (TIS-1): learner consent control ────────
// GET  /api/learning/class-evidence-consent — the signed-in learner's own
//        evidence-contribution consent state (purpose
//        CLASSROOM_LEARNING_EVIDENCE_SHARE).
// POST /api/learning/class-evidence-consent { grant: boolean } — grant or
//        withdraw. Withdrawal stops future class aggregation immediately
//        (checked at every aggregation, the CI enqueue/claim precedent).
// Guests cannot consent (identity-bearing consent requires a session); the
// state response stays honest about that. Every change is audited.

import { NextRequest, NextResponse } from 'next/server'
import { sameOrigin, requireStudent } from '@/lib/auth'
import {
  getTisConsentState,
  grantTisConsent,
  withdrawTisConsent,
} from '@/lib/teacher-intelligence/service'
import { TIS_CONSENT_PURPOSE } from '@/lib/teacher-intelligence/constants'
import { tisConsentPostSchema } from '@/lib/teacher-intelligence/dto'
import { rateLimited } from '@/lib/rate-limit'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function GET() {
  const student = await requireStudent()
  if (!student) {
    return NextResponse.json(
      { purpose: TIS_CONSENT_PURPOSE, granted: false, grantedAt: null, withdrawnAt: null, requiresSignIn: true },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  }
  if (rateLimited(`class-consent-read:${student.id}`, 30, 60_000)) {
    return NextResponse.json({ error: 'Too many requests — retry shortly.' }, { status: 429 })
  }
  const state = await getTisConsentState(student.id)
  return NextResponse.json({ ...state, requiresSignIn: false }, { headers: { 'Cache-Control': 'no-store' } })
}

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return NextResponse.json({ error: 'Cross-origin request blocked' }, { status: 403 })
  const student = await requireStudent()
  if (!student) {
    return NextResponse.json({ error: 'Sign in to change your evidence-contribution consent.' }, { status: 401 })
  }
  if (rateLimited(`class-consent:${student.id}`, 10, 60_000)) {
    return NextResponse.json({ error: 'Too many requests — retry shortly.' }, { status: 429 })
  }
  const body = await req.json().catch(() => null)
  const parsed = tisConsentPostSchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: 'Send { grant: true } or { grant: false }.' }, { status: 400 })
  try {
    const state = parsed.data.grant
      ? await grantTisConsent(student.id, student.role)
      : await withdrawTisConsent(student.id, student.role)
    return NextResponse.json({ ...state, requiresSignIn: false }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    console.error('[learning/class-evidence-consent]', err)
    return NextResponse.json({ error: 'Your consent could not be saved right now.' }, { status: 500 })
  }
}
