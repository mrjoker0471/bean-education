import { describe, expect, test, mock } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// ─── Simulation Universe — UI accessibility + honesty pins (SIMULATION-UNIVERSE-1) ──
// Two layers, following the repository's established patterns:
//   1. renderToStaticMarkup component tests (no new dependencies): the mounted
//      surfaces render their honest loading shells with accessible labelling.
//   2. Source-level pins (the list-filter CP-3 governance pattern): ≥44px touch
//      targets, live-region announcements, progressbar semantics, option
//      aria-pressed, the verbatim semantics disclosure, banned vocabulary
//      (no gamified/mastery-claiming UI copy) and responsive breakpoints.

const REPO = join(import.meta.dir, '..', '..')

mock.module('@/lib/store', () => ({
  useAppStore: (selector: (s: Record<string, unknown>) => unknown) =>
    selector({ guestId: 'g-ui-fixture-guest', navigate: () => undefined }),
}))

const { SimulationsView, SimulationDetailView } = await import('../../src/components/bean/views/simulation-view')
const { SimulationRunView } = await import('../../src/components/bean/views/simulation-run-view')

describe('SimulationsView — mounted markup (honest loading state)', () => {
  const html = renderToStaticMarkup(<SimulationsView />)

  test('renders an accessible region with an explicit name', () => {
    expect(html).toContain('aria-label="Simulation Universe"')
  })

  test('renders the honest loading skeleton with a busy state and live region', () => {
    expect(html).toContain('aria-busy="true"')
    expect(html).toContain('aria-live="polite"')
    expect(html).toContain('Loading scenarios')
  })

  test('announces politely for assistive tech with sr-only status text', () => {
    expect(html).toContain('sr-only')
  })
})

describe('SimulationDetailView — mounted markup (honest loading state)', () => {
  const html = renderToStaticMarkup(<SimulationDetailView scenarioId="su1-streetlight-fault" />)

  test('renders the loading skeleton with a busy state', () => {
    expect(html).toContain('aria-busy="true"')
    expect(html).toContain('Loading scenario')
  })
})

describe('SimulationRunView — mounted markup (honest loading state)', () => {
  const html = renderToStaticMarkup(<SimulationRunView runId="run-fixture" />)

  test('renders the loading skeleton with a busy state and live region', () => {
    expect(html).toContain('aria-busy="true"')
    expect(html).toContain('aria-live="polite"')
  })
})

describe('simulation-view.tsx — source-level pins', () => {
  const s = readFileSync(join(REPO, 'src/components/bean/views/simulation-view.tsx'), 'utf8')

  test('touch targets: buttons are at least 44px on both surfaces', () => {
    const count = (s.match(/min-h-\[44px\]/g) ?? []).length
    expect(count).toBeGreaterThanOrEqual(6)
  })

  test('responsive: layout adapts from mobile up (sm:/grid breakpoints present)', () => {
    expect(s).toContain('sm:grid-cols-2')
    expect(s).toContain('sm:flex-row')
    expect(s).toContain('max-w-6xl')
  })

  test('curriculum alignment has an accessible label and an honest unresolvable state', () => {
    expect(s).toContain('aria-label="Curriculum alignment"')
    expect(s).toContain('Curriculum node not in this catalogue yet')
  })

  test('provenance is labelled in the UI (BEAN original, never exam material)', () => {
    expect(s).toContain('BEAN original practice content')
  })

  test('run history distinguishes status with readable badges (In progress / Completed / Abandoned)', () => {
    expect(s).toContain('In progress')
    expect(s).toContain('Completed')
    expect(s).toContain('Abandoned')
  })

  test('history truncation is stated honestly, never silently dropped', () => {
    expect(s).toContain('Showing your 20 most recent runs')
  })

  test('no gamification or mastery-claiming copy in the hub/detail UI', () => {
    const banned = ['level up', 'achievement unlocked', 'you have mastered', 'certified', '\\bxp\\b']
    const lower = s.toLowerCase()
    for (const word of banned) {
      const re = new RegExp(word, 'i')
      expect(re.test(lower)).toBe(false)
    }
  })

  test('the verbatim semantics disclosure is rendered in the hub', () => {
    expect(s).toContain('{SIMULATION_SEMANTICS_NOTE}')
  })
})

describe('simulation-run-view.tsx — source-level pins', () => {
  const s = readFileSync(join(REPO, 'src/components/bean/views/simulation-run-view.tsx'), 'utf8')

  test('decision options are a named group with aria-pressed single-select semantics', () => {
    expect(s).toContain('role="group"')
    expect(s).toContain('aria-pressed={selected}')
    expect(s).toContain('Choose one option')
  })

  test('progress uses the progressbar role with min/max/now values', () => {
    expect(s).toContain('role="progressbar"')
    expect(s).toContain('aria-valuemin={0}')
    expect(s).toContain('aria-valuemax={state.decisionCount}')
    expect(s).toContain('aria-valuenow={state.recordedCount}')
  })

  test('commit and resync events are announced to assistive tech', () => {
    expect(s).toContain('aria-live="polite"')
    expect(s).toContain('role="status"')
    expect(s).toContain('role="alert"')
  })

  test('out-of-sequence writes resync from the server with an honest explanation', () => {
    expect(s).toContain('Your view was out of sync')
    expect(s).toContain('refreshed from the server')
  })

  test('tier bands use readable names, never raw enum jargon', () => {
    expect(s).toContain('Model band')
    expect(s).toContain('Acceptable band')
    expect(s).toContain('Poor band')
  })

  test('skipped decisions are described as honest gaps in the review', () => {
    expect(s).toContain('honest gap')
    expect(s).toContain('counted as neither right nor wrong')
  })

  test('abandon is a two-step confirm (AlertDialog), never a destructive surprise', () => {
    expect(s).toContain('Abandon this run?')
    expect(s).toContain('Keep run')
  })

  test('submit is explicit and explains the server-side computation', () => {
    expect(s).toContain('Submitting computes your outcome server-side')
    expect(s).toContain('honest gaps')
  })

  test('the outcome review carries the verbatim non-mastery note and model reference', () => {
    expect(s).toContain('{outcome.unprovenNote}')
    expect(s).toContain('Model-band reference')
  })

  test('route-back: resolved alignments deep-link into the existing topic experience', () => {
    expect(s).toContain('window.location.hash = a.linkHref!')
    expect(s).toContain('Practise')
    expect(s).toContain('not in this catalogue yet')
  })

  test('touch targets and responsive layout are present in the runner', () => {
    const count = (s.match(/min-h-\[44px\]/g) ?? []).length
    expect(count).toBeGreaterThanOrEqual(5)
    expect(s).toContain('max-w-3xl')
    expect(s).toContain('sm:px-6')
    expect(s).toContain('flex-wrap')
  })

  test('the semantics note is rendered again at the bottom of the runner', () => {
    expect(s).toContain('{SIMULATION_SEMANTICS_NOTE}')
  })
})
