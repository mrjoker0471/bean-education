// ─── CI-5A: baseline integrity + durability audit ─────────────────────────────
// Machine-checks the claims recorded in
// docs/BEAN-CLASSROOM-INTELLIGENCE-CI5-BASELINE.md against the ACTUAL source
// and behaviour at the CI-5 starting point. These guards are regression
// protection for the whole milestone: if any CI-4 gate silently moves, the
// suite fails here first.
//
// Honesty rules:
//   • The durability gap (process-local capabilityStore) is asserted AS A GAP —
//     CI-5E replaces it; when CI-5E lands, the "restart loses approval" proof
//     still holds for the legacy in-memory path while the durable path is
//     exercised by tests/unit/ci5-language-governance.test.ts.
//   • No pack is promoted, no capability is approved, no fixture pretends to be
//     a real reviewer decision.

import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  defaultLanguageCapabilities,
  recordCapabilityMeasurement,
  listLanguageCapabilities,
  resetLanguageCapabilitiesForTests,
} from '../../src/lib/ci/fleet/language'
import {
  listDomainPacks,
  computePackChecksum,
  getDomainPack,
} from '../../src/lib/ci/fleet/domain-packs'
import { resolveCuratedStatus, type PackReviewRow } from '../../src/lib/ci/fleet/curator'
import { shouldAutoDispatchFleet } from '../../src/lib/ci/fleet/dispatcher'

const REPO = join(import.meta.dir, '..', '..')

// ─── 1. Ledger: CI-4 remains COMPLETE, nothing regressed ──────────────────────

describe('CI5 baseline: milestone ledger', () => {
  const ledger = JSON.parse(readFileSync(join(REPO, 'docs/milestone-ledger.json'), 'utf8')) as {
    milestones: { id: string; status: string; syncStatus?: string; finalMainSha?: string | null; pr?: { number: number | null; state: string } | null; commits?: string[] }[]
  }

  test('ledger has 49 milestone entries with unique ids (29 pre-CI-7 + CI-7 + exam-lock-1 + exam-content-1 + branch-sync-1 + academic-catalog-1 + product-consolidation-1 + db-foundation-1-g0-phase1 + ops-publication-closeout-1 + upload-foundation-1 + api-surface-governance-1 + list-filter-experience-1 + learning-intelligence-foundation-1 + learning-digital-twin-1 + proof-of-mastery-and-ability-1 + riishe-personal-learning-intelligence-1 + simulation-universe-1 + teacher-intelligence-studio-1 + bean-futurepath-1 + institution-intelligence-1 + bean-anywhere-1)', () => {
    // 48 -> 49: BEAN-ANYWHERE-1 appended its honest PR_OPEN entry (the
    // established honest-pin-update pattern, SU1 44->45, TIS-1 45->46,
    // BFP-1 46->47 and II-1 47->48 precedents).
    expect(ledger.milestones.length).toBe(49)
    expect(new Set(ledger.milestones.map((m) => m.id)).size).toBe(49)
    const ci5 = ledger.milestones.find((m) => m.id === 'bean-classroom-intelligence-ci5')
    expect(ci5).toBeDefined()
    expect(ci5!.baseMainSha).toBe('7ccf355986c0cab738cb705e11b87f97c25a5c32')
    expect(['PUSHED', 'COMPLETE']).toContain(ci5!.status)
  })

  test('branch-sync-1 ledger record exists for the repository-maintenance milestone', () => {
    const sync = ledger.milestones.find((m) => m.id === 'branch-sync-1')
    expect(sync).toBeDefined()
    expect(sync!.branch).toBe('chore/bean-education-branch-sync-1')
    expect(sync!.baseMainSha).toBe('514c2a07fce5e31703e9f6315be132762d7d5566')
    expect(['IN_PROGRESS', 'PUSHED', 'PR_OPEN', 'MERGED', 'COMPLETE']).toContain(sync!.status)
  })

  test('ops-publication-closeout-1 record exists with the verified post-closeout main and reconciliation evidence', () => {
    const closeout = ledger.milestones.find((m) => m.id === 'ops-publication-closeout-1')
    expect(closeout).toBeDefined()
    expect(closeout!.branch).toBe('docs/ops-publication-closeout-1')
    expect(closeout!.baseMainSha).toBe('1a0a1ae89716ab306587b101d124b01c6700525a')
    expect(closeout!.finalMainSha).toBe('364dbd88fdb652751c60a05acaa5d4d81ddd4da1')
    expect(closeout!.mergeCommitSha).toBe('364dbd88fdb652751c60a05acaa5d4d81ddd4da1')
    expect(closeout!.pr?.state).toBe('MERGED')
    expect(closeout!.status).toBe('COMPLETE')
    expect(closeout!.syncStatus).toBe('SYNCHRONIZED')
    const recon = ledger.branchReconciliation as { targetMainSha?: string; fastForwardSyncedCount?: number; finalGate?: string; priorRoundNote?: string }
    // branchReconciliation is a ROLLING section: every dated round replaces it
    // (the established priorRoundNote chaining pattern), so the CURRENT fields
    // track the latest round, not the ops-closeout-era round. The historical
    // evidence this test pins lives in the preserved priorRoundNote chain (and
    // in the git history of this file) — the ops-closeout round targeted
    // 54b8aa5 with 57 branches FF-synced, and it preserved the round before it
    // (target 1a0a1ae, 52 FF + 1 ordinary merge). Erasing that chain would be
    // the regression; asserting its presence is the honest invariant.
    expect(recon.priorRoundNote).toContain('54b8aa548aae8238040c28bb0bf559496775fdd0')
    expect(recon.priorRoundNote).toContain('1a0a1ae89716ab306587b101d124b01c6700525a')
    expect(typeof recon.fastForwardSyncedCount).toBe('number')
    expect((recon.fastForwardSyncedCount ?? 0)).toBeGreaterThan(0)
    expect(recon.finalGate.toLowerCase()).toContain('hygiene condition met')
  })

  test('upload-foundation-1 (PR #82) remains COMPLETE / SYNCHRONIZED referencing the verified merge commit d481086', () => {
    const uf = ledger.milestones.find((m) => m.id === 'upload-foundation-1')
    expect(uf).toBeDefined()
    expect(uf!.branch).toBe('feat/upload-foundation-1')
    expect(uf!.baseMainSha).toBe('1a0a1ae89716ab306587b101d124b01c6700525a')
    expect(uf!.mergeCommitSha).toBe('d4810863aa9a932bb737034226e9d108992694c9')
    expect(uf!.pr?.state).toBe('MERGED')
    expect(uf!.status).toBe('COMPLETE')
    expect(uf!.commits).toContain('7733cac7f2ac1e6462652cdbc3b11be72463226c')
    expect(uf!.commits).toContain('df1882cfa4e63be1b3b112c0e55e6588d8d5f9ca')
  })

  test('api-surface-governance-1: COMPLETE — both owner merges recorded (PR #84 b63e01c carried CP-1..CP-3, PR #85 54b8aa5 carried CP-4..CP-6), prHistory preserves the #84 head discrepancy', () => {
    const gov = ledger.milestones.find((m) => m.id === 'api-surface-governance-1')
    expect(gov).toBeDefined()
    expect(gov!.branch).toBe('feat/api-surface-governance-1')
    expect(gov!.baseMainSha).toBe('deddaa237c7a4dc0a2547d49bf6faba00ebb3143')
    // final integration: follow-up PR #85 merged by the owner 2026-12-03T04:20:12Z
    expect(gov!.pr?.number).toBe(85)
    expect(gov!.pr?.state).toBe('MERGED')
    expect(gov!.mergeCommitSha).toBe('54b8aa548aae8238040c28bb0bf559496775fdd0')
    expect(gov!.finalMainSha).toBe('54b8aa548aae8238040c28bb0bf559496775fdd0')
    expect(gov!.status).toBe('COMPLETE')
    expect(gov!.syncStatus).toBe('SYNCHRONIZED')
    // historical merge of PR #84 (b63e01c, CP-1..CP-3 only) preserved verbatim in prHistory
    const pr84 = (gov as unknown as { prHistory?: { number: number; state: string; mergeCommitSha?: string }[] }).prHistory?.find((p) => p.number === 84)
    expect(pr84?.state).toBe('MERGED')
    expect(pr84?.mergeCommitSha).toBe('b63e01ccfedc5d44f85ee1075ee4dbbe6ff9b49d')
    const pr85 = (gov as unknown as { prHistory?: { number: number; state: string; mergeCommitSha?: string; headSha?: string }[] }).prHistory?.find((p) => p.number === 85)
    expect(pr85?.state).toBe('MERGED')
    expect(pr85?.mergeCommitSha).toBe('54b8aa548aae8238040c28bb0bf559496775fdd0')
    expect(pr85?.headSha).toBe('23782d0b3b28a7b5effaae0ced6404a755f64c71')
    expect(gov!.commits).toContain('fc0d0a33d195c44db321413e58f8431e855d1d5a')
    expect(gov!.commits).toContain('5d6113a3b6e64d2fdc6d1d3582b759721da846bc')
    expect(gov!.commits).toContain('c38a819f3d69295721acfac243af8838cac35ad1')
    expect(gov!.commits).toContain('519c4a1dbaf47f7bdb296b6ea25aff96812b203d')
    expect(gov!.commits).toContain('23782d0b3b28a7b5effaae0ced6404a755f64c71')
    const ciRunIds = (gov as unknown as { ci?: { runId: string; conclusion: string }[] }).ci?.map((c) => c.runId)
    expect(ciRunIds).toContain('47033589662') // PR-head CI #804 on final head 23782d0
    expect(ciRunIds).toContain('47034483496') // post-merge main CI #805 on 54b8aa5
  })

  test('list-filter-experience-1 is COMPLETE — both owner merges recorded (PR #87 1d83ffb carried CP-1, PR #88 efd3c9c carried CP-2..CP-6), prHistory preserves the #87 head discrepancy', () => {
    const lf = ledger.milestones.find((m) => m.id === 'list-filter-experience-1')
    expect(lf).toBeDefined()
    expect(lf!.branch).toBe('feat/list-filter-experience-1')
    expect(lf!.baseMainSha).toBe('a7948615bf88741250e134dc4941654746f34f8a')
    // final integration: PR #87 merged by owner 05:07:01Z (CP-1 head); PR #88 merged by owner 05:45:29Z (CP-2..CP-6);
    // DATED CORRECTION 2026-12-04 (owner directive, part of LEARNING-INTELLIGENCE-FOUNDATION-1): the finalization
    // PR #89 was merged by the owner at 06:04:19Z — merge commit 6248de3c = live main — and the ledger's
    // operational fields were corrected append-only (historical #87/#88 prHistory entries preserved verbatim below).
    expect(lf!.pr?.number).toBe(89)
    expect(lf!.pr?.state).toBe('MERGED')
    expect(lf!.mergeCommitSha).toBe('6248de3c8f2ae2ecdf84e968856990a0a200fe0e')
    expect(lf!.finalMainSha).toBe('6248de3c8f2ae2ecdf84e968856990a0a200fe0e')
    expect(lf!.status).toBe('COMPLETE')
    // PENDING honestly records the branch being 1 behind main (the merge commit itself)
    // until the branch-hygiene fast-forward push round completes.
    expect(lf!.syncStatus).toBe('PENDING')
    const hist = (lf as unknown as { prHistory?: { number: number; state: string; mergeCommitSha?: string; headSha?: string }[] }).prHistory
    const p87 = hist?.find((p) => p.number === 87)
    expect(p87?.state).toBe('MERGED')
    expect(p87?.mergeCommitSha).toBe('1d83ffbd1a033811a8f19f3f81fcb4802769bbfc')
    expect(p87?.headSha).toBe('16e8c8ffc0aa4dbd6ed2554c7e9416f39d4942f5')
    const p88 = hist?.find((p) => p.number === 88)
    expect(p88?.state).toBe('MERGED')
    expect(p88?.mergeCommitSha).toBe('efd3c9c05f1930d51a29a11ecd8a062cb950d493') // preserved verbatim
    const p89 = hist?.find((p) => p.number === 89)
    expect(p89?.state).toBe('MERGED')
    expect(p89?.headSha).toBe('1e366895d5dbfb383076aa1e88d5447c4e4e97dc')
    expect(p89?.mergeCommitSha).toBe('6248de3c8f2ae2ecdf84e968856990a0a200fe0e')
    expect(p89?.mergedAt).toBe('2026-12-03T06:04:19Z')
    expect(p89?.mergedBy).toBe('mrjoker0471')
    expect(lf!.commits).toContain('16e8c8ffc0aa4dbd6ed2554c7e9416f39d4942f5')
    expect(lf!.commits).toContain('57319bc0827d5b16ee03c7ba189d1380b19931e7')
    expect(lf!.commits).toContain('564b7d595fb503e348e320b29768b3c7a9c9f37a')
    expect(lf!.commits).toContain('3df18591176d1eba1488402929157ebdc6d1561c')
    // appended by the 2026-12-04 correction (all three ancestor-proven against live main)
    expect(lf!.commits).toContain('821e0d42437246fe979d924bafaca5c2bb07bfb9')
    expect(lf!.commits).toContain('c5550f8a8339087edb61244a4708ebd841c501e0')
    expect(lf!.commits).toContain('1e366895d5dbfb383076aa1e88d5447c4e4e97dc')
    const ciRunIds = (lf as unknown as { ci?: { runId: string; conclusion: string }[] }).ci?.map((c) => c.runId)
    expect(ciRunIds).toContain('47040206288') // post-merge main gate on 1d83ffb
    expect(ciRunIds).toContain('47044913844') // post-merge main gate on efd3c9c
    expect(ciRunIds).toContain('47045921401') // PR #89 required check on final head 1e366895
    expect(ciRunIds).toContain('47047246626') // post-merge main CI on 6248de3c
  })

  test('exam-lock-1 (PR #58) remains COMPLETE / SYNCHRONIZED referencing the verified merge commit 0c154f69', () => {
    const examLock = ledger.milestones.find((m) => m.id === 'exam-lock-1')
    expect(examLock).toBeDefined()
    expect(examLock!.status).toBe('COMPLETE')
    expect(examLock!.syncStatus).toBe('SYNCHRONIZED')
    expect(examLock!.baseMainSha).toBe('4ca00615736a3bc3040445d2ba8a9e1759ecdfd6')
    expect(examLock!.commits).toContain('3228b32334e1f6532a48edb6b3e51ffa30cc4366')
    expect(examLock!.remoteFeatureSha).toBe('3228b32334e1f6532a48edb6b3e51ffa30cc4366')
    expect(examLock!.pr?.number).toBe(58)
    expect(examLock!.pr?.state).toBe('MERGED')
    expect(examLock!.mergeCommitSha).toBe('0c154f690ac70d191d855e990d54f2ce9c99719e')
    expect(examLock!.finalMainSha).toBe('0c154f690ac70d191d855e990d54f2ce9c99719e')
    expect(examLock!.ci.some((c) => c.runId === '46219218893' && c.conclusion === 'SUCCESS')).toBe(true)
  })

  test('exam-content-1 ledger record exists for the coverage milestone', () => {
    const content = ledger.milestones.find((m) => m.id === 'exam-content-1')
    expect(content).toBeDefined()
    expect(content!.baseMainSha).toBe('0c154f690ac70d191d855e990d54f2ce9c99719e')
    expect((content!.commits ?? []).length).toBeGreaterThan(0)
    expect(['IN_PROGRESS', 'PUSHED', 'PR_OPEN', 'MERGED', 'COMPLETE']).toContain(content!.status)
    expect(content!.branch).toBe('feat/bean-education-exam-content-1')
  })

  test('CI-4 remains COMPLETE / IN_SYNC referencing merged PR #42 at a6c8d336', () => {
    const ci4 = ledger.milestones.find((m) => m.id === 'bean-classroom-intelligence-ci4')
    expect(ci4).toBeDefined()
    expect(ci4!.status).toBe('COMPLETE')
    expect(ci4!.syncStatus).toBe('IN_SYNC')
    expect(ci4!.finalMainSha).toBe('a6c8d33665ef866e94762d5d37b0719d9280d02e')
    expect(ci4!.pr?.number).toBe(42)
    expect(ci4!.pr?.state).toBe('MERGED')
  })

  test('auth milestone (PR #43) remains COMPLETE / SYNCHRONIZED', () => {
    const auth = ledger.milestones.find((m) => m.id === 'bean-auth-age-legal-consent-ux')
    expect(auth).toBeDefined()
    expect(auth!.status).toBe('COMPLETE')
    expect(auth!.syncStatus).toBe('SYNCHRONIZED')
    expect(auth!.finalMainSha).toBe('d02d5ee55e54d63dacc5bb772ba5daacf6a10b33')
    expect(auth!.pr?.state).toBe('MERGED')
  })

  test('academic-catalog-1 (PR #65) remains COMPLETE / SYNCHRONIZED referencing the verified merge commit 4ab95cd', () => {
    const academic = ledger.milestones.find((m) => m.id === 'academic-catalog-1')
    expect(academic).toBeDefined()
    expect(academic!.status).toBe('COMPLETE')
    expect(academic!.syncStatus).toBe('SYNCHRONIZED')
    expect(academic!.branch).toBe('feat/bean-education-academic-catalog-1')
    expect(academic!.baseMainSha).toBe('13281216b30e14ceef08cceff4570e16145dfa31')
    expect(academic!.commits).toContain('84bdc50b41830fb218182d32bcdd4403d1fa0106')
    expect(academic!.remoteFeatureSha).toBe('84bdc50b41830fb218182d32bcdd4403d1fa0106')
    expect(academic!.pr?.number).toBe(65)
    expect(academic!.pr?.state).toBe('MERGED')
    expect(academic!.mergeCommitSha).toBe('4ab95cd1c3b2d6a54aea457bda3cd8c5f6e59d41')
    expect(academic!.finalMainSha).toBe('4ab95cd1c3b2d6a54aea457bda3cd8c5f6e59d41')
    expect(academic!.ci.some((c) => c.runId === '46353921390' && c.conclusion === 'SUCCESS')).toBe(true)
  })

  test('product-consolidation-1 (PR #66) remains COMPLETE / SYNCHRONIZED referencing the verified merge commit f5381ae, with the eight audit follow-ups still deferred', () => {
    const consolidation = ledger.milestones.find((m) => m.id === 'product-consolidation-1')
    expect(consolidation).toBeDefined()
    expect(consolidation!.status).toBe('COMPLETE')
    expect(consolidation!.syncStatus).toBe('SYNCHRONIZED')
    expect(consolidation!.branch).toBe('feat/product-feature-consolidation-1')
    expect(consolidation!.baseMainSha).toBe('4ab95cd1c3b2d6a54aea457bda3cd8c5f6e59d41')
    expect(consolidation!.commits).toContain('78cd8aa76ea5393ca00aa63b26ad0630ce442ece')
    expect(consolidation!.remoteFeatureSha).toBe('78cd8aa76ea5393ca00aa63b26ad0630ce442ece')
    expect(consolidation!.pr?.number).toBe(66)
    expect(consolidation!.pr?.state).toBe('MERGED')
    expect(consolidation!.mergeCommitSha).toBe('f5381ae388768fce3d8b481b65eb15038fd2870a')
    expect(consolidation!.finalMainSha).toBe('f5381ae388768fce3d8b481b65eb15038fd2870a')
    expect(consolidation!.ci.some((c) => c.runId === '46362880553' && c.conclusion === 'SUCCESS')).toBe(true)
    // the eight documented pattern-level follow-ups stay explicitly deferred — the
    // completion record must name them as deferred, never as completed
    expect(consolidation!.ciNote).toContain('DEFERRED')
    expect(consolidation!.ciNote).toContain('P1–P8')
    expect(consolidation!.ciNote).toContain('are NOT part of this completion')
  })
})

// ─── 2. Domain packs: 12 registered, all IN_REVIEW, risk classes correct ──────

describe('CI5 baseline: domain packs', () => {
  test('all 12 packs registered and declared IN_REVIEW', () => {
    const packs = listDomainPacks()
    expect(packs.length).toBe(12)
    for (const { pack } of packs) expect(pack.status).toBe('IN_REVIEW')
  })

  test('risk classes: exactly one HIGH_STAKES (health) and one ELEVATED (finance)', () => {
    const packs = listDomainPacks().map((p) => p.pack)
    expect(packs.filter((p) => p.riskClass === 'HIGH_STAKES').map((p) => p.domainId)).toEqual(['health-medicine-edu'])
    expect(packs.filter((p) => p.riskClass === 'ELEVATED').map((p) => p.domainId)).toEqual(['accounting-finance'])
    expect(packs.filter((p) => p.riskClass === 'STANDARD').length).toBe(10)
  })

  test('curator gate: zero recorded approvals ⇒ no pack is VERIFIED (derived state only)', () => {
    for (const { pack } of listDomainPacks()) {
      const curated = resolveCuratedStatus(pack, [])
      expect(curated.status).toBe('IN_REVIEW')
      expect(curated.approvalsRecorded).toBe(0)
      expect(curated.approvalsRequired).toBe(pack.riskClass === 'HIGH_STAKES' ? 2 : 1)
    }
  })

  test('curator checksum binding: an approval bound to a DIFFERENT checksum never verifies', () => {
    const { pack, checksum } = getDomainPack('mathematics-statistics')!
    const stale: PackReviewRow = {
      id: 'stale',
      packId: pack.domainId,
      packVersion: pack.packVersion,
      packChecksum: '0'.repeat(64), // not the current checksum
      riskClass: pack.riskClass,
      decision: 'APPROVED',
      reviewerStudentId: 'student-a',
      reviewerName: 'Student A',
      rationale: 'inspected a version that no longer exists',
      evidence: 'stale checksum binding — must not count',
      createdAt: new Date(),
    }
    const curated = resolveCuratedStatus(pack, [stale])
    expect(curated.status).toBe('IN_REVIEW')
    expect(curated.approvalsRecorded).toBe(0)
    expect(checksum.length).toBe(64)
  })
})

// ─── 3. Transcription: structurally UNSUPPORTED, unreachable by any path ──────

describe('CI5 baseline: transcription restriction', () => {
  test('every catalogue language has TRANSCRIPTION UNSUPPORTED by default', () => {
    const caps = defaultLanguageCapabilities()
    const transcription = caps.filter((c) => c.task === 'TRANSCRIPTION')
    expect(transcription.length).toBe(11)
    for (const c of transcription) {
      expect(c.status).toBe('UNSUPPORTED')
      expect(c.testRef).toContain('§9.2')
    }
  })

  test('a measurement call on TRANSCRIPTION is a silent no-op (§9.2 gate)', () => {
    resetLanguageCapabilitiesForTests()
    recordCapabilityMeasurement({
      language: 'en',
      task: 'TRANSCRIPTION',
      passed: true,
      testRef: 'attack-benchmark',
      measuredAt: '2026-01-01',
      humanApproved: true, // even with the flag — CI-5E must keep this closed
    })
    const rec = listLanguageCapabilities().find((c) => c.language === 'en' && c.task === 'TRANSCRIPTION')
    expect(rec?.status).toBe('UNSUPPORTED')
  })

  test('a durable human approval on TRANSCRIPTION is refused with the §9.2 reason', async () => {
    resetLanguageCapabilitiesForTests()
    const { persistLanguageMeasurement, languageGovernanceDbFromPrisma } = await import('../../src/lib/ci/fleet/language-governance')
    // the durable measurement path refuses TRANSCRIPTION outright
    const measurement = await persistLanguageMeasurement(languageGovernanceDbFromPrisma({}), {
      language: 'ta',
      languageTag: 'ta',
      task: 'TRANSCRIPTION',
      passed: true,
      testRef: 'attack-benchmark',
      measuredAt: '2026-01-01',
    } as never)
    expect(measurement.ok).toBe(false)
    if (!measurement.ok) expect(measurement.error).toContain('structurally UNSUPPORTED')
  })

  test('observer source guard: transcriptionEnabled is a literal false (structured-only)', () => {
    const src = readFileSync(join(REPO, 'src/lib/ci/fleet/observer.ts'), 'utf8')
    expect(src).toContain('transcriptionEnabled: z.literal(false)')
    expect(src).not.toMatch(/assemblyai|deepgram|whisper|omnilingual/i)
  })
})

// ─── 4. Fleet dispatch: default-off preserved ─────────────────────────────────

describe('CI5 baseline: fleet dispatch default-off', () => {
  test('empty env / partial lookalikes never dispatch; only exact "true" does', () => {
    expect(shouldAutoDispatchFleet({})).toBe(false)
    expect(shouldAutoDispatchFleet({ BEAN_CI_FLEET_AUTO_DISPATCH: undefined })).toBe(false)
    expect(shouldAutoDispatchFleet({ BEAN_CI_FLEET_AUTO_DISPATCH: 'TRUE' })).toBe(false)
    expect(shouldAutoDispatchFleet({ BEAN_CI_FLEET_AUTO_DISPATCH: '1' })).toBe(false)
    expect(shouldAutoDispatchFleet({ BEAN_CI_FLEET_AUTO_DISPATCH: 'true ' })).toBe(false)
    expect(shouldAutoDispatchFleet({ BEAN_CI_FLEET_AUTO_DISPATCH: 'true' })).toBe(true)
  })
})

// ─── 5. CRITICAL: language approval durability — gap CLOSED in CI-5E ────────

describe('CI5 baseline: language durability audit (CI-5E closed the gap)', () => {
  test('the in-memory default view can NEVER reach VERIFIED — no write path mints it', () => {
    resetLanguageCapabilitiesForTests()
    recordCapabilityMeasurement({
      language: 'en',
      task: 'TEXT_UNDERSTANDING',
      passed: true,
      testRef: 'baseline-proof-bench',
      measuredAt: '2026-01-01',
    })
    // CI-4F's self-certification hole (humanApproved flag → VERIFIED) is gone:
    // the measurement records LIMITED and nothing else
    const rec = listLanguageCapabilities().find((c) => c.language === 'en' && c.task === 'TEXT_UNDERSTANDING')
    expect(rec?.status).toBe('LIMITED')
    expect(rec?.humanApproved).toBe(false)
    expect(listLanguageCapabilities().some((c) => c.status === 'VERIFIED')).toBe(false)
  })

  test('the legacy in-memory approval function is REMOVED — VERIFIED exists only through the durable governance path', () => {
    const languageModule = recordCapabilityMeasurement as unknown as Record<string, unknown>
    void languageModule
    const src = readFileSync(join(REPO, 'src/lib/ci/fleet/language.ts'), 'utf8')
    expect(src).not.toContain('recordHumanLanguageApproval')
    expect(src).toContain('only path to VERIFIED is the durable governance module')
    // the durable module owns the approval path with scope + binding checks
    const govSrc = readFileSync(join(REPO, 'src/lib/ci/fleet/language-governance.ts'), 'utf8')
    expect(govSrc).toContain('export async function recordLanguageCapabilityReview')
    expect(govSrc).toContain('reviewerCanReviewLanguage')
  })

  test('source guard: language.ts still has NO database import (default view stays pure)', () => {
    const src = readFileSync(join(REPO, 'src/lib/ci/fleet/language.ts'), 'utf8')
    expect(src).not.toMatch(/from '@\/lib\/db'|from '\.\.\/\.\.\/lib\/db'/)
    expect(src).toMatch(/const capabilityStore: LanguageCapabilityRecord\[\]/)
  })

  test('source guard: the durable governance module enforces scope + measurement binding + §9.2', () => {
    const govSrc = readFileSync(join(REPO, 'src/lib/ci/fleet/language-governance.ts'), 'utf8')
    expect(govSrc).toContain("task === 'TRANSCRIPTION'")
    expect(govSrc).toContain("measurement not found — an UNMEASURED capability cannot be reviewed or approved")
    expect(govSrc).toContain('reviewerCanReviewLanguage(reviewer, measurement.languageTag')
    expect(govSrc).toContain("SUPERSEDED")
  })

  test('TRANSCRIPTION remains structurally unreachable in the in-memory view (measurement no-op + UNSUPPORTED)', () => {
    resetLanguageCapabilitiesForTests()
    recordCapabilityMeasurement({
      language: 'en',
      task: 'TRANSCRIPTION',
      passed: true,
      testRef: 'attack-benchmark',
      measuredAt: '2026-01-01',
    })
    const rec = listLanguageCapabilities().find((c) => c.language === 'en' && c.task === 'TRANSCRIPTION')
    expect(rec?.status).toBe('UNSUPPORTED')
    expect(listLanguageCapabilities().filter((c) => c.task === 'TRANSCRIPTION').every((c) => c.status === 'UNSUPPORTED')).toBe(true)
  })
})

// ─── 6. Pack checksum determinism (the binding CI-5D reviews must carry) ─────

describe('CI5 baseline: pack checksum determinism', () => {
  test('computePackChecksum is deterministic across calls', () => {
    const a = getDomainPack('education-pedagogy')!
    expect(computePackChecksum(a.pack)).toBe(a.checksum)
    expect(computePackChecksum(a.pack)).toBe(computePackChecksum(a.pack))
  })
})
