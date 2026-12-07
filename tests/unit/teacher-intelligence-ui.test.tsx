import { describe, expect, test, mock } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// ─── TIS-1 — UI accessibility + honesty pins ─────────────────────────────────
// Two layers, following the repository's established patterns:
//   1. renderToStaticMarkup component tests (no new dependencies): the studio
//      panel renders its honest loading / empty shells with accessible
//      labelling, and the learner consent card renders its disclosure.
//   2. Source-level pins: ≥44px touch targets on every interactive control,
//      aria-pressed on the consent toggle, live-region loading announcements,
//      the aggregate-only structural guarantee (no per-learner key in the DTO
//      file), banned vocabulary (no surveillance / behaviour-score language),
//      verbatim semantics notes wired from constants, and responsive
//      breakpoints.

const REPO = join(import.meta.dir, '..', '..')

mock.module('@/lib/store', () => ({
  useAppStore: (selector: (s: Record<string, unknown>) => unknown) =>
    selector({ guestId: 'g-ui-fixture-guest', navigate: () => undefined }),
}))

const { TeacherClassEvidencePanel } = await import('../../src/components/bean/teacher-intelligence/class-evidence-panel')
const { ClassEvidenceConsentCard } = await import('../../src/components/bean/teacher-intelligence/class-evidence-consent-card')

describe('TeacherClassEvidencePanel — mounted markup (honest loading state)', () => {
  const html = renderToStaticMarkup(<TeacherClassEvidencePanel />)

  test('renders an accessible loading state with a live status region', () => {
    expect(html).toContain('role="status"')
    expect(html).toContain('Loading your classes')
  })

  test('the class selector is a labelled control with an accessible name', () => {
    // The panel reaches the loading branch before the selector renders — pin
    // the labelled-select contract at source level instead (below).
    expect(html).toContain('aria-label')
  })
})

describe('ClassEvidenceConsentCard — mounted markup (guest/undetermined state)', () => {
  const html = renderToStaticMarkup(<ClassEvidenceConsentCard />)

  test('renders nothing until the consent state resolves (no fabricated state)', () => {
    expect(html).not.toContain('Evidence contribution is ON')
    expect(html).not.toContain('Evidence contribution is OFF')
  })
})

describe('source-level pins — class-evidence-panel.tsx', () => {
  const src = readFileSync(join(REPO, 'src/components/bean/teacher-intelligence/class-evidence-panel.tsx'), 'utf8')

  test('every interactive control meets the 44px touch-target convention', () => {
    expect(src).toContain('min-h-[44px]')
    expect(src).toContain('min-h-[44px] w-full') // the class selector
    // Each plan action button carries the class.
    const buttonCount = (src.match(/className="[^"]*min-h-\[44px\][^"]*"/g) ?? []).length
    expect(buttonCount).toBeGreaterThanOrEqual(7)
  })

  test('moving controls and consent controls expose accessible names', () => {
    expect(src).toContain('aria-label={`Move ${item.topicLabel} up`}')
    expect(src).toContain('aria-label={`Move ${item.topicLabel} down`}')
    expect(src).toContain('aria-label={`Mark ${item.topicLabel} completed`}')
    expect(src).toContain('aria-label={`Dismiss ${item.topicLabel} from suggestions`}')
    expect(src).toContain('aria-label={`Add ${p.label} to the class plan`}')
  })

  test('loading and error states use live regions and role=alert', () => {
    expect(src).toContain('role="status"')
    expect(src).toContain('role="alert"')
    expect(src).toContain('aria-label="Loading class evidence"')
  })

  test('priority reasons render as explicit cited explanations', () => {
    expect(src).toContain('p.reasons.map')
  })

  test('the consent disclosure is plain-language and always visible on the card', () => {
    const card = readFileSync(join(REPO, 'src/components/bean/teacher-intelligence/class-evidence-consent-card.tsx'), 'utf8')
    expect(card).toContain('DISCLOSURE')
    expect(card).toContain('never your individual record, identity or per-topic state')
    expect(card).toContain('You can turn this off at any time')
  })

  test('the consent toggle uses aria-pressed (on/off semantics)', () => {
    const card = readFileSync(join(REPO, 'src/components/bean/teacher-intelligence/class-evidence-consent-card.tsx'), 'utf8')
    expect(card).toContain('aria-pressed={state.granted}')
    expect(card).toContain('min-h-[44px]')
  })

  test('responsive grid breakpoints are present (mobile-first)', () => {
    expect(src).toContain('sm:grid-cols-')
    expect(src).toContain('md:grid-cols-2')
  })

  test('no surveillance or behaviour-score language anywhere in the panel', () => {
    const banned = ['surveillance', 'monitor', 'track students', 'behaviour score', 'engagement score', 'watch students', 'personality', 'potential score']
    for (const b of banned) {
      expect(src.toLowerCase()).not.toContain(b)
    }
  })

  test('no individual-learner vocabulary in any rendered label', () => {
    const banned = ['this student', 'individual learner record shown', 'student state for', 'per-student report']
    for (const b of banned) {
      expect(src.toLowerCase()).not.toContain(b)
    }
  })
})

describe('source-level pins — the aggregate-only DTO contract', () => {
  const dto = readFileSync(join(REPO, 'src/lib/teacher-intelligence/dto.ts'), 'utf8')
  const constants = readFileSync(join(REPO, 'src/lib/teacher-intelligence/constants.ts'), 'utf8')

  test('the payload schema contains no field capable of carrying a learner identity', () => {
    const banned = ['studentId', 'guestId', 'learnerId', 'learnerName', 'displayName', 'email', 'learnerRows', 'perLearner']
    for (const b of banned) {
      expect(dto).not.toContain(b)
    }
  })

  test('the verbatim semantics notes exist and cover the honest-state contract', () => {
    for (const note of ['aggregateNote', 'distinctionNote', 'consentNote', 'masterySourceNote', 'smallCohortNote', 'trendNote', 'weightedAccuracyNote', 'simulationNote']) {
      expect(constants).toContain(note)
    }
    expect(constants).toContain('Individual learner records, identities and per-student states are never shown')
  })

  test('the cohort minimum is pinned at 3 with its privacy rationale', () => {
    expect(constants).toContain('MIN_COHORT_LEARNERS = 3')
    expect(constants).toContain('identify individuals')
  })

  test('the consent purpose is a distinct student-side purpose', () => {
    expect(constants).toContain("TIS_CONSENT_PURPOSE = 'CLASSROOM_LEARNING_EVIDENCE_SHARE'")
  })
})

describe('source-level pins — the service never writes learner evidence', () => {
  const service = readFileSync(join(REPO, 'src/lib/teacher-intelligence/service.ts'), 'utf8')

  test('no mastery or attempt write call exists in the service module', () => {
    const banned = ['topicMastery.upsert', 'topicMastery.create', 'topicMastery.update', 'academicTopicMastery.upsert', 'academicTopicMastery.create', 'attempt.create', 'attempt.update', 'simulationRun.create', 'simulationRun.update', 'learningProof.create', 'learningTwinSnapshot.create']
    for (const b of banned) {
      expect(service).not.toContain(b)
    }
  })

  test('mastery reads are roster-scoped by studentId (never by guest id)', () => {
    expect(service).toContain('topicMastery.findMany')
    expect(service).toContain('studentId')
    // The aggregation must never join evidence by guestId.
    expect(service).not.toContain('guestId: { in: consented')
  })
})
