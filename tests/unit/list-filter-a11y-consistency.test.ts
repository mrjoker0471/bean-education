/**
 * LIST-FILTER-EXPERIENCE-1 CP-3 — a11y consistency corrections, pinned.
 *
 * These are source-level invariants (the repo's test-pinned-governance-surface
 * pattern): the corrections are attribute-level ARIA fixes whose markup renders
 * behind data gates, so the pin asserts the exact corrected attributes are
 * present and the historical misuses are gone. If a future edit reintroduces a
 * misuse, the pin fails loudly.
 *
 * Corrections (docs/LIST-FILTER-EXPERIENCE-1-AUDIT.md §4 item 4):
 * 1. academic-studio status filter: role="tab"/aria-selected misuse → single-select
 *    group semantics with aria-pressed (consistent with the four other chip
 *    implementations). The file's genuine navigation tablist is untouched.
 * 2. pyq-coverage chip row: named group (additive; wrap layout untouched).
 * 3. pyq review queue: live result-count line (matches catalogue/topics/studio).
 * 4. workspace library: sr-only live result count (additive, no visible change).
 */
import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const REPO = join(import.meta.dir, '..', '..')

function src(rel: string): string {
  return readFileSync(join(REPO, rel), 'utf8')
}

describe('list-filter-experience-1 — a11y consistency pins', () => {
  test('academic-studio status filter uses group + aria-pressed (never tablist/tab/aria-selected)', () => {
    const s = src('src/components/bean/academic-studio-tab.tsx')
    expect(s).toContain('role="group" aria-label="Status filter"')
    expect(s).toContain('aria-pressed={statusFilter === s}')
    expect(s).not.toContain('aria-label="Status filter" role="tablist"')
    expect(s).not.toContain('role="tab"\n                aria-selected')
    // the genuine navigation tablist (section switcher) must remain untouched
    expect(s).toContain('role="tablist" aria-label="Academic curation sections"')
    expect(s).toContain('aria-selected={section === s}')
  })

  test('pyq-coverage chip row is a named group without layout change', () => {
    const s = src('src/components/bean/pyq-coverage-tab.tsx')
    expect(s).toContain('role="group" aria-label="Question source and verification filters"')
    // the chips keep their historical single-select pressed semantics
    expect(s).toContain('aria-pressed={active}')
  })

  test('pyq review-queue count line is a polite live region', () => {
    const s = src('src/components/bean/views/pyq-studio-view.tsx')
    expect(s).toContain('aria-live="polite" aria-atomic="true"')
    expect(s).toContain('match the filters')
  })

  test('workspace library announces result counts via an sr-only live region (no visible layout change)', () => {
    const s = src('src/components/bean/views/workspace-view.tsx')
    expect(s).toContain('className="sr-only" aria-live="polite" aria-atomic="true"')
    expect(s).toContain('No materials match the current search and subject filter.')
  })

  test('the shared SearchInput remains domain-neutral (no filter semantics can leak into the shell)', () => {
    const s = src('src/components/bean/search-input.tsx')
    // code-level patterns only — doc comments are allowed to mention the words
    expect(s).not.toContain('useState(')
    expect(s).not.toContain('useEffect(')
    expect(s).not.toContain('setTimeout(')
    expect(s).not.toContain('toLowerCase(')
    expect(s).not.toContain('.includes(')
    expect(s).not.toContain('.trim(')
    expect(s).not.toContain('fetch(')
    // no hooks, no imports beyond the three UI atoms — the shell cannot grow logic
    expect(s).not.toContain("from 'react-dom")
    expect(s).toContain("from 'lucide-react'")
  })
})
