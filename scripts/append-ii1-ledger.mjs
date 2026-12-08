// append-ii1-ledger.mjs — one-shot records tool for the II-1 ledger append
// (the same pattern as the prior milestones' records scripts). Appends ledger
// entry #48 for institution-intelligence-1 with the honest PR_OPEN status.
import { readFileSync, writeFileSync } from 'node:fs'

const path = 'docs/milestone-ledger.json'
const ledger = JSON.parse(readFileSync(path, 'utf8'))

if (ledger.milestones.some(m => m.id === 'institution-intelligence-1')) {
  console.log('entry already present — nothing to do')
  process.exit(0)
}

const entry = {
  id: 'institution-intelligence-1',
  status: 'PR_OPEN',
  title: 'BEAN INSTITUTION INTELLIGENCE 1 — the eighth capability of the 2031 build order ("Institution Intelligence — org-scoped aggregates over the graph with membership authorization; cohort coverage and outcomes without exposing any individual\'s private graph"), implemented as ONE complete end-to-end vertical slice AFTER the mandatory pre-implementation audit (docs/INSTITUTION-INTELLIGENCE-1-AUDIT.md committed at f9e77d7 BEFORE any application code on the verified base c4a729c: three source-level audits — institution architecture incl. CI-1..CI-7 + org membership/roles/fail-closed guards/dashboards, LIG/twin/mastery/proof evidence contracts, consent/privacy/export/deletion/audit contracts — 30-row gap matrix in five categories, slice decision, and a privacy-mechanism table mapping every kickoff red line to a concrete mechanism). The chosen slice: the institution-scoped, consent-gated, AGGREGATE-ONLY read layer over the existing Learning Intelligence Graph with governance — (A) institution overview: consented-member + qualifying-cohort summary, evidence-weighted coverage over the org\'s own ORG academic curriculum UNION evidence-derived topics (the only org↔curriculum binding that exists; EXAM domain honestly disclosed as evidence-derived since no syllabus binding exists), honest UNKNOWN vs INSUFFICIENT_EVIDENCE separation, 14-day activity, per-day trend with honest absence; (B) cohort intelligence: per-OrganizationGroup aggregates gated on the 3-member privacy floor (the same floor as TIS classes), neutral cohort rows with sizes disclosed (no ranking language), cohort detail drill-down; (C) institutional planning minimal-and-honest: deterministic attention areas citing the real numbers (needsRevision×3 + insufficientEvidence×2 + below-60 accuracy — the TIS recipe), each with a count-only snapshot evidence signal (FEWER/MORE_SUPPORT_SIGNALS | UNCHANGED | INSUFFICIENT_HISTORY — never a prediction) and links into the org\'s EXISTING workflows (no new planning engine); (D) governance and trust: read = ACTIVE OWNER/ADMIN/INSTRUCTOR on an APPROVED operational org (requireOrgRole + isOperationalOrg re-verified in the service), every read audited via the append-only OrganizationAuditEvent stream (new INTELLIGENCE entityType: ACCESS_INTELLIGENCE / ACCESS_COHORT_INTELLIGENCE with cohort-size disclosure, never learner identity), provenance in every payload (schemaVersion/algorithmVersion/computedAt/consent counts/suppression disclosures + verbatim semantics notes), learner-side consent purpose INSTITUTION_LEARNING_EVIDENCE_SHARE on the existing ConsentRecord per-purpose pattern (grant/withdraw idempotent + audited, withdrawal stops contribution at the very next aggregation, guests get requiresSignIn with NO write path). Privacy architecture: aggregate-only zod DTO structurally cannot represent a per-learner row (the TIS-1 structural guarantee at institution scope) with a service-level safeParse gate; SUBTRACTION RESISTANCE by construction — institution totals are computed ONLY over cohorts that individually pass the privacy floor, below-floor cohorts are excluded from EVERY institution-level figure and disclosed as counts, so institution totals always equal exactly the sum of what is shown (nothing recoverable by subtraction or repeated queries — no free-form slicing parameters exist); no individual drill-down, no rankings of people (attention areas rank TOPICS), unknown stays unknown, no LLM scores, learner goals never join any aggregate (the BFP-1 §3/§4 contract preserved), snapshots never keyed by a learner and fully re-derivable from live consented evidence (deletion + consent withdrawal + suspension take effect at the next read, pinned by tests). Engineering: ONE additive migration 20261211090000_institution_intelligence_1 (the OrganizationIntelligenceSnapshot table only — per-(org, scope, day) fingerprint-idempotent snapshots via the twin canonicalJson+sha256 recipe, cascade from Organization, groupId "" = institution scope); mastery rows READ-ONLY (pinned zero-writes battery); reuses the existing graph coverage kernel, twin classifier semantics, consent mechanics, audit stream, route hardening conventions; no second mastery engine, no duplicate graph, no new infrastructure, no paid dependencies.',
  branch: 'feat/institution-intelligence-1',
  baseMainSha: 'c4a729c691912bd865931038fac00af52b0605b3',
  commits: [
    'f9e77d79c0610b912692b6d1c4ee48dd87ac0ab9',
    'fa9f069b6a249423585a594970e92779169e57c9',
    'e2651dd9700de288a8eefcb65afa6ab301670705',
  ],
  commitNotes: [
    'f9e77d7 = the mandatory pre-code audit (docs/INSTITUTION-INTELLIGENCE-1-AUDIT.md) — committed BEFORE any application code, the BFP-1 audit-first precedent',
    'fa9f069 = the implementation (schema + additive migration + aggregate-only service + 3 routes + learner consent route + org-workspace Intelligence section + InstitutionEvidenceConsentCard + 67 new tests incl. the honest ops2 migration-chain pin update 38→39 dated, the established pattern)',
    'e2651dd = browser evidence completion (13 genuine screenshots + the reproducible walkthrough script + the clearly-labelled QA fixture seeder)',
  ],
  remoteFeatureSha: 'e2651dd9700de288a8eefcb65afa6ab301670705',
  pushVerifiedAt: '2026-12-08 (git ls-remote independently verified byte-exact after EVERY push in this milestone: the branch push landed e2651dd via an ordinary non-force fast-forward c4a729c..e2651dd — the first bare push created the remote ref at the base tip and the explicit HEAD:refs/heads/... refspec push advanced it, both ordinary, nothing force-pushed, history never rewritten; the records push below is verified the same way)',
  finalMainSha: null,
  syncStatus: 'AHEAD_ONLY',
  syncNote: 'the documented normal state for an OPEN implementation PR (the BFP-1 PR_OPEN precedent) — the branch carries the milestone commits ahead of main; synchronization to main happens by the owner merge, then branch reconciliation per the established closeout pattern',
  pr: {
    number: 104,
    state: 'OPEN',
    url: 'https://github.com/mrjoker0471/bean-education/pull/104',
    headSha: 'e2651dd9700de288a8eefcb65afa6ab301670705',
    baseSha: 'c4a729c691912bd865931038fac00af52b0605b3',
    ciAtCreation: 'both head runs verified SUCCESS to completion before PR creation: push 47961000498 + pull_request 47961871264 (gh API, exact head SHA e2651dd)',
    mergedAt: null,
    mergedBy: null,
    mergeCommitSha: null,
    note: 'exactly ONE implementation PR #104, created by the automation and left OPEN/UNMERGED for owner approval (the automation never merges); zero other PRs open at creation (census verified); the superseded concurrency-cancelled run 47960936384 on the base tip c4a729c is disclosed and carries no milestone content',
  },
  ci: [
    {
      runId: '47961000498',
      conclusion: 'SUCCESS',
      subject: 'push event on the implementation head e2651dd9700de288a8eefcb65afa6ab301670705 — verified to completion via gh API',
    },
    {
      runId: '47961871264',
      conclusion: 'SUCCESS',
      subject: 'pull_request event on PR #104 head e2651dd9700de288a8eefcb65afa6ab301670705 — verified to completion via gh API',
    },
  ],
  evidence: {
    tests: 'full regression bun test --isolate 2963 pass / 0 fail across 201 files (includes 67 new II-1 tests: 23 service on a real isolated Prisma/SQLite DB — aggregation correctness Σ/Σ, consent immediacy, claim-link, privacy-floor suppression + subtraction resistance, deletion/suspension, snapshot idempotency + trend honest absence, cross-org isolation, NO-WRITE pin, audit rows; 16 routes — fail-closed authz incl. LEARNER 403 + non-operational 403 + foreign cohort 404, CSRF, 429, no-store, structural no-per-learner-key scan; 7 migration — empty-DB, uniqueness, cascade, preservation, zero drift; 21 UI/a11y/aggregate-only-DTO/no-write source pins); ops2 migration-chain pins honestly updated 38→39 with a dated comment (the SU1 44→45 / TIS-1 45→46 / BFP-1 ledger-pin precedents)',
    lint: 'eslint clean (2 transient react-hooks/set-state-in-effect findings during development fixed by the established deferred-load pattern before commit)',
    tsc: 'bunx tsc --noEmit clean across the full app',
    build: 'production build PASS (16 pre-existing baseline warnings unchanged — the documented RPLI1/BFP-1 baseline)',
    migration: 'prisma migrate deploy on isolated empty DB applies all 39 migrations; prisma migrate diff zero drift against prisma/schema.prisma; additive-only (ONE new table, no existing table touched)',
    browser: '13 genuine screenshots (docs/screenshots/institution-intelligence-1/, desktop 1440×900 + mobile 390×844) captured by scripts/ii1-walkthrough-browser.sh against the PRODUCTION standalone server on an isolated disposable DB with clearly-labelled QA fixtures (scripts/seed-institution-intelligence-qa.ts): hub with truthful verification badge, overview + consent card, consent grant → ON via the real API, intelligence panel (member stats, coverage incl. 1 honest UNKNOWN from the org\'s own unattempted course topic, attention areas citing real numbers, neutral cohort rows 1-of-2 passing the floor, trend honest-absence note), Cohort A drill-down, Cohort B counts-only with the verbatim suppression disclosure, mobile layouts, keyboard-focus pass, learner persona (consent ON, staff-only tab ABSENT, audit feed visible), draft-org honest gate; the script records the engineered flow (standalone Secure-cookie over http solved via login-API session injection; sameOrigin browses localhost)',
    disclosures: 'the first bare `git push origin feat/institution-intelligence-1` created the remote ref at the base tip (c4a729c) instead of the local head — root-caused and re-pushed with the explicit HEAD:refs/heads/... refspec as an ordinary non-force fast-forward, ls-remote byte-exact at e2651dd, history never rewritten, nothing force-pushed; the concurrency-cancelled CI run 47960936384 on the base tip carries no milestone content; walkthrough session facts (legal-gate acceptance on the disposable DB, audience-gate flow) recorded in the walkthrough script',
  },
  statusNote: [
    'AUDIT COMPLETE / IMPLEMENTED / TESTED / BROWSER ACCEPTED / COMMITTED / PUSHED / REMOTE SHA VERIFIED / PR OPEN — all machine-verified at publication time',
    'OWNER MERGED / POST-MERGE CI VERIFIED / LEDGER COMPLETE / CHECKPOINT VERIFIED / GATE PASS are deliberately PENDING: they require the owner merge of PR #104 and the post-merge closeout sequence (the BFP-1 pattern: sync + terminal records + fresh gate at the integrated state + durable checkpoint)',
    'the honest PR_OPEN status preserves the exact current state — nothing is claimed as complete before the owner merges',
  ],
}

ledger.milestones.push(entry)
writeFileSync(path, JSON.stringify(ledger, null, 1) + '\n')
console.log(`appended ledger entry #${ledger.milestones.length}: ${entry.id} (${entry.status})`)
