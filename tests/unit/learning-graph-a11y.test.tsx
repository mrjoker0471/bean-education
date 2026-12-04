import { describe, expect, test, mock } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// ─── Knowledge Map — UI accessibility proofs ───────────────────────────────────
// Two layers, following the repository's established patterns:
//   1. renderToStaticMarkup component tests (no new dependencies): the mounted
//      section renders its honest loading shell, the domain group with
//      aria-pressed buttons and the accessible section/labelling structure.
//   2. Source-level pins (the list-filter CP-3 governance pattern): the ARIA
//      tree contract, keyboard support, live-region announcements, roving
//      tabindex, readable status text and ≥44px touch targets cannot regress.

const REPO = join(import.meta.dir, '..', '..')

// The component reads the app-wide zustand store for `navigate` — mock the
// module before importing the component (renderToStaticMarkup never runs
// effects, so no fetch occurs and the initial loading state renders).
mock.module('@/lib/store', () => ({
  useAppStore: (selector: (s: Record<string, unknown>) => unknown) =>
    selector({ guestId: 'g-ui-fixture-guest', navigate: () => undefined }),
}))

const { KnowledgeMapSection } = await import('../../src/components/bean/learning/knowledge-map')

describe('KnowledgeMapSection — mounted markup', () => {
  const html = renderToStaticMarkup(<KnowledgeMapSection guestId="g-ui-fixture-guest" />)

  test('renders an accessible section with an explicit name', () => {
    expect(html).toContain('aria-label="Knowledge map"')
    expect(html).toContain('Knowledge map')
  })

  test('exposes the domain selector as a named group of aria-pressed buttons', () => {
    expect(html).toContain('aria-label="Curriculum domain"')
    expect(html).toContain('aria-pressed="true"')
    expect(html).toContain('aria-pressed="false"')
    expect(html).toContain('Exam preparation')
    expect(html).toContain('Academic learning')
  })

  test('renders the honest loading skeleton with a status role', () => {
    expect(html).toContain('aria-label="Loading the knowledge map"')
    expect(html).toContain('role="status"')
  })

  test('announces politely for assistive tech', () => {
    expect(html).toContain('aria-live="polite"')
    expect(html).toContain('sr-only')
  })
})

describe('KnowledgeMapSection — source-level a11y pins', () => {
  const s = readFileSync(join(REPO, 'src/components/bean/learning/knowledge-map.tsx'), 'utf8')

  test('the curriculum browser is a real ARIA tree with treeitems, levels and expansion state', () => {
    expect(s).toContain('role="tree"')
    expect(s).toContain('role="treeitem"')
    expect(s).toContain('aria-level=')
    expect(s).toContain('aria-expanded=')
    expect(s).toContain('aria-selected=')
    expect(s).toContain('aria-label={`${map.tree.label} curriculum`}')
  })

  test('full keyboard navigation is bound (arrows, Home/End, Enter/Space) with roving tabindex', () => {
    for (const key of ['ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft', 'Home', 'End', 'Enter']) {
      expect(s).toContain(`'${key}'`)
    }
    expect(s).toContain('onKeyDown={onTreeKeyDown}')
    expect(s).toContain('tabIndex={focused ? 0 : -1}')
  })

  test('status filters and evidence filters are named groups with aria-pressed chips', () => {
    expect(s).toContain('aria-label="Filter by mastery status"')
    expect(s).toContain('aria-label="Filter by evidence"')
    expect(s).toContain('aria-pressed=')
  })

  test('every status renders readable text — never colour alone', () => {
    expect(s).toContain('{meta.label}')
    expect(s).toContain('function StatusDot')
    // the dot is decorative only — readable status text lives beside it
    expect(s).toContain("aria-hidden\n    />")
  })

  test('filter result counts and selection changes are announced via the polite live region', () => {
    expect(s).toContain('aria-live="polite"')
    expect(s).toContain('setAnnouncement(')
    expect(s).toContain('matching topic')
  })

  test('touch targets stay at or above 44px', () => {
    expect(s).toContain('min-h-[44px]')
    expect(s).toContain('h-11 w-full')
  })

  test('empty, error and retry paths exist (no silent blank panels)', () => {
    expect(s).toContain('Nothing matches these filters')
    expect(s).toContain('The knowledge map could not be loaded')
    expect(s).toContain('Try again')
    expect(s).toContain('No exam catalogue has been published yet')
    expect(s).toContain('This topic could not be loaded')
    expect(s).toContain('Retry')
  })

  test('the exam selector and search input carry explicit labels', () => {
    expect(s).toContain('htmlFor="knowledge-map-exam"')
    expect(s).toContain('htmlFor="knowledge-map-search"')
    expect(s).toContain('className="sr-only"')
  })

  test('the academic domain renders a real course selector with honest visibility labels', () => {
    expect(s).toContain('htmlFor="knowledge-map-course"')
    expect(s).toContain('visibility.toLowerCase()')
    expect(s).toContain('No academic courses are visible to you yet')
    expect(s).toContain('published courses will appear here')
    // the stale "reserved" story is gone — the domain is real
    expect(s).not.toContain('not part of BEAN yet')
  })

  test('names both curriculum domains honestly in the availability line (renders after load)', () => {
    expect(s).toContain('Exam preparation and academic learning are both available')
  })

  test('mobile layout stacks (single column below lg) with a bounded side panel on desktop', () => {
    expect(s).toContain('lg:grid-cols-[minmax(0,1fr)_380px]')
  })

  test('document labels carry provenance and are kept out of the tree', () => {
    expect(s).toContain('Document learning activity (unmapped labels)')
    expect(s).toContain('item.provenance')
    expect(s).toContain('map.semantics.documentLabels')
  })
})
