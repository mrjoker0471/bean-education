import { describe, expect, test, mock } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// ─── ERI-1 — UI accessibility + honesty pins ──────────────────────────────────
// Two layers, following the repository's established patterns:
//   1. renderToStaticMarkup component tests (no new dependencies): the admin
//      research workspace renders its honest loading shell with accessible
//      labelling, and the learner consent card renders nothing until its state
//      resolves (no fabricated state, guests see nothing — the honest sign-in
//      surface lives in Settings' own session gating).
//   2. Source-level pins: ≥44px touch targets on interactive controls,
//      aria-pressed on the consent toggle, aria-live on the output region,
//      role=alert error states, the aggregate-only guarantee (no per-learner
//      key in the UI source), banned vocabulary (no ranking/surveillance
//      language), the closed-catalogue disclosure, and the account-deletion
//      wiring for the research audit trail.

const REPO = join(import.meta.dir, '..', '..')

mock.module('@/lib/store', () => ({
  useAppStore: (selector: (s: Record<string, unknown>) => unknown) =>
    selector({ guestId: 'g-ui-fixture-guest', authedStudent: null, authChecked: false, navigate: () => undefined }),
}))

mock.module('@/lib/api', () => ({
  api: {
    researchConsentState: async () => ({ purpose: 'RESEARCH_LEARNING_EVIDENCE_SHARE', granted: false, grantedAt: null, withdrawnAt: null, requiresSignIn: true }),
    researchSetConsent: async () => ({ purpose: 'RESEARCH_LEARNING_EVIDENCE_SHARE', granted: false, grantedAt: null, withdrawnAt: null, requiresSignIn: true }),
    researchQuestions: async () => ({ questions: [], cohortMinimum: 5, schemaVersion: 1, algorithmVersion: 1, semantics: {} }),
    researchInsights: async () => ({}) as unknown,
  },
}))

const { AdminResearchView } = await import('../../src/components/bean/views/admin-research-view')
const { ResearchConsentCard } = await import('../../src/components/bean/research-intelligence/research-consent-card')

describe('AdminResearchView — mounted markup (honest loading state)', () => {
  const html = renderToStaticMarkup(<AdminResearchView />)

  test('renders an accessible auth-check state, never a fabricated research output', () => {
    expect(html).toContain('Checking access')
    expect(html).not.toContain('SUPPRESSED')
    expect(html).not.toContain('Consent-qualified learners')
  })

  test('the workspace exposes an accessible label', () => {
    expect(html).toContain('aria-label')
  })
})

describe('ResearchConsentCard — mounted markup (guest/undetermined state)', () => {
  const html = renderToStaticMarkup(<ResearchConsentCard />)

  test('renders nothing until the consent state resolves (no fabricated state)', () => {
    expect(html).not.toContain('Research contribution is ON')
    expect(html).not.toContain('Research contribution is OFF')
  })
})

describe('source-level pins — admin-research-view.tsx', () => {
  const src = readFileSync(join(REPO, 'src/components/bean/views/admin-research-view.tsx'), 'utf8')

  test('interactive controls meet the 44px touch-target convention', () => {
    const buttonCount = (src.match(/min-h-\[44px\]/g) ?? []).length
    expect(buttonCount).toBeGreaterThanOrEqual(1)
  })

  test('the output region is aria-live and the question cards carry test ids', () => {
    expect(src).toContain('aria-live="polite"')
    expect(src).toContain('data-testid="research-insights-output"')
    expect(src).toContain('aria-expanded=')
  })

  test('suppressed and below-minimum states are rendered honestly', () => {
    expect(src).toContain('SUPPRESSED')
    expect(src).toContain('Not disclosed — below the minimum or no activity')
    expect(src).toContain('Below the research minimum')
  })

  test('methodology and limitations are always disclosed in the UI', () => {
    expect(src).toContain('Provenance, methodology and limitations')
    expect(src).toContain('populationDefinition')
    expect(src).toContain('missingEvidenceTreatment')
  })

  test('no per-learner field can be rendered — the DTO types carry no identity keys', () => {
    expect(src).not.toContain('studentId')
    expect(src).not.toContain('guestId')
    expect(src).not.toContain('.map(l') // no learner-row mapping exists
  })

  test('no surveillance/ranking vocabulary', () => {
    const flat = src.replace(/\s+/g, ' ').toLowerCase()
    for (const banned of ['rank the learners', 'learner ranking', 'surveillance of learners', 'monitor individual learners']) {
      expect(flat).not.toContain(banned)
    }
    expect(flat).toContain('never individual surveillance')
  })
})

describe('source-level pins — research-consent-card.tsx', () => {
  const src = readFileSync(join(REPO, 'src/components/bean/research-intelligence/research-consent-card.tsx'), 'utf8')

  test('the consent toggle is a labelled, aria-pressed, 44px control', () => {
    expect(src).toContain('aria-pressed={state.granted}')
    expect(src).toContain('min-h-[44px]')
    expect(src).toContain('aria-label="Research contribution consent"')
  })

  test('the disclosure states the full consent contract', () => {
    const flat = src.replace(/\s+/g, ' ')
    expect(flat).toContain('AGGREGATE research patterns')
    expect(flat).toContain('never your individual record, identity, pseudonymous identifier or per-topic state')
    expect(flat).toContain('Conversations, documents, uploads, notes, goals and answers are never part of research')
    expect(flat).toContain('Only BEAN platform administrators can view research outputs in this release')
    expect(flat).toContain('no effect on any product feature')
    expect(flat).toContain('cannot be unviewed')
  })

  test('errors are role=alert', () => {
    expect(src).toContain('role="alert"')
  })
})

describe('source-level pins — lifecycle wiring', () => {
  test('account deletion removes the actor research audit rows and previews them', () => {
    const del = readFileSync(join(REPO, 'src/app/api/auth/account/delete/route.ts'), 'utf8')
    expect(del).toContain('researchAuditEvent.deleteMany({ where: { actorId: student.id } })')
    expect(del).toContain("db.researchAuditEvent.count({ where: { actorId: sid } })")
    expect(del).toContain("'Research consent and access audit events'")
  })

  test('the export includes the account research audit trail', () => {
    const exp = readFileSync(join(REPO, 'src/app/api/auth/account/export/route.ts'), 'utf8')
    expect(exp).toContain('educationResearch')
    expect(exp).toContain('db.researchAuditEvent.findMany({ where: { actorId: student.id }')
  })

  test('claim-guest needs NO research wiring — consent is account-bound by design', () => {
    const claim = readFileSync(join(REPO, 'src/app/api/auth/claim-guest/route.ts'), 'utf8')
    expect(claim).not.toContain('researchAuditEvent')
    expect(claim).not.toContain('RESEARCH_LEARNING_EVIDENCE_SHARE')
  })

  test('the research consent route gates writes behind requireStudent and sameOrigin', () => {
    const route = readFileSync(join(REPO, 'src/app/api/learning/research-consent/route.ts'), 'utf8')
    expect(route).toContain('sameOrigin(req)')
    expect(route).toContain('requireStudent()')
    expect(route).toContain('rateLimited(')
    expect(route).toContain("'Cache-Control': 'no-store'")
  })

  test('the insights route is admin-gated, parameter-strict, audited and no-store', () => {
    const route = readFileSync(join(REPO, 'src/app/api/research/insights/route.ts'), 'utf8')
    expect(route).toContain('requireAdmin()')
    expect(route).toContain('researchInsightsQuerySchema')
    expect(route).toContain('rateLimited(')
    expect(route).toContain('researchAuditEvent.create(')
    expect(route).toContain("'Cache-Control': 'no-store'")
  })
})
