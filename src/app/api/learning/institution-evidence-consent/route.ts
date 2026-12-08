// ─── Institution Intelligence 1: the learner-side consent surface ────────────
// GET returns the caller's own consent state for purpose
// INSTITUTION_LEARNING_EVIDENCE_SHARE. POST grants or withdraws it
// (idempotent, audited). Withdrawal stops contribution to institution
// aggregates at the very next view. Guests receive an honest
// { requiresSignIn: true } with NO write path — identity-bearing consent
// requires a session (the class-evidence-consent precedent).

import { NextResponse, type NextRequest } from 'next/server'
import { requireStudent, sameOrigin } from '@/lib/auth'
import { rateLimited } from '@/lib/rate-limit'
import { iiConsentPostSchema, II_CONSENT_PURPOSE_DTO } from '@/lib/institution-intelligence/dto'
import {
  getInstitutionConsentState,
  grantInstitutionConsent,
  withdrawInstitutionConsent,
} from '@/lib/institution-intelligence/service'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function GET() {
  const student = await requireStudent()
  if (!student) {
    // Honest guest state — the full consent shape plus requiresSignIn, with
    // NO write path (identity-bearing consent requires a session).
    return NextResponse.json(
      { purpose: II_CONSENT_PURPOSE_DTO, granted: false, grantedAt: null, withdrawnAt: null, requiresSignIn: true },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  }
  const state = await getInstitutionConsentState(student.id)
  return NextResponse.json(state, { headers: { 'Cache-Control': 'no-store' } })
}

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return NextResponse.json({ error: 'Invalid origin' }, { status: 403 })
  const student = await requireStudent()
  if (!student) return NextResponse.json({ error: 'Sign in required' }, { status: 401 })
  if (rateLimited(`ii-consent:${student.id}`, 10, 60_000)) {
    return NextResponse.json({ error: 'Too many requests — slow down.' }, { status: 429 })
  }
  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }
  const parsed = iiConsentPostSchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: 'Body must be { grant: boolean }' }, { status: 400 })
  const state = parsed.data.grant
    ? await grantInstitutionConsent(student.id, student.role)
    : await withdrawInstitutionConsent(student.id, student.role)
  return NextResponse.json(state, { headers: { 'Cache-Control': 'no-store' } })
}
