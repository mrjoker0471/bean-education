// ─── BEAN Education Research Intelligence (ERI-1): learner consent control ────
// GET  /api/learning/research-consent — the signed-in learner's own research
//        consent state (purpose RESEARCH_LEARNING_EVIDENCE_SHARE).
// POST /api/learning/research-consent { grant: boolean } — grant or withdraw.
//        Withdrawal excludes the learner from the next eligible research
//        computation (consent is re-read live at every aggregation, the TIS/II
//        precedent). This purpose is SEPARATE from the classroom, institution,
//        teacher-evaluation and passport-sharing purposes — none of them can
//        grant, imply or revoke research consent.
// Guests cannot consent (identity-bearing consent requires a session); the
// state response stays honest about that. Every change is audited to the
// append-only ResearchAuditEvent trail.

import { NextRequest, NextResponse } from 'next/server'
import { sameOrigin, requireStudent } from '@/lib/auth'
import {
  getResearchConsentState,
  grantResearchConsent,
  withdrawResearchConsent,
} from '@/lib/research-intelligence/service'
import { RESEARCH_CONSENT_PURPOSE } from '@/lib/research-intelligence/constants'
import { researchConsentPostSchema } from '@/lib/research-intelligence/dto'
import { rateLimited } from '@/lib/rate-limit'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function GET() {
  const student = await requireStudent()
  if (!student) {
    return NextResponse.json(
      { purpose: RESEARCH_CONSENT_PURPOSE, granted: false, grantedAt: null, withdrawnAt: null, requiresSignIn: true },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  }
  if (rateLimited(`research-consent-read:${student.id}`, 30, 60_000)) {
    return NextResponse.json({ error: 'Too many requests — retry shortly.' }, { status: 429 })
  }
  const state = await getResearchConsentState(student.id)
  return NextResponse.json({ ...state, requiresSignIn: false }, { headers: { 'Cache-Control': 'no-store' } })
}

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return NextResponse.json({ error: 'Cross-origin request blocked' }, { status: 403 })
  const student = await requireStudent()
  if (!student) {
    return NextResponse.json({ error: 'Sign in to change your research contribution consent.' }, { status: 401 })
  }
  if (rateLimited(`research-consent:${student.id}`, 10, 60_000)) {
    return NextResponse.json({ error: 'Too many requests — retry shortly.' }, { status: 429 })
  }
  const body = await req.json().catch(() => null)
  const parsed = researchConsentPostSchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: 'Send { grant: true } or { grant: false }.' }, { status: 400 })
  try {
    const state = parsed.data.grant
      ? await grantResearchConsent(student.id, student.role)
      : await withdrawResearchConsent(student.id, student.role)
    return NextResponse.json({ ...state, requiresSignIn: false }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    console.error('[learning/research-consent]', err)
    return NextResponse.json({ error: 'Your consent could not be saved right now.' }, { status: 500 })
  }
}
