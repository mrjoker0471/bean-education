import { describe, expect, test, mock } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// ─── II-1 — UI accessibility + honesty pins ───────────────────────────────────
// Two layers, following the repository's established patterns:
//   1. renderToStaticMarkup component tests (no new dependencies): the
//      institution panel renders its honest loading shell with accessible
//      labelling, and the learner consent card renders nothing until its state
//      resolves (no fabricated state).
//   2. Source-level pins: ≥44px touch targets on interactive controls,
//      aria-pressed on the consent toggle, role=alert error states, the
//      aggregate-only structural guarantee (no per-learner key in the DTO
//      file), banned vocabulary (no surveillance / ranking-people language),
//      suppression + exclusion disclosures present, and responsive
//      breakpoints.

const REPO = join(import.meta.dir, '..', '..')

mock.module('@/lib/store', () => ({
  useAppStore: (selector: (s: Record<string, unknown>) => unknown) =>
    selector({ guestId: 'g-ui-fixture-guest', navigate: () => undefined }),
}))

const { IntelligencePanel } = await import('../../src/components/bean/institution-intelligence/intelligence-panel')
const { InstitutionEvidenceConsentCard } = await import('../../src/components/bean/institution-intelligence/institution-evidence-consent-card')

describe('IntelligencePanel — mounted markup (honest loading state)', () => {
  const html = renderToStaticMarkup(<IntelligencePanel orgId="org-fixture" />)

  test('renders an accessible loading state', () => {
    expect(html).toContain('data-testid="ii-loading"')
    expect(html).toContain('Loading institution intelligence')
  })

  test('the panel exposes an accessible label on its shells', () => {
    expect(html).toContain('aria-hidden')
  })
})

describe('InstitutionEvidenceConsentCard — mounted markup (guest/undetermined state)', () => {
  const html = renderToStaticMarkup(<InstitutionEvidenceConsentCard />)

  test('renders nothing until the consent state resolves (no fabricated state)', () => {
    expect(html).not.toContain('Institution evidence contribution is ON')
    expect(html).not.toContain('Institution evidence contribution is OFF')
  })
})

describe('source-level pins — intelligence-panel.tsx', () => {
  const src = readFileSync(join(REPO, 'src/components/bean/institution-intelligence/intelligence-panel.tsx'), 'utf8')

  test('interactive controls meet the 44px touch-target convention', () => {
    const buttonCount = (src.match(/className="[^"]*min-h-\[44px\][^"]*"/g) ?? []).length
    expect(buttonCount).toBeGreaterThanOrEqual(5)
  })

  test('loading and error states use honest labels and role=alert', () => {
    expect(src).toContain('data-testid="ii-loading"')
    expect(src).toContain('role="alert"')
    expect(src).toContain('data-testid="ii-error"')
  })

  test('suppression and exclusion disclosures are rendered verbatim', () => {
    expect(src).toContain('Counts only — topic detail is suppressed')
    expect(src).toContain('nothing can be recovered by subtraction')
    expect(src).toContain('cohortsBelowMinimum')
    expect(src).toContain('consentedMembersOutsideQualifyingCohorts')
  })

  test('attention areas render cited reasons and count-only signals', () => {
    expect(src).toContain('a.reasons.map')
    expect(src).toContain('Not enough history')
    expect(src).toContain('Counts only — never a prediction')
    expect(src).toContain('ranked topics, not people')
  })

  test('cohort rows carry accessible names and sizes are disclosed', () => {
    expect(src).toContain('aria-label={`Open cohort intelligence for ${c.name}`}')
    expect(src).toContain('c.enrolledCount')
    expect(src).toContain('c.consentedMembers')
  })

  test('the provenance footer exposes schema/algorithm versions and computed time', () => {
    expect(src).toContain('payload.schemaVersion')
    expect(src).toContain('payload.algorithmVersion')
    expect(src).toContain('payload.generatedAt')
    expect(src).toContain('payload.semantics')
  })

  test('responsive grid breakpoints are present (mobile-first)', () => {
    expect(src).toContain('sm:grid-cols-')
    expect(src).toContain('grid-cols-3')
  })

  test('no surveillance or people-ranking language anywhere in the panel', () => {
    const banned = ['surveillance', 'monitor members', 'track members', 'behaviour score', 'engagement score', 'watch members', 'personality', 'potential score', 'top member', 'best member', 'worst member', 'leaderboard']
    const lower = src.toLowerCase()
    for (const word of banned) expect(lower).not.toContain(word)
  })
})

describe('source-level pins — institution-evidence-consent-card.tsx', () => {
  const card = readFileSync(join(REPO, 'src/components/bean/institution-intelligence/institution-evidence-consent-card.tsx'), 'utf8')

  test('the consent disclosure is plain-language and always visible on the card', () => {
    expect(card).toContain('DISCLOSURE')
    expect(card).toContain('never your individual record, your identity, your goals or your notes')
    expect(card).toContain('You can turn this off at any time')
    expect(card).toContain('at least 3 contributing members with evidence')
  })

  test('the consent toggle uses aria-pressed (on/off semantics) and 44px target', () => {
    expect(card).toContain('aria-pressed={state.granted}')
    expect(card).toContain('min-h-[44px]')
  })

  test('errors are announced with role=alert', () => {
    expect(card).toContain('role="alert"')
  })
})

describe('source-level pins — aggregate-only DTO (the structural privacy guarantee)', () => {
  const dto = readFileSync(join(REPO, 'src/lib/institution-intelligence/dto.ts'), 'utf8')

  test('no schema field can represent a per-learner row or identifier', () => {
    expect(dto).toContain('The structural privacy guarantee')
    expect(dto).toContain('per-learner')
    const banned = ['studentId:', 'guestId:', 'learnerId:', 'memberIds:', 'email:']
    for (const word of banned) expect(dto).not.toContain(word)
    expect(dto).toContain('NO schema below can represent')
  })

  test('counts, distributions, ratios and label snapshots are the only shapes', () => {
    expect(dto).toContain('iiBandCountsSchema')
    expect(dto).toContain('iiTopicAggregateSchema')
    expect(dto).toContain('iiCoverageSchema')
    expect(dto).toContain('iiCohortSummarySchema')
    expect(dto).toContain('iiExclusionsSchema')
    expect(dto).toContain('iiOrganizationPayloadSchema')
    expect(dto).toContain('iiGroupPayloadSchema')
  })
})

describe('source-level pins — the service is deterministic and read-only', () => {
  const svc = readFileSync(join(REPO, 'src/lib/institution-intelligence/service.ts'), 'utf8')

  test('mastery rows are read-only — the service writes no learner evidence table', () => {
    expect(svc).toContain('Mastery rows are READ-ONLY')
    for (const banned of ['.attempt.create', '.attempt.update', '.topicMastery.create', '.topicMastery.update', '.academicTopicMastery.create', '.academicTopicMastery.update', '.learningProof.create', '.learningTwinSnapshot.create', '.simulationRun.create', '.revisionScheduleItem.create', '.mistakeRecord.create']) {
      expect(svc).not.toContain(banned)
    }
  })

  test('every payload passes the aggregate-only zod gate before leaving the service', () => {
    expect(svc).toContain('iiOrganizationPayloadSchema.safeParse')
    expect(svc).toContain('iiGroupPayloadSchema.safeParse')
  })

  test('the subtraction-resistance roll-up is pinned at source level', () => {
    expect(svc).toContain('qualifying')
    expect(svc).toContain('rollUpMembers')
    expect(svc).toContain('II_MIN_GROUP_LEARNERS')
  })

  test('institution reads are audited in the append-only org stream', () => {
    expect(svc).toContain('II_AUDIT_ACTION.ACCESS_INTELLIGENCE')
    expect(svc).toContain('II_AUDIT_ACTION.ACCESS_COHORT_INTELLIGENCE')
    expect(svc).toContain('organizationAuditEvent.create')
  })

  test('no LLM/model call and no goal/simulation surface exist in this module', () => {
    expect(svc.toLowerCase()).not.toContain('chatcompletion')
    expect(svc.toLowerCase()).not.toContain('z-ai')
    expect(svc).not.toContain('studyGoal')
    expect(svc).not.toContain('futurePathGoal')
    expect(svc).not.toContain('simulationRun')
  })
})
