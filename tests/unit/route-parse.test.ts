import { describe, it, expect } from 'bun:test'
import { canonicalizeHash, parseHash, routeToHash } from '@/lib/store'

// Hash router additions (Phase 2A): the #/auth route must parse and round-trip
// while every existing route keeps parsing exactly as before.

describe('parseHash', () => {
  it('parses the auth route', () => {
    expect(parseHash('#/auth')).toEqual({ view: 'auth' })
  })

  it('keeps existing routes parsing correctly', () => {
    expect(parseHash('#/')).toEqual({ view: 'home' })
    expect(parseHash('')).toEqual({ view: 'home' })
    expect(parseHash('#/catalog?category=engineering&q=gate')).toEqual({ view: 'catalog', category: 'engineering', q: 'gate' })
    expect(parseHash('#/exam/cuet-ug?tab=syllabus')).toEqual({ view: 'exam', slug: 'cuet-ug', tab: 'syllabus' })
    expect(parseHash('#/topic/abc')).toEqual({ view: 'topic', topicId: 'abc' })
    expect(parseHash('#/result/xyz?q=q1')).toEqual({ view: 'result', attemptId: 'xyz', questionId: 'q1' })
    expect(parseHash('#/riishe')).toEqual({ view: 'riishe' })
    expect(parseHash('#/nope')).toEqual({ view: 'not-found' })
  })
})

describe('parseHash — BEAN Teach routes (Phase 4A)', () => {
  it('parses the classes marketplace and detail routes', () => {
    expect(parseHash('#/classes')).toEqual({ view: 'classes', tab: 'browse' })
    expect(parseHash('#/classes?tab=bookings')).toEqual({ view: 'classes', tab: 'bookings' })
    expect(parseHash('#/classes/abc123')).toEqual({ view: 'class', classId: 'abc123' })
  })

  it('parses the teach apply/dashboard/review routes', () => {
    expect(parseHash('#/teach/apply')).toEqual({ view: 'teach-apply' })
    expect(parseHash('#/teach/dashboard')).toEqual({ view: 'teach-dashboard' })
    expect(parseHash('#/teach/review')).toEqual({ view: 'teach-review' })
  })

  it('unknown teach sub-routes fall through to not-found', () => {
    expect(parseHash('#/teach')).toEqual({ view: 'not-found' })
    expect(parseHash('#/teach/nope')).toEqual({ view: 'not-found' })
  })

  it('round-trips the new routes through routeToHash', async () => {
    const { routeToHash } = await import('@/lib/store')
    expect(routeToHash({ view: 'classes' })).toBe('#/classes')
    expect(routeToHash({ view: 'classes', tab: 'bookings' })).toBe('#/classes?tab=bookings')
    expect(routeToHash({ view: 'class', classId: 'abc' })).toBe('#/classes/abc')
    expect(routeToHash({ view: 'teach-apply' })).toBe('#/teach/apply')
    expect(routeToHash({ view: 'teach-dashboard' })).toBe('#/teach/dashboard')
    expect(routeToHash({ view: 'teach-review' })).toBe('#/teach/review')
  })
})

// ─── PRODUCT-CONSOLIDATION-1: legacy aliases, canonicalization, topics ────────
// F8/F9: the topics browser is reachable; the never-emitted riishe-research
// spellings canonicalize to the #/riishe/research form on boot/hashchange.

describe('parseHash — topics route (F8)', () => {
  it('parses the topics browser', () => {
    expect(parseHash('#/topics')).toEqual({ view: 'topics' })
    expect(routeToHash({ view: 'topics' })).toBe('#/topics')
  })
})

describe('parseHash — riishe research spellings', () => {
  it('the canonical #/riishe/research forms parse (existing behaviour, now locked)', () => {
    expect(parseHash('#/riishe/research')).toEqual({ view: 'riishe-research' })
    expect(parseHash('#/riishe/research/session-1')).toEqual({ view: 'riishe-research-session', sessionId: 'session-1' })
    expect(routeToHash({ view: 'riishe-research' })).toBe('#/riishe/research')
    expect(routeToHash({ view: 'riishe-research-session', sessionId: 'abc' })).toBe('#/riishe/research/abc')
  })

  it('legacy alias spellings still parse (backward compatibility)', () => {
    expect(parseHash('#/riishe-research')).toEqual({ view: 'riishe-research' })
    expect(parseHash('#/riishe-research-session/abc')).toEqual({ view: 'riishe-research-session', sessionId: 'abc' })
  })
})

describe('canonicalizeHash — legacy spellings rewrite to the canonical form (F9)', () => {
  it('rewrites #/riishe-research to #/riishe/research', () => {
    expect(canonicalizeHash('#/riishe-research')).toBe('#/riishe/research')
  })

  it('rewrites #/riishe-research-session/:id to #/riishe/research/:id and keeps any query', () => {
    expect(canonicalizeHash('#/riishe-research-session/abc')).toBe('#/riishe/research/abc')
    expect(canonicalizeHash('#/riishe-research-session/abc?x=1')).toBe('#/riishe/research/abc?x=1')
  })

  it('leaves every other hash untouched (strict, exact matches only)', () => {
    expect(canonicalizeHash('#/riishe')).toBe('#/riishe')
    expect(canonicalizeHash('#/riishe/research')).toBe('#/riishe/research')
    expect(canonicalizeHash('#/riishe/doc-1?page=2')).toBe('#/riishe/doc-1?page=2')
    expect(canonicalizeHash('#/catalog?q=test')).toBe('#/catalog?q=test')
    expect(canonicalizeHash('#/')).toBe('#/')
    expect(canonicalizeHash('')).toBe('')
  })

  it('never rewrites a spelling that would change meaning (sub-paths under the alias are not aliases)', () => {
    // '#/riishe-research/xyz' was never emitted and parseHash ignores the extra
    // segment — canonicalization must NOT touch it (strictness by design).
    expect(canonicalizeHash('#/riishe-research/xyz')).toBe('#/riishe-research/xyz')
  })

  it('a canonicalized alias parses identically to the canonical spelling', () => {
    expect(parseHash(canonicalizeHash('#/riishe-research'))).toEqual(parseHash('#/riishe/research'))
    expect(parseHash(canonicalizeHash('#/riishe-research-session/s9'))).toEqual(parseHash('#/riishe/research/s9'))
  })

  it('the broken #/teach-apply spelling stays not-found (F1 fixed at the source, not widened)', () => {
    expect(parseHash('#/teach-apply')).toEqual({ view: 'not-found' })
    expect(canonicalizeHash('#/teach-apply')).toBe('#/teach-apply')
    expect(parseHash('#/teach/apply').view).toBe('teach-apply')
  })
})
