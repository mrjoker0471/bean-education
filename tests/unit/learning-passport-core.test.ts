import { describe, it, expect } from 'bun:test'
import { createHash } from 'crypto'

// ─── Portable Learning Passport — pure deterministic engine (PLP-1) ─────────────
// Proves, with no database at all:
//   1. the pseudonymous passport learner reference is stable, salted distinctly
//      from the proof system's learnerRef, and never the raw id,
//   2. the passport body canonicalizes and hashes deterministically — same
//      content ⇒ same hash independent of key insertion order,
//   3. tamper detection: ANY body mutation changes the recomputed hash,
//   4. the credential fingerprint is deterministic, id-free, and reacts to
//      every display fact (so verifiers can match records without internal ids),
//   5. derived credential states are honest: stored ISSUED past expiry is
//      EXPIRED (never ACTIVE), REVOKED stays REVOKED, unknown never guesses active,
//   6. the documented proof re-check mirrors the pinned mastery constants
//      (no new thresholds, no widening),
//   7. the format is versioned bean-passport-v1 and the disclosures INSIDE the
//      hashed body carry the honest limitations (snapshot, no signature, no
//      external-standard compliance, no identity/account-export content).

import {
  credentialFingerprintFor,
  deriveCredentialState,
  passportBodyHash,
  passportBodyJson,
  passportIntegrity,
  passportLearnerRefFor,
  proofStillEligibleNow,
} from '@/lib/learning/passport'
import type { PassportBodyDTO } from '@/lib/learning/passport-dto'
import {
  PASSPORT_BODY_DISCLOSURES,
  PASSPORT_FORMAT_ID,
  PASSPORT_FORMAT_VERSION,
  PASSPORT_INTEGRITY_ALGORITHM,
  PASSPORT_SCHEMA_VERSION,
} from '@/lib/learning/passport-dto'
import { learnerRefFor as proofLearnerRefFor } from '@/lib/learning/proof'
import { MIN_EVIDENCE_QUESTIONS, STRONG_THRESHOLD } from '@/lib/learning/mastery-semantics'

const NOW = new Date('2026-12-12T10:00:00.000Z')

function baseBody(): PassportBodyDTO {
  return {
    passportSchemaVersion: PASSPORT_SCHEMA_VERSION,
    learnerRef: 'bpp_abc123',
    proofs: [
      {
        claim: {
          proofSchemaVersion: 1,
          eligibilityAlgorithmVersion: 1,
          kind: 'TOPIC_MASTERY_STRONG',
          domain: 'EXAM',
          scopeKey: 'demo-exam',
          scopeLabel: 'Demo Exam',
          nodeId: 'exam:demo:main:physics:mechanics:topic',
          nodeLabel: 'Mechanics topic',
          demonstratedBand: 'STRONG',
          evidence: {
            correctDistinct: 5,
            evidenceQuestions: 6,
            attemptCount: 2,
            accuracyPct: 83,
            statusReason: null,
            lastActivityAt: '2026-12-01T06:00:00.000Z',
          },
          masterySemantics: { minEvidenceQuestions: 5, strongThreshold: 80, developingThreshold: 60 },
          twinContext: { twinSchemaVersion: 1, version: null, stateFingerprint: null },
          eligibilityRule: 'documented rule v1',
        },
        contentHash: 'a'.repeat(64),
        status: 'ACTIVE',
        issuedAt: '2026-12-01T07:00:00.000Z',
        reviewRecommendedAfter: null,
      },
    ],
    credentials: [
      {
        credentialName: 'Fixture Credential',
        credentialDescription: 'Issued for QA',
        issuedDate: '2026-12-02T00:00:00.000Z',
        expiryDate: null,
        credentialReference: 'FIX-001',
        credentialFingerprint: 'f'.repeat(64),
        issuer: { name: 'Fixture Institute', beanVerificationStatus: 'APPROVED' },
        status: 'ISSUED',
      },
    ],
    summary: {
      proofCount: 1,
      credentialCount: 1,
      domainsCovered: ['EXAM'],
      excludedProofs: [],
      excludedCredentials: [],
    },
    disclosures: [...PASSPORT_BODY_DISCLOSURES],
  }
}

describe('passport learner reference — pseudonymization', () => {
  it('is stable for the same identity and never the raw id', () => {
    const a = passportLearnerRefFor('g-passport-owner-01')
    const b = passportLearnerRefFor('g-passport-owner-01')
    expect(a).toBe(b)
    expect(a).toMatch(/^bpp_[0-9a-f]{32}$/)
    expect(a).not.toContain('g-passport-owner-01')
  })

  it('differs per identity and from the proof system learnerRef (no cross-artifact correlation)', () => {
    expect(passportLearnerRefFor('g-a-aaaaaaaa')).not.toBe(passportLearnerRefFor('g-b-bbbbbbbb'))
    expect(passportLearnerRefFor('g-a-aaaaaaaa')).not.toBe(proofLearnerRefFor('g-a-aaaaaaaa'))
  })
})

describe('passport body integrity — canonical hashing', () => {
  it('hashes deterministically regardless of key insertion order', () => {
    const body = baseBody()
    const reordered = JSON.parse(JSON.stringify(body)) as PassportBodyDTO
    // Rebuild with opposite key order inside the proof claim's evidence.
    const ev = reordered.proofs[0].claim.evidence as Record<string, unknown>
    const flipped: Record<string, unknown> = {}
    for (const k of Object.keys(ev).reverse()) flipped[k] = ev[k]
    reordered.proofs[0].claim.evidence = flipped as typeof reordered.proofs[0]['claim']['evidence']
    expect(passportBodyHash(body)).toBe(passportBodyHash(reordered))
  })

  it('reproduces the documented recipe byte-for-byte (canonical JSON, sha256)', () => {
    const body = baseBody()
    const manual = createHash('sha256').update(passportBodyJson(body), 'utf8').digest('hex')
    expect(passportBodyHash(body)).toBe(manual)
    expect(passportIntegrity(body)).toEqual({ algorithm: PASSPORT_INTEGRITY_ALGORITHM, passportHash: manual })
  })

  it('detects ANY body mutation (tamper detection) — including disclosures tampering', () => {
    const base = passportBodyHash(baseBody())
    const cases: ((b: PassportBodyDTO) => void)[] = [
      (b) => { b.proofs[0].claim.evidence.accuracyPct = 84 },
      (b) => { b.proofs[0].claim.nodeLabel = 'Renamed topic' },
      (b) => { b.proofs[0].contentHash = 'b'.repeat(64) },
      (b) => { b.credentials[0].credentialName = 'Renamed Credential' },
      (b) => { b.credentials[0].expiryDate = '2027-01-01T00:00:00.000Z' },
      (b) => { b.summary.proofCount = 2 },
      (b) => { b.disclosures = b.disclosures.slice(1) },
      (b) => { b.learnerRef = 'bpp_tampered' },
    ]
    for (const mutate of cases) {
      const body = baseBody()
      mutate(body)
      expect(passportBodyHash(body)).not.toBe(base)
    }
  })
})

describe('credential fingerprint — the id-free stable record key', () => {
  const base = {
    credentialName: 'Fixture Credential',
    credentialDescription: 'Issued for QA',
    issuedDate: '2026-12-02T00:00:00.000Z',
    expiryDate: null,
    credentialReference: 'FIX-001',
    issuer: { name: 'Fixture Institute', beanVerificationStatus: 'APPROVED' },
  }

  it('is deterministic and id-free', () => {
    const a = credentialFingerprintFor(base)
    const b = credentialFingerprintFor({ ...base })
    expect(a).toBe(b)
    expect(a).toMatch(/^[0-9a-f]{64}$/)
  })

  it('changes when any display fact changes', () => {
    const base0 = credentialFingerprintFor(base)
    expect(credentialFingerprintFor({ ...base, credentialName: 'Other Name' })).not.toBe(base0)
    expect(credentialFingerprintFor({ ...base, issuedDate: '2026-12-03T00:00:00.000Z' })).not.toBe(base0)
    expect(credentialFingerprintFor({ ...base, credentialReference: 'FIX-002' })).not.toBe(base0)
    expect(credentialFingerprintFor({ ...base, issuer: { name: 'Other Institute', beanVerificationStatus: 'APPROVED' } })).not.toBe(base0)
  })
})

describe('derived credential states — expiry is a current fact, never a stored rewrite', () => {
  it('reports ACTIVE only for stored ISSUED with no expiry or a future expiry', () => {
    expect(deriveCredentialState('ISSUED', null, NOW)).toBe('ACTIVE')
    expect(deriveCredentialState('ISSUED', '2026-12-13T10:00:00.000Z', NOW)).toBe('ACTIVE')
  })

  it('reports EXPIRED for a stored ISSUED past its expiry — never ACTIVE', () => {
    expect(deriveCredentialState('ISSUED', '2026-12-11T10:00:00.000Z', NOW)).toBe('EXPIRED')
    // The exact expiry instant itself is already past (<= now).
    expect(deriveCredentialState('ISSUED', '2026-12-12T10:00:00.000Z', NOW)).toBe('EXPIRED')
  })

  it('reports REVOKED regardless of expiry (revocation dominates)', () => {
    expect(deriveCredentialState('REVOKED', null, NOW)).toBe('REVOKED')
    expect(deriveCredentialState('REVOKED', '2099-01-01T00:00:00.000Z', NOW)).toBe('REVOKED')
  })

  it('never guesses an unknown stored status into ACTIVE', () => {
    expect(deriveCredentialState('SOMETHING_ELSE', null, NOW)).not.toBe('ACTIVE')
  })
})

describe('proof re-check — the documented rule with the pinned constants', () => {
  const base = { masteryStatus: 'STRONG', distinctEvidence: 6, accuracyPct: 90, verifiedBank: 6 }

  it('accepts the current engine output exactly at the documented rule', () => {
    expect(proofStillEligibleNow(base, MIN_EVIDENCE_QUESTIONS, STRONG_THRESHOLD).ok).toBe(true)
    expect(proofStillEligibleNow({ ...base, distinctEvidence: MIN_EVIDENCE_QUESTIONS, accuracyPct: STRONG_THRESHOLD }, MIN_EVIDENCE_QUESTIONS, STRONG_THRESHOLD).ok).toBe(true)
  })

  it('refuses a regressed band with the honest reason (never re-bands, never widens)', () => {
    const r = proofStillEligibleNow({ ...base, masteryStatus: 'NEEDS_REVISION', accuracyPct: 50 }, MIN_EVIDENCE_QUESTIONS, STRONG_THRESHOLD)
    expect(r.ok).toBe(false)
    expect(r.reason).toBe('CURRENT_STATE_NOT_STRONG')
  })

  it('refuses evidence that fell below the pinned thresholds', () => {
    const r = proofStillEligibleNow({ ...base, distinctEvidence: MIN_EVIDENCE_QUESTIONS - 1 }, MIN_EVIDENCE_QUESTIONS, STRONG_THRESHOLD)
    expect(r.ok).toBe(false)
    expect(r.reason).toBe('CURRENT_EVIDENCE_INSUFFICIENT')
    const r2 = proofStillEligibleNow({ ...base, accuracyPct: STRONG_THRESHOLD - 1 }, MIN_EVIDENCE_QUESTIONS, STRONG_THRESHOLD)
    expect(r2.ok).toBe(false)
    expect(r2.reason).toBe('CURRENT_EVIDENCE_INSUFFICIENT')
  })

  it('refuses a topic whose verified bank disappeared', () => {
    const r = proofStillEligibleNow({ ...base, verifiedBank: 0 }, MIN_EVIDENCE_QUESTIONS, STRONG_THRESHOLD)
    expect(r.ok).toBe(false)
    expect(r.reason).toBe('CURRENT_EVIDENCE_INSUFFICIENT')
  })
})

describe('format honesty — versioned, disclosed, no compliance claims', () => {
  it('is bean-passport-v1 with schema version 1', () => {
    expect(PASSPORT_FORMAT_ID).toBe('bean-passport-v1')
    expect(PASSPORT_FORMAT_VERSION).toBe(1)
    expect(PASSPORT_SCHEMA_VERSION).toBe(1)
    expect(PASSPORT_INTEGRITY_ALGORITHM).toBe('sha256-canonical-json-v1')
  })

  it('carries the honest limitation disclosures INSIDE the hashed body', () => {
    const joined = PASSPORT_BODY_DISCLOSURES.join(' ')
    expect(joined).toContain('historical snapshot')
    expect(joined).toContain('No cryptographic issuer signature')
    expect(joined).toContain('no compliance with W3C Verifiable Credentials')
    expect(joined).toContain('cannot recall a file already downloaded or copied')
    expect(joined).toContain('No learner identity, attempts, answers, or account-export content')
    // And they are part of what the hash covers.
    const withOne = baseBody()
    withOne.disclosures = withOne.disclosures.slice(0, withOne.disclosures.length - 1)
    expect(passportBodyHash(withOne)).not.toBe(passportBodyHash(baseBody()))
  })
})
