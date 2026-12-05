import { describe, expect, test, mock } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// ─── Learning Digital Twin — UI accessibility proofs (LEARNING-DIGITAL-TWIN-1) ──
// Two layers, following the repository's established patterns:
//   1. renderToStaticMarkup component tests (no new dependencies): the mounted
//      section renders its honest loading shell, the domain group with
//      aria-pressed buttons and the accessible section/labelling structure.
//   2. Source-level pins (the list-filter CP-3 governance pattern): the
//      category-filter group, the polite live region, the fingerprint
//      labelling, the honest category explanations, the bounded scroll area,
//      ≥44px touch targets and the no-degraded-mode rule cannot regress.

const REPO = join(import.meta.dir, '..', '..')

// TwinSection fetches via api.learningTwin in an effect — renderToStaticMarkup
// never runs effects, so no fetch occurs and the initial loading state renders.
// The app store is read for navigate (same mock pattern as the knowledge map).
mock.module('@/lib/store', () => ({
  useAppStore: (selector: (s: Record<string, unknown>) => unknown) =>
    selector({ guestId: 'g-ui-twin-fixture', navigate: () => undefined }),
}))

const { TwinSection } = await import('../../src/components/bean/learning/learning-twin')

describe('TwinSection — mounted markup', () => {
  const html = renderToStaticMarkup(<TwinSection guestId="g-ui-twin-fixture" />)

  test('renders an accessible section with an explicit name', () => {
    expect(html).toContain('aria-label="Learning Digital Twin"')
    expect(html).toContain('Learning Digital Twin')
  })

  test('exposes the domain selector as a named group of aria-pressed buttons', () => {
    expect(html).toContain('aria-label="Twin curriculum domain"')
    expect(html).toContain('aria-pressed="true"')
    expect(html).toContain('aria-pressed="false"')
    expect(html).toContain('Exam preparation')
    expect(html).toContain('Academic learning')
  })

  test('renders the honest loading skeleton with a status role', () => {
    expect(html).toContain('aria-label="Loading the learning digital twin"')
    expect(html).toContain('role="status"')
  })

  test('announces politely for assistive tech', () => {
    expect(html).toContain('aria-live="polite"')
    expect(html).toContain('sr-only')
  })
})

describe('TwinSection — source-level a11y and honesty pins', () => {
  const s = readFileSync(join(REPO, 'src/components/bean/learning/learning-twin.tsx'), 'utf8')

  test('the five twin categories all render readable labels — text always, never colour alone', () => {
    for (const label of ['Demonstrated', 'Regressed', 'Thin evidence', 'Not assessed', 'Not assessable']) {
      expect(s).toContain(`label: '${label}'`)
    }
    // Every category carries an honest explanation of WHY it exists.
    expect(s).toContain('Banded mastery backed by enough distinct answered questions')
    expect(s).toContain('never treated as zero mastery')
    expect(s).toContain('no instrument can assess it today')
    expect(s).toContain('nothing is claimed about this topic')
  })

  test('category filters are an announced group of aria-pressed buttons with ≥44px touch targets', () => {
    expect(s).toContain('aria-label="Filter twin topics by category"')
    expect(s).toContain('aria-pressed={filter === f}')
    expect(s).toContain('min-h-[44px]')
  })

  test('the topic list is bounded with a scrollable overflow area', () => {
    expect(s).toContain('max-h-96')
    expect(s).toContain('overflow-y-auto')
    expect(s).toContain('[scrollbar-width:thin]')
  })

  test('the fingerprint is announced with its full value for assistive tech', () => {
    expect(s).toContain('aria-label={`State fingerprint ${twin.fingerprint}`}')
  })

  test('the version strip states reproduction honestly', () => {
    expect(s).toContain('Reproduced from the same source evidence')
    expect(s).toContain('Source evidence changed — a new verified version was recorded')
    expect(s).toContain('First verified version')
  })

  test('changes are framed as facts — never as progress', () => {
    expect(s).toContain('Changes since version')
    expect(s).toContain('Curriculum edits are recorded as catalogue changes, never as learner progress')
    expect(s).toContain('the fingerprint covers the complete state')
  })

  test('the computation disclosure renders the honest semantics verbatim', () => {
    expect(s).toContain('How this twin is computed')
    expect(s).toContain('TWIN_SEMANTICS.source')
    expect(s).toContain('TWIN_SEMANTICS.categories')
    expect(s).toContain('TWIN_SEMANTICS.fingerprint')
    expect(s).toContain('TWIN_SEMANTICS.changes')
  })

  test('no internal model, hardware, backend availability or degraded-mode language anywhere', () => {
    const forbidden = ['degraded', 'fallback model', 'hardware', 'backend unavailable', 'LLM model', 'model selection', 'GPU']
    for (const word of forbidden) {
      expect(s.toLowerCase()).not.toContain(word)
    }
  })

  test('empty states are honest', () => {
    expect(s).toContain('has no published topics yet')
    expect(s).toContain('No twin scope available')
    expect(s).toContain('No topics in this category')
  })
})

describe('twin DTO semantics — source-level honesty pins', () => {
  const s = readFileSync(join(REPO, 'src/lib/learning/twin-dto.ts'), 'utf8')

  test('the semantics block pins the truth rules verbatim', () => {
    expect(s).toContain('No language model ever assigns mastery, scores or learner state')
    expect(s).toContain('Missing evidence is never turned into zero mastery')
    expect(s).toContain('Only real submitted attempts over verified catalogue questions establish demonstrated knowledge')
    expect(s).toContain('never predicts ability or potential')
  })
})
