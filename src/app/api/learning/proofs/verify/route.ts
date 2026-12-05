import { NextRequest, NextResponse } from 'next/server'
import { createHash } from 'crypto'
import { rateLimited } from '@/lib/learning/scope'
import { verifyProofByToken } from '@/lib/learning/proof-service'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// GET /api/learning/proofs/verify?code=… — token-based proof verification.
//
// PUBLIC-BY-TOKEN: a verification link works only when the learner explicitly
// consented to sharing (the code is issued once at share time; only its
// SHA-256 hash is stored). There is no public profile and no searchable
// directory — a verification reveals only the claim facts of the ONE proof
// the code belongs to, and nothing else.
//
// What verification returns: integrity (content hash recomputed over the
// stored canonical claim), lifecycle status (revoked / superseded), the honest
// CURRENT truth of the underlying assessment (re-read from the mastery tables
// — read-only; verification never triggers recomputation and never writes to
// the learner's data), staleness facts, and the frozen claim.
//
// What verification NEVER returns: attempt records, answer keys, learner
// identities, other proofs, or any learner-owned payload.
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
    if (rateLimited(`proof-verify:${codeKey}`, 30, 300_000)) {
      return NextResponse.json({ error: 'Too many verification attempts for this code. Try again later.' }, { status: 429 })
    }

    const result = await verifyProofByToken(code, new Date())
    if (!result.ok) {
      return NextResponse.json({ error: result.message }, { status: 404 })
    }
    return NextResponse.json({ verification: result.verification }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    console.error('[api/learning/proofs/verify]', err)
    return NextResponse.json({ error: 'The proof could not be verified. Try again.' }, { status: 500 })
  }
}
