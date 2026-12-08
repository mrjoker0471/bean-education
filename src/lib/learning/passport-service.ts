// ─── Portable Learning Passport — DB-backed service (PORTABLE-LEARNING-PASSPORT-1) ──
// Assembles the learner's passport deterministically from records that ALREADY
// exist — proof claims issued by the bean-proof-v1 system and institution
// credentials issued through the audited career workflow — and manages the
// consent-gated online verification path.
//
//   ASSEMBLE (owner-triggered, may recompute):
//     1. recompute mastery through the existing engines (fresh source truth),
//     2. include only ACTIVE proofs whose frozen claim still verifies
//        (integrity recompute) AND whose node still resolves AND whose
//        CURRENT engine output still satisfies the documented rule —
//        everything else is excluded with the honest reason and counted,
//     3. include only currently-valid credentials (stored ISSUED, not past
//        expiry) for a claimed learner — revoked/expired are excluded and
//        counted; a guest-bearer passport carries proofs only, said honestly,
//     4. hash the canonical body (the twin/proof recipe) into passportHash.
//
//   VERIFY (token-triggered, strictly READ-ONLY — never recomputes, never
//   writes): resolves the learner through the share row, re-reads the
//   CURRENT state of every record (kept fresh by the evidence hook on every
//   attempt submission) and reports per-record current facts — revocation,
//   supersession, expiry and regression are DETECTED here, never hidden.
//
// Privacy invariants (test-pinned): no learner identity, no attempts, no
// answers, no internal database ids, no account-export payload, no share
// codes (raw or hashed) ever enter the artifact or the verification response.

import { createHash, randomBytes } from 'crypto'
import { db } from '@/lib/db'
import { safeParse } from '@/lib/serialize'
import { recomputeTopicMastery } from './mastery'
import { recomputeAcademicTopicMastery } from './academic-mastery'
import { computeVerifyFacts, claimContentHash } from './proof'
import type { ProofClaimDTO } from './proof-dto'
import type { ProofRecordLike, ProofTopicSnapshot } from './proof'
import { claimedStudentIdFor } from './scope'
import {
  credentialFingerprintFor,
  deriveCredentialState,
  passportIntegrity,
  passportLearnerRefFor,
  proofStillEligibleNow,
} from './passport'
import type {
  PassportArtifactDTO,
  PassportBodyDTO,
  PassportOwnerViewDTO,
  PassportSummaryDTO,
  PassportVerificationDTO,
} from './passport-dto'
import {
  PASSPORT_BODY_DISCLOSURES,
  PASSPORT_FORMAT_ID,
  PASSPORT_FORMAT_VERSION,
  PASSPORT_INTEGRITY_ALGORITHM,
  PASSPORT_ISSUER_REQUIRED_FOR,
  PASSPORT_OFFLINE_RECIPE,
  PASSPORT_SCHEMA_VERSION,
  PASSPORT_SEMANTICS,
} from './passport-dto'
import { MIN_EVIDENCE_QUESTIONS, STRONG_THRESHOLD } from './mastery-semantics'

/** Honest bound on the proof records considered (mirrors the proof list bound). */
const MAX_PASSPORT_PROOF_RECORDS = 500
/** Honest bound on the credential records considered (career rows are naturally small). */
const MAX_PASSPORT_CREDENTIAL_RECORDS = 200

/** Parsed claim shape guard — identical discipline to the proof service. */
function parseStoredClaim(raw: string): ProofClaimDTO | null {
  const parsed = safeParse<ProofClaimDTO>(raw, null as unknown as ProofClaimDTO)
  if (!parsed || typeof parsed !== 'object') return null
  if (typeof parsed.nodeId !== 'string' || !parsed.evidence || !parsed.masterySemantics) return null
  return parsed
}

export interface PassportAssembly {
  artifact: PassportArtifactDTO
  includedProofs: PassportOwnerViewDTO['includedProofs']
  excludedProofs: PassportOwnerViewDTO['excludedProofs']
  excludedCredentials: PassportOwnerViewDTO['excludedCredentials']
  credentialsAvailable: boolean
  shareState: PassportOwnerViewDTO['shareState']
}

interface ProofRowLike {
  id: string
  guestId: string
  domain: string
  nodeId: string
  topicRefId: string
  nodeLabel: string
  scopeKey: string
  scopeLabel: string
  kind: string
  status: string
  claimJson: string
  contentHash: string
  issuedAt: Date
  revokedAt: Date | null
  supersededByProofId: string | null
  reviewRecommendedAfter: Date | null
}

/**
 * The current topic snapshot for one proof (mirror of verifyProofByToken's
 * read-only resolution — same tables, same columns, no recomputation).
 */
async function currentTopicSnapshot(row: ProofRowLike): Promise<{ snapshot: ProofTopicSnapshot | null; resolved: boolean }> {
  const domain = row.domain as 'EXAM' | 'ACADEMIC'
  if (domain === 'EXAM') {
    const topic = await db.topic.findUnique({ where: { id: row.topicRefId } })
    if (!topic) return { snapshot: null, resolved: false }
    const [masteryRow, verifiedBank] = await Promise.all([
      db.topicMastery.findUnique({ where: { guestId_topicId: { guestId: row.guestId, topicId: row.topicRefId } } }),
      db.question.count({ where: { topicId: row.topicRefId, verificationStatus: 'VERIFIED' } }),
    ])
    if (!masteryRow) return { snapshot: null, resolved: true }
    return {
      snapshot: {
        nodeId: row.nodeId,
        label: topic.name,
        verifiedBank,
        provenance: {
          masteryStatus: masteryRow.status as NonNullable<ProofTopicSnapshot['provenance']>['masteryStatus'],
          accuracyPct: masteryRow.accuracy,
          distinctEvidence: masteryRow.evidenceQuestions,
          attemptCount: masteryRow.attemptCount,
          correctDistinct: masteryRow.correctDistinct,
          statusReason: masteryRow.statusReason,
          lastActivityAt: masteryRow.lastActivityAt ? masteryRow.lastActivityAt.toISOString() : null,
        },
      },
      resolved: true,
    }
  }
  const topic = await db.academicTopic.findUnique({ where: { id: row.topicRefId } })
  if (!topic) return { snapshot: null, resolved: false }
  const [masteryRow, verifiedBank] = await Promise.all([
    db.academicTopicMastery.findUnique({ where: { guestId_academicTopicId: { guestId: row.guestId, academicTopicId: row.topicRefId } } }),
    db.academicQuestion.count({ where: { topicId: row.topicRefId, verificationStatus: 'VERIFIED' } }),
  ])
  if (!masteryRow) return { snapshot: null, resolved: true }
  return {
    snapshot: {
      nodeId: row.nodeId,
      label: topic.title,
      verifiedBank,
      provenance: {
        masteryStatus: masteryRow.status as NonNullable<ProofTopicSnapshot['provenance']>['masteryStatus'],
        accuracyPct: masteryRow.accuracy,
        distinctEvidence: masteryRow.evidenceQuestions,
        attemptCount: masteryRow.attemptCount,
        correctDistinct: masteryRow.correctDistinct,
        statusReason: masteryRow.statusReason,
        lastActivityAt: masteryRow.lastActivityAt ? masteryRow.lastActivityAt.toISOString() : null,
      },
    },
    resolved: true,
  }
}

function summaryOf(body: Omit<PassportBodyDTO, 'summary'>, extras: {
  excludedProofs: PassportOwnerViewDTO['excludedProofs']
  excludedCredentials: PassportOwnerViewDTO['excludedCredentials']
}): PassportSummaryDTO {
  const domains = Array.from(new Set(body.proofs.map((p) => p.claim.domain))) as ('EXAM' | 'ACADEMIC')[]
  const countBy = (reason: string, list: { reason: string }[]) => list.filter((e) => e.reason === reason).length
  const proofReasons = ['REVOKED_OR_SUPERSEDED', 'INTEGRITY_FAILED', 'NODE_UNRESOLVED', 'CURRENT_STATE_NOT_STRONG', 'CURRENT_EVIDENCE_INSUFFICIENT']
  const credentialReasons = ['REVOKED', 'EXPIRED']
  return {
    proofCount: body.proofs.length,
    credentialCount: body.credentials.length,
    domainsCovered: domains,
    excludedProofs: proofReasons
      .map((reason) => ({ reason, count: countBy(reason, extras.excludedProofs) }))
      .filter((e) => e.count > 0),
    excludedCredentials: credentialReasons
      .map((reason) => ({ reason, count: countBy(reason, extras.excludedCredentials) }))
      .filter((e) => e.count > 0),
  }
}

/**
 * The deterministic passport assembly. `recompute=true` (owner generation)
 * refreshes the mastery engines first — the established recompute-then-read
 * contract. `recompute=false` (verification) is strictly read-only.
 */
export async function assemblePassport(guestId: string, opts: { recompute: boolean; now: Date }): Promise<PassportAssembly> {
  if (opts.recompute) {
    await recomputeTopicMastery(guestId)
    await recomputeAcademicTopicMastery(guestId)
  }

  const [rows, shareRow, claimedStudentId] = await Promise.all([
    db.learningProof.findMany({
      where: { guestId, status: 'ACTIVE' },
      orderBy: [{ issuedAt: 'desc' }, { id: 'desc' }],
      take: MAX_PASSPORT_PROOF_RECORDS,
    }),
    db.learningPassportShare.findUnique({ where: { guestId } }),
    claimedStudentIdFor(guestId),
  ])

  const includedProofs: PassportOwnerViewDTO['includedProofs'] = []
  const excludedProofs: PassportOwnerViewDTO['excludedProofs'] = []
  const bodyProofs: PassportBodyDTO['proofs'] = []

  for (const row of rows as unknown as ProofRowLike[]) {
    const claim = parseStoredClaim(row.claimJson)
    if (!claim || claimContentHash(claim) !== row.contentHash) {
      excludedProofs.push({ reason: 'INTEGRITY_FAILED', nodeLabel: row.nodeLabel, domain: row.domain as 'EXAM' | 'ACADEMIC', detail: 'The stored claim could not be parsed or its integrity hash no longer matches — never exported.' })
      continue
    }
    const { snapshot, resolved } = await currentTopicSnapshot(row)
    if (!resolved) {
      excludedProofs.push({ reason: 'NODE_UNRESOLVED', nodeLabel: row.nodeLabel, domain: row.domain as 'EXAM' | 'ACADEMIC', detail: 'The topic no longer resolves in the current catalogue — the claim stays frozen in the proof system but cannot enter the passport.' })
      continue
    }
    const facts = computeVerifyFacts({
      record: row as unknown as ProofRecordLike,
      current: snapshot,
      resolvedInCatalogue: resolved,
      now: opts.now,
    })
    if (!snapshot || !snapshot.provenance) {
      excludedProofs.push({ reason: 'CURRENT_EVIDENCE_INSUFFICIENT', nodeLabel: row.nodeLabel, domain: row.domain as 'EXAM' | 'ACADEMIC', detail: 'The mastery engine currently holds no evidence row for this topic.' })
      continue
    }
    const still = proofStillEligibleNow(
      {
        masteryStatus: snapshot.provenance.masteryStatus,
        distinctEvidence: snapshot.provenance.distinctEvidence,
        accuracyPct: snapshot.provenance.accuracyPct,
        verifiedBank: snapshot.verifiedBank,
      },
      MIN_EVIDENCE_QUESTIONS,
      STRONG_THRESHOLD,
    )
    if (!still.ok) {
      excludedProofs.push({
        reason: still.reason!,
        nodeLabel: row.nodeLabel,
        domain: row.domain as 'EXAM' | 'ACADEMIC',
        detail: `The current engine output no longer satisfies the documented rule (${facts.claimState}).`,
      })
      continue
    }
    bodyProofs.push({
      claim,
      contentHash: row.contentHash,
      status: 'ACTIVE',
      issuedAt: row.issuedAt.toISOString(),
      reviewRecommendedAfter: row.reviewRecommendedAfter ? row.reviewRecommendedAfter.toISOString() : null,
    })
    includedProofs.push({
      contentHash: row.contentHash,
      nodeLabel: row.nodeLabel,
      domain: row.domain as 'EXAM' | 'ACADEMIC',
      claimState: facts.claimState,
      evidenceSuperseded: facts.evidenceSuperseded,
      reviewRecommended: facts.reviewRecommended,
    })
  }

  // Deterministic order: stable across recomputes, independent of row timing.
  bodyProofs.sort((a, b) => (a.contentHash < b.contentHash ? -1 : a.contentHash > b.contentHash ? 1 : 0))

  // Credentials exist only for a claimed learner (account-native rows).
  const bodyCredentials: PassportBodyDTO['credentials'] = []
  const excludedCredentials: PassportOwnerViewDTO['excludedCredentials'] = []
  let credentialsAvailable = false
  if (claimedStudentId) {
    credentialsAvailable = true
    const credentialRows = await db.careerCredential.findMany({
      where: { studentId: claimedStudentId },
      include: { issuerOrganization: { select: { name: true, displayName: true, verificationStatus: true } } },
      orderBy: { issuedDate: 'desc' },
      take: MAX_PASSPORT_CREDENTIAL_RECORDS,
    })
    for (const c of credentialRows) {
      const state = deriveCredentialState(c.status, c.expiryDate ? c.expiryDate.toISOString() : null, opts.now)
      const base = {
        credentialName: c.credentialName,
        credentialDescription: c.credentialDescription,
        issuedDate: c.issuedDate.toISOString(),
        expiryDate: c.expiryDate ? c.expiryDate.toISOString() : null,
        credentialReference: c.credentialReference,
        issuer: {
          name: c.issuerOrganization.displayName ?? c.issuerOrganization.name,
          beanVerificationStatus: c.issuerOrganization.verificationStatus,
        },
      }
      if (state === 'ACTIVE') {
        bodyCredentials.push({ ...base, credentialFingerprint: credentialFingerprintFor(base), status: 'ISSUED' })
      } else {
        excludedCredentials.push({
          reason: state,
          credentialName: c.credentialName,
          detail: state === 'REVOKED' ? 'The issuing organization revoked this credential — it can never be presented as an achievement.' : 'This credential is past its expiry date — reported honestly, never presented as active.',
        })
      }
    }
    bodyCredentials.sort((a, b) => {
      if (a.issuedDate !== b.issuedDate) return a.issuedDate < b.issuedDate ? -1 : 1
      return a.credentialFingerprint < b.credentialFingerprint ? -1 : a.credentialFingerprint > b.credentialFingerprint ? 1 : 0
    })
  }

  const bodyWithoutSummary: Omit<PassportBodyDTO, 'summary'> = {
    passportSchemaVersion: PASSPORT_SCHEMA_VERSION,
    learnerRef: passportLearnerRefFor(guestId),
    proofs: bodyProofs,
    credentials: bodyCredentials,
    disclosures: [...PASSPORT_BODY_DISCLOSURES],
  }
  const summary = summaryOf(bodyWithoutSummary, { excludedProofs, excludedCredentials })
  const body: PassportBodyDTO = { ...bodyWithoutSummary, summary }

  const shared = shareRow?.tokenHash != null
  const artifact: PassportArtifactDTO = {
    format: PASSPORT_FORMAT_ID,
    passportFormatVersion: PASSPORT_FORMAT_VERSION,
    generatedAt: opts.now.toISOString(),
    issuer: {
      name: 'BEAN Education',
      verificationModel: PASSPORT_SEMANTICS.issuer,
    },
    body,
    integrity: passportIntegrity(body),
    verification: {
      onlineVerifyUrl: shared
        ? '/api/learning/passport/verify?code=<the verification code issued when sharing was enabled>'
        : null,
      offlineRecipe: PASSPORT_OFFLINE_RECIPE,
      issuerRequiredFor: [...PASSPORT_ISSUER_REQUIRED_FOR],
    },
    privacy: {
      shared,
      learnerIdentityExposed: false,
      attemptsExposed: false,
      answersExposed: false,
      accountExportIncluded: false,
    },
  }

  return {
    artifact,
    includedProofs,
    excludedProofs,
    excludedCredentials,
    credentialsAvailable,
    shareState: {
      shared,
      sharedAt: shared && shareRow?.sharedAt ? shareRow.sharedAt.toISOString() : null,
      hasActiveLink: shared,
    },
  }
}

/** The honest, human-explainable owner view (artifact + why-included facts). */
function ownerViewFrom(assembly: PassportAssembly): PassportOwnerViewDTO {
  return {
    artifact: assembly.artifact,
    includedProofs: assembly.includedProofs,
    excludedProofs: assembly.excludedProofs,
    excludedCredentials: assembly.excludedCredentials,
    credentialsAvailable: assembly.credentialsAvailable,
    shareState: assembly.shareState,
    explainer: {
      included: [PASSPORT_SEMANTICS.included],
      notIncluded: [PASSPORT_SEMANTICS.notIncluded],
      verification: PASSPORT_SEMANTICS.verification,
      sharing: PASSPORT_SEMANTICS.sharing,
      snapshotVsLive: PASSPORT_SEMANTICS.snapshotVsLive,
    },
  }
}

export async function getPassportOwnerView(guestId: string, now = new Date()): Promise<PassportOwnerViewDTO> {
  const assembly = await assemblePassport(guestId, { recompute: true, now })
  return ownerViewFrom(assembly)
}

export async function getPassportArtifact(guestId: string, now = new Date()): Promise<PassportArtifactDTO> {
  const assembly = await assemblePassport(guestId, { recompute: true, now })
  return assembly.artifact
}

// ─── Sharing consent (explicit learner action; one-time code) ──────────────────

export type PassportShareResult =
  | { ok: true; shared: boolean; sharedAt: string | null; verificationUrl: string | null }
  | { ok: false; code: 'INTERNAL'; message: string }

/**
 * Enable: create/rotate the verification code (raw returned ONCE; only its
 * SHA-256 hash is stored). Disable: withdraw consent — the link dies
 * immediately. One row per learner identity (guestId unique); rows are
 * guestId-bound so a guest→account claim keeps the consent with the correct
 * learner (the claim never rewrites guestId).
 */
export async function setPassportSharing(guestId: string, enable: boolean, now = new Date()): Promise<PassportShareResult> {
  try {
    if (!enable) {
      const existing = await db.learningPassportShare.findUnique({ where: { guestId } })
      if (existing) {
        await db.learningPassportShare.update({
          where: { id: existing.id },
          data: { tokenHash: null, sharedAt: null, studentId: existing.studentId ?? (await claimedStudentIdFor(guestId)) },
        })
      }
      return { ok: true, shared: false, sharedAt: null, verificationUrl: null }
    }
    const raw = randomBytes(32).toString('base64url')
    const tokenHash = createHash('sha256').update(raw, 'utf8').digest('hex')
    const claimedStudentId = await claimedStudentIdFor(guestId)
    const existing = await db.learningPassportShare.findUnique({ where: { guestId } })
    if (existing) {
      // Rotation: the previous code (and any link derived from it) stops working.
      await db.learningPassportShare.update({
        where: { id: existing.id },
        data: { tokenHash, sharedAt: now, studentId: existing.studentId ?? claimedStudentId },
      })
    } else {
      await db.learningPassportShare.create({
        data: { guestId, studentId: claimedStudentId, tokenHash, sharedAt: now },
      })
    }
    return { ok: true, shared: true, sharedAt: now.toISOString(), verificationUrl: `/api/learning/passport/verify?code=${raw}` }
  } catch (err) {
    console.error('[passport-service setPassportSharing]', err)
    return { ok: false, code: 'INTERNAL', message: 'The sharing state could not be updated. Try again.' }
  }
}

// ─── Verification (public-by-token, strictly read-only) ────────────────────────

export type PassportVerifyResult =
  | { ok: true; verification: PassportVerificationDTO }
  | { ok: false; code: 'NOT_FOUND'; message: string }

export async function verifyPassportByToken(code: string, now = new Date()): Promise<PassportVerifyResult> {
  const tokenHash = createHash('sha256').update(code, 'utf8').digest('hex')
  const shareRow = await db.learningPassportShare.findFirst({ where: { tokenHash } })
  if (!shareRow) return { ok: false, code: 'NOT_FOUND', message: 'No passport verification found for this code.' }
  const guestId = shareRow.guestId

  // READ-ONLY assembly: no recomputation, no writes — the same contract as
  // proof verification. Current state comes from the persisted rows.
  const assembly = await assemblePassport(guestId, { recompute: false, now })

  // Full record facts (bounded): every proof record of the learner — active,
  // revoked, superseded — so a held artifact's entries can all be checked and
  // drift/revocation is never hidden. Read-only current-truth resolution.
  const allRows = (await db.learningProof.findMany({
    where: { guestId },
    orderBy: [{ issuedAt: 'desc' }, { id: 'desc' }],
    take: MAX_PASSPORT_PROOF_RECORDS,
  })) as unknown as ProofRowLike[]

  const verificationProofs = []
  let allIntegrityVerified = true
  for (const row of allRows) {
    const claim = parseStoredClaim(row.claimJson)
    const integrityVerified = claim !== null && claimContentHash(claim) === row.contentHash
    if (!integrityVerified) allIntegrityVerified = false
    let claimState = 'UNRESOLVED'
    let evidenceSuperseded = false
    let reviewRecommended = false
    if (claim) {
      const { snapshot, resolved } = await currentTopicSnapshot(row)
      const facts = computeVerifyFacts({
        record: row as unknown as ProofRecordLike,
        current: snapshot,
        resolvedInCatalogue: resolved,
        now,
      })
      claimState = facts.claimState
      evidenceSuperseded = facts.evidenceSuperseded
      reviewRecommended = facts.reviewRecommended
    }
    verificationProofs.push({
      contentHash: row.contentHash,
      nodeLabel: row.nodeLabel,
      domain: row.domain as 'EXAM' | 'ACADEMIC',
      status: row.status as 'ACTIVE' | 'REVOKED' | 'SUPERSEDED',
      claimState,
      evidenceSuperseded,
      reviewRecommended,
      integrityVerified,
      issuedAt: row.issuedAt.toISOString(),
      revokedAt: row.revokedAt ? row.revokedAt.toISOString() : null,
      claim: claim ?? unreadableClaimFallback(row),
    })
  }

  const claimedStudentId = await claimedStudentIdFor(guestId)
  const verificationCredentials = []
  if (claimedStudentId) {
    const credentialRows = await db.careerCredential.findMany({
      where: { studentId: claimedStudentId },
      include: { issuerOrganization: { select: { name: true, displayName: true, verificationStatus: true } } },
      orderBy: { issuedDate: 'desc' },
      take: MAX_PASSPORT_CREDENTIAL_RECORDS,
    })
    for (const c of credentialRows) {
      verificationCredentials.push({
        credentialFingerprint: credentialFingerprintFor({
          credentialName: c.credentialName,
          credentialDescription: c.credentialDescription,
          issuedDate: c.issuedDate.toISOString(),
          expiryDate: c.expiryDate ? c.expiryDate.toISOString() : null,
          credentialReference: c.credentialReference,
          issuer: { name: c.issuerOrganization.displayName ?? c.issuerOrganization.name, beanVerificationStatus: c.issuerOrganization.verificationStatus },
        }),
        credentialName: c.credentialName,
        issuerName: c.issuerOrganization.displayName ?? c.issuerOrganization.name,
        status: deriveCredentialState(c.status, c.expiryDate ? c.expiryDate.toISOString() : null, now),
        issuedDate: c.issuedDate.toISOString(),
        expiryDate: c.expiryDate ? c.expiryDate.toISOString() : null,
        revokedAt: c.revokedAt ? c.revokedAt.toISOString() : null,
      })
    }
  }

  return {
    ok: true,
    verification: {
      integrityVerified: allIntegrityVerified,
      integrityAlgorithm: allIntegrityVerified ? PASSPORT_INTEGRITY_ALGORITHM : null,
      passportHash: assembly.artifact.integrity.passportHash,
      learnerRef: assembly.artifact.body.learnerRef,
      checkedAt: now.toISOString(),
      issuer: 'BEAN Education',
      proofs: verificationProofs,
      credentials: verificationCredentials,
      summary: assembly.artifact.body.summary,
    },
  }
}

/**
 * Honest structural fallback claim for a stored record that cannot be parsed
 * (the same discipline as the proof service's unreadableClaimFor) — the
 * verification response never fabricates evidence numbers.
 */
function unreadableClaimFallback(row: ProofRowLike): ProofClaimDTO {
  return {
    proofSchemaVersion: 0,
    eligibilityAlgorithmVersion: 0,
    kind: row.kind as ProofClaimDTO['kind'],
    domain: row.domain as ProofClaimDTO['domain'],
    scopeKey: row.scopeKey,
    scopeLabel: row.scopeLabel,
    nodeId: row.nodeId,
    nodeLabel: row.nodeLabel,
    demonstratedBand: 'STRONG',
    evidence: {
      correctDistinct: 0,
      evidenceQuestions: 0,
      attemptCount: 0,
      accuracyPct: 0,
      statusReason: null,
      lastActivityAt: null,
    },
    masterySemantics: { minEvidenceQuestions: 0, strongThreshold: 0, developingThreshold: 0 },
    twinContext: { twinSchemaVersion: 0, version: null, stateFingerprint: null },
    eligibilityRule: 'The stored claim could not be parsed; integrity cannot be established.',
  }
}
