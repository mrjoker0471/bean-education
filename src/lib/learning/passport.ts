// ─── Portable Learning Passport — pure deterministic engine (PLP-1) ─────────────
// DB-free, LLM-free, threshold-free. Every function here is a deterministic
// rule over data that already exists. The passport introduces NO eligibility
// logic of its own: proof inclusion reuses the proof system's documented rule
// (the claim itself was frozen by buildProofClaim against the existing
// engines; inclusion re-checks the CURRENT engine output with the SAME
// constants), and credential inclusion is the stored status plus an honestly
// derived expiry fact.
//
// Canonicalization: the exact recipe the twin and bean-proof-v1 use
// (canonicalJson — keys sorted at every level), so passportHash is
// reproducible across processes and verifiable offline with the embedded
// recipe.

import { createHash } from 'crypto'
import { canonicalJson } from './twin'
import type {
  PassportBodyDTO,
  PassportCredentialEntryDTO,
  PassportCredentialState,
  PassportIntegrityDTO,
} from './passport-dto'
import { PASSPORT_INTEGRITY_ALGORITHM } from './passport-dto'

/**
 * Deterministic pseudonymous learner reference for the PASSPORT — a distinct
 * salt from the proof system's learnerRef (`bean-proof-learner-ref-v1`), so a
 * passport cannot be correlated with an individually shared proof by ref
 * equality. Not reversible, not the raw id.
 */
export function passportLearnerRefFor(guestId: string): string {
  const digest = createHash('sha256').update(`${guestId}:bean-passport-learner-ref-v1`, 'utf8').digest('hex')
  return `bpp_${digest.slice(0, 32)}`
}

/** Canonical body JSON + its integrity hash (the exact bytes a verifier reproduces). */
export function passportBodyJson(body: PassportBodyDTO): string {
  return canonicalJson(body)
}

export function passportBodyHash(body: PassportBodyDTO): string {
  return createHash('sha256').update(passportBodyJson(body), 'utf8').digest('hex')
}

export function passportIntegrity(body: PassportBodyDTO): PassportIntegrityDTO {
  return { algorithm: PASSPORT_INTEGRITY_ALGORITHM, passportHash: passportBodyHash(body) }
}

/**
 * Deterministic id-free stable key for a credential: SHA-256 over the
 * canonical JSON of its display facts. Two assemblies of the same credential
 * produce the same fingerprint; verifiers match on it instead of any
 * internal id.
 */
export function credentialFingerprintFor(entry: Omit<PassportCredentialEntryDTO, 'credentialFingerprint' | 'status'>): string {
  return createHash('sha256')
    .update(
      canonicalJson({
        credentialName: entry.credentialName,
        credentialDescription: entry.credentialDescription,
        issuedDate: entry.issuedDate,
        expiryDate: entry.expiryDate,
        credentialReference: entry.credentialReference,
        issuerName: entry.issuer.name,
      }),
      'utf8',
    )
    .digest('hex')
}

/**
 * The derived current credential truth. The career system stores only
 * ISSUED | REVOKED — expiry is ALWAYS derived here, never stored or
 * rewritten. A stored ISSUED past its expiry is reported EXPIRED, never
 * ACTIVE.
 */
export function deriveCredentialState(
  storedStatus: string,
  expiryDate: string | null,
  now: Date,
): PassportCredentialState {
  if (storedStatus === 'REVOKED') return 'REVOKED'
  if (expiryDate && new Date(expiryDate).getTime() <= now.getTime()) return 'EXPIRED'
  if (storedStatus === 'ISSUED') return 'ACTIVE'
  // Unknown stored status (the vocabulary is pinned to ISSUED | REVOKED):
  // never guessed into something active — the honest conservative state.
  return 'EXPIRED'
}

/**
 * The documented proof re-check, expressed with the SAME pinned constants the
 * proof system uses (MIN_EVIDENCE_QUESTIONS / STRONG_THRESHOLD imported there
 * from mastery-semantics). A proof enters the passport only when the CURRENT
 * engine output still satisfies the documented rule for the claim's own
 * kind — the passport never re-scores, re-bands or widens anything.
 */
export function proofStillEligibleNow(current: {
  masteryStatus: string
  distinctEvidence: number
  accuracyPct: number | null
  verifiedBank: number
}, minEvidenceQuestions: number, strongThreshold: number): { ok: boolean; reason: 'CURRENT_STATE_NOT_STRONG' | 'CURRENT_EVIDENCE_INSUFFICIENT' | null } {
  if (current.verifiedBank < 1) {
    return { ok: false, reason: 'CURRENT_EVIDENCE_INSUFFICIENT' }
  }
  if (current.masteryStatus !== 'STRONG') {
    return { ok: false, reason: 'CURRENT_STATE_NOT_STRONG' }
  }
  if (current.distinctEvidence < minEvidenceQuestions || (current.accuracyPct ?? 0) < strongThreshold) {
    return { ok: false, reason: 'CURRENT_EVIDENCE_INSUFFICIENT' }
  }
  return { ok: true, reason: null }
}
