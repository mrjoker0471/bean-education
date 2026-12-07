import { describe, expect, test, mock } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// ─── BEAN FuturePath — UI accessibility + honesty proofs (BEAN-FUTUREPATH-1) ───
// Two layers, following the repository's established patterns:
//   1. renderToStaticMarkup component tests: the mounted view renders its
//      accessible loading/empty shells, the stated-goal framing and the
//      goal-card list semantics.
//   2. Source-level pins (the list-filter CP-3 governance pattern): ≥44px
//      touch targets, honest states (first-use, no-mapping, unmapped
//      requirements), provenance labelling ("You stated this"), the banned
//      vocabulary ban (no readiness/percentage-of-goal/predicted-date), the
//      verbatim semantics disclosure and keyboard-focusable controls.

const REPO = join(import.meta.dir, '..', '..')

mock.module('@/lib/store', () => ({
  useAppStore: (selector: (s: Record<string, unknown>) => unknown) =>
    selector({ guestId: 'g-fp-ui-fixture', navigate: () => undefined }),
}))

const { FuturePathView } = await import('../../src/components/bean/views/futurepath-view')
const { GoalDetail } = await import('../../src/components/bean/futurepath/goal-detail')

describe('FuturePathView — mounted markup', () => {
  const html = renderToStaticMarkup(<FuturePathView />)

  test('renders an honest loading skeleton with a status role', () => {
    expect(html).toContain('role="status"')
    expect(html).toContain('aria-label="Loading FuturePath goals"')
  })
})

describe('GoalDetail — mounted markup (loading + not-found shells)', () => {
  const loadingHtml = renderToStaticMarkup(<GoalDetail goalId="g1" onBack={() => undefined} />)

  test('renders the accessible loading shell', () => {
    expect(loadingHtml).toContain('aria-label="Loading goal detail"')
    expect(loadingHtml).toContain('role="status"')
  })
})

describe('FuturePath — source-level a11y and honesty pins', () => {
  const view = readFileSync(join(REPO, 'src/components/bean/views/futurepath-view.tsx'), 'utf8')
  const detail = readFileSync(join(REPO, 'src/components/bean/futurepath/goal-detail.tsx'), 'utf8')
  const createDialog = readFileSync(join(REPO, 'src/components/bean/futurepath/create-goal-dialog.tsx'), 'utf8')

  test('every interactive control keeps the ≥44px touch-target contract', () => {
    // The button components render with the shared classes; the source must
    // apply min-h-[44px] to every custom control.
    for (const s of [view, detail, createDialog]) {
      expect(s).toContain('min-h-[44px]')
    }
    expect(detail.match(/min-h-\[44px\]/g)?.length ?? 0).toBeGreaterThanOrEqual(10)
  })

  test('the stated record carries learner provenance labelling — never inferred', () => {
    expect(detail).toContain('You stated this')
    expect(detail).toContain('aria-label="Your stated goal"')
    expect(createDialog).toContain('nothing is inferred')
  })

  test('stated-only goals are a first-class honest state (no invented mapping)', () => {
    expect(detail).toContain('No verified requirement mapping yet')
    expect(detail).toContain('Stated-only goal — no curriculum scope mapped yet')
    expect(createDialog).toContain('does not invent requirements')
  })

  test('unmapped requirements stay unmapped with no invented state', () => {
    expect(detail).toContain('Unmapped')
    expect(detail).toContain('unmapped, with no state invented')
    expect(detail).toContain('Not assessable')
    expect(detail).toContain('nothing is claimed')
  })

  test('honest first-use and empty states exist', () => {
    expect(view).toContain('No goals yet')
    expect(view).toContain('State your first goal')
    expect(view).toContain('unknown evidence stays unknown')
    expect(detail).toContain('No requirements stated yet')
  })

  test('keyboard-reachable disclosures (buttons with aria-expanded, not click-only divs)', () => {
    expect(detail).toContain('aria-expanded={stagesOpen}')
    expect(detail).toContain('aria-expanded={dismissedOpen}')
    expect(detail).toContain('aria-expanded={eventsOpen}')
  })

  test('polite live regions announce factual summaries', () => {
    expect(detail).toContain('aria-live="polite"')
    expect(view).toContain('aria-live="polite"')
  })

  test('banned vocabulary never appears in the UI: no readiness, no % of goal, no predicted dates', () => {
    // Scan rendered-string sources only — comments legitimately NAME the bans
    // that the code enforces.
    const stripComments = (src: string) =>
      src
        .split('\n')
        .filter(l => !l.trim().startsWith('//'))
        .join('\n')
    const all = stripComments(view + detail + createDialog)
    expect(all.toLowerCase()).not.toContain('readiness')
    expect(all.toLowerCase()).not.toContain('percent of your goal')
    expect(all.toLowerCase()).not.toContain('predicted date')
    expect(all.toLowerCase()).not.toContain('success probability')
    expect(all.toLowerCase()).not.toMatch(/% of your goal/)
    // the deadline is arithmetic only
    expect(detail).toContain('remaining (your stated deadline)')
    expect(detail).toContain('past your stated deadline')
    expect(createDialog).toContain('shown as days remaining only')
  })

  test('steps always explain WHY they appear (the reason is rendered beside every step)', () => {
    expect(detail).toContain('Why this step:')
    expect(detail).toContain('step.reason')
  })

  test('the verbatim semantics disclosure renders inside the detail surface', () => {
    expect(detail).toContain('How FuturePath works')
    expect(detail).toContain('Object.values(detail.semantics)')
  })

  test('goal cards and rows carry accessible names for keyboard and screen-reader navigation', () => {
    expect(view).toContain('aria-label={`Open goal: ${goal.title}`}')
    expect(view).toContain('data-testid="futurepath-goal-card"')
    expect(detail).toContain('aria-label={`Remove requirement ${req.label ?? req.nodeId}`}')
    expect(detail).toContain('aria-label={`Dismiss step: ${step.label}`}')
    expect(detail).toContain('aria-label="Move step up"')
    expect(detail).toContain('aria-label="Move step down"')
  })

  test('navigation registration keeps activeFor disjoint and the menu entry present', () => {
    const nav = readFileSync(join(REPO, 'src/lib/navigation.ts'), 'utf8')
    expect(nav).toContain("key: 'futurepath'")
    expect(nav).toContain("hash: '#/futurepath'")
    expect(nav).toContain("activeFor: ['futurepath', 'futurepath-goal']")
    // route parsing round-trips the deep link
    const store = readFileSync(join(REPO, 'src/lib/store.ts'), 'utf8')
    expect(store).toContain("case 'futurepath':")
    expect(store).toContain("view: 'futurepath-goal'")
    expect(store).toContain("case 'futurepath-goal': return `#/futurepath/${encodeURIComponent(route.goalId)}`")
  })

  test('the route union stays additive — every pre-existing view still parses', () => {
    const store = readFileSync(join(REPO, 'src/lib/store.ts'), 'utf8')
    for (const v of ["view: 'goals'", "view: 'learning'", "view: 'simulations'", "view: 'academic'", "view: 'dashboard'"]) {
      expect(store).toContain(`{ ${v}`)
    }
  })

  test('the create dialog picker draws from the REAL catalogues (no free-text concepts)', () => {
    expect(createDialog).toContain('api.exams()')
    expect(createDialog).toContain('api.academicCourses()')
    expect(createDialog).toContain('Map this goal to a curriculum scope')
  })
})
