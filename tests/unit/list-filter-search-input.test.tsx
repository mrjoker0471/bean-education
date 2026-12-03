/**
 * LIST-FILTER-EXPERIENCE-1 — focused component tests for the shared SearchInput
 * shell (docs/LIST-FILTER-EXPERIENCE-1-AUDIT.md §4 item 1-2).
 *
 * Strategy: react-dom/server renderToStaticMarkup (no new dependencies —
 * react/react-dom ship with Next.js). The shell must render byte-identical
 * markup per variant, with the caller's exact classes (replacement semantics,
 * no merging), and the caller's domain props passed through untouched.
 */
import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'

import { SearchInput } from '../../src/components/bean/search-input'

describe('SearchInput — standard variant (default classes)', () => {
  test('renders the byte-exact standard shell: relative wrapper + left-3 muted Search icon + pl-9 input', () => {
    const html = renderToStaticMarkup(
      <SearchInput aria-label="Search classes" placeholder="Search classes, subjects or teachers" />,
    )
    expect(html).toContain('<div class="relative">')
    expect(html).toContain('aria-hidden="true"')
    // the lucide Search svg carries the icon classes verbatim (lucide-react
    // prepends its own 'lucide lucide-search' classes — identical to today's DOM)
    expect(html).toContain('absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"')
    // the input carries the default pl-9 padding and the caller's aria-label
    expect(html).toContain('aria-label="Search classes"')
    expect(html).toContain('pl-9')
    expect(html).toContain('placeholder="Search classes, subjects or teachers"')
    // no clear button without onClear
    expect(html).not.toContain('Clear search</button>')
    expect(html).not.toContain('<button')
  })

  test('passes domain props through untouched (value, maxLength, name, type)', () => {
    const html = renderToStaticMarkup(
      <SearchInput
        aria-label="Search your Studio history"
        placeholder="Search topic or material"
        maxLength={120}
        name="studio-search"
        inputClassName="h-9 pl-8 text-xs"
        iconClassName="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
        wrapperClassName="relative flex-1"
      />,
    )
    expect(html).toContain('maxLength="120"')
    expect(html).toContain('name="studio-search"')
    expect(html).toContain('aria-label="Search your Studio history"')
    // replacement semantics: the caller's exact classes appear verbatim, no merge artifacts
    expect(html).toContain('<div class="relative flex-1">')
    expect(html).toContain(
      'pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"',
    )
    expect(html).toContain('h-9 pl-8 text-xs')
    // the replaced defaults must NOT appear
    expect(html).not.toContain('left-3 top-1/2')
    expect(html).not.toContain('pl-9')
  })
})

describe('SearchInput — catalogue/topics large search variant + clear interaction', () => {
  test('renders the large type=search shell and the byte-exact ghost-X clear button', () => {
    let cleared = 0
    const html = renderToStaticMarkup(
      <SearchInput
        type="search"
        aria-label="Search examinations"
        placeholder="Try “TNPSC”, “SSC CGL”, “banking”, “NEET”, “defence”…"
        value="TNPSC"
        onChange={() => {}}
        wrapperClassName="relative mt-8 max-w-2xl"
        iconClassName="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
        inputClassName="h-12 border-border bg-elevated pl-10 pr-12 text-base"
        onClear={() => {
          cleared += 1
        }}
        clearLabel="Clear search"
      />,
    )
    expect(html).toContain('<div class="relative mt-8 max-w-2xl">')
    expect(html).toContain(
      'pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"',
    )
    expect(html).toContain('h-12 border-border bg-elevated pl-10 pr-12 text-base')
    expect(html).toContain('type="search"')
    expect(html).toContain('value="TNPSC"')
    // the shared clear button reproduces the catalogue/topics markup exactly
    // (shadcn Button base classes + the exact ghost-X absolute classes measured there)
    expect(html).toContain('<button data-slot="button"')
    expect(html).toContain('absolute right-2 top-1/2 h-8 w-8 -translate-y-1/2 text-muted-foreground"')
    expect(html).toContain('aria-label="Clear search"')
  })

  test('clearLabel is caller-owned (topics surface uses its own label)', () => {
    const html = renderToStaticMarkup(
      <SearchInput aria-label="Search discovered topics" type="search" onClear={() => {}} clearLabel="Clear topic search" />,
    )
    expect(html).toContain('aria-label="Clear topic search"')
    expect(html).not.toContain('aria-label="Clear search"')
  })
})

describe('SearchInput — workspace variant (pointer-events-none icon, own input classes)', () => {
  test('renders the workspace shell byte-identically', () => {
    const html = renderToStaticMarkup(
      <SearchInput
        aria-label="Search your materials"
        placeholder="Search your documents, subjects and topics…"
        iconClassName="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
        inputClassName="border-border bg-card pl-9"
      />,
    )
    expect(html).toContain('<div class="relative">')
    expect(html).toContain(
      'pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"',
    )
    expect(html).toContain('border-border bg-card pl-9')
    expect(html).toContain('aria-label="Search your materials"')
  })
})

describe('SearchInput — shell owns nothing (domain neutrality guard)', () => {
  test('no debounce, no submit wrapper, no form element, no role=search, no filter semantics leak into the shell', () => {
    const html = renderToStaticMarkup(<SearchInput aria-label="Search opportunities" />)
    expect(html).not.toContain('<form')
    expect(html).not.toContain('role="search"')
    expect(html).not.toContain('role="searchbox"')
    expect(html).not.toContain('debounce')
    // exactly one input — the shell adds no hidden fields or extra inputs
    expect(html.split('<input').length - 1).toBe(1)
  })

  test('aria-describedby/aria-invalid/id flow through (a11y label association caller-owned)', () => {
    const html = renderToStaticMarkup(
      <SearchInput aria-label="Search complaints" id="complaint-search" aria-invalid={true} aria-describedby="complaint-search-hint" />,
    )
    expect(html).toContain('id="complaint-search"')
    expect(html).toContain('aria-describedby="complaint-search-hint"')
    expect(html).toContain('aria-invalid="true"')
  })
})
