import { NextRequest, NextResponse } from 'next/server'
import { createHash } from 'crypto'
import { rateLimited } from '@/lib/learning/scope'
import { verifyPassportByToken } from '@/lib/learning/passport-service'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// GET /api/learning/passport/verify?code=… — token-based passport verification.
//
// PUBLIC-BY-TOKEN: verification works only while the learner has explicitly
// consented to sharing (the code is issued once at share time; only its
// SHA-256 hash is stored). There is no public profile and no searchable
// directory — a verification reveals only the CURRENT facts of the records
// in this learner's passport, and nothing else.
//
// STRICTLY READ-ONLY: verification never recomputes mastery and never writes
// to the learner's data (the same contract as proof verification). It re-reads
// the persisted current state and reports, per record: lifecycle status now
// (revoked/superseded detected, not hidden), the honest current truth of the
// underlying assessment, evidence supersession, expiry-derived credential
// states (ACTIVE / EXPIRED / REVOKED — a stored ISSUED past its expiry is
// never reported active), and integrity recomputation for every claim.
//
// What verification NEVER returns: attempt records, answer keys, learner
// identities, share codes, or any learner-owned payload beyond the passport's
// own record facts.
//
// Rate limited per presented code (bounded, in-memory). Always no-store.

const CODE_PATTERN = /^[A-Za-z0-9_-]{16,128}$/

export async function GET(req: NextRequest) {
  try {
    const url = new URL(req.url)
    const code = url.searchParams.get('code') ?? ''
    if (!code || !CODE_PATTERN.test(code)) {
      return NextResponse.json({ error: 'A valid verification code is required.' }, { status: 400 })
    }

    // Bounded per-code rate limiting — keyed by a hash prefix so raw codes
    // never sit in memory.
    const codeKey = createHash('sha256').update(code, 'utf8').digest('hex').slice(0, 24)
    if (rateLimited(`passport-verify:${codeKey}`, 30, 300_000)) {
      return NextResponse.json({ error: 'Too many verification attempts for this code. Try again later.' }, { status: 429 })
    }

    const result = await verifyPassportByToken(code, new Date())
    if (!result.ok) {
      return NextResponse.json({ error: result.message }, { status: 404 })
    }
    return NextResponse.json({ verification: result.verification }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    console.error('[api/learning/passport/verify]', err)
    return NextResponse.json({ error: 'The passport could not be verified. Try again.' }, { status: 500 })
  }
}
