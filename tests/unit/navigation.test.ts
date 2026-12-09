// ─── PRODUCT-CONSOLIDATION-1: primary navigation invariants ───────────────────
// `src/lib/navigation.ts` is the single source of truth for the desktop AND
// mobile header (header.tsx renders the same definitions for both surfaces).
// These tests lock the consolidation guarantees:
//   1. Active-state ownership is DISJOINT per rendered role set — two nav items
//      can never highlight simultaneously for one route view (F3).
//   2. Every view that should highlight has exactly one owner; the views that
//      intentionally own none are exactly the documented NAV_UNOWNED_VIEWS list.
//   3. Role-gated surfaces are grouped: admins get ONE Administration menu
//      (five consoles + PYQ Studio); curator-only accounts keep PYQ Studio
//      top-level (F6). Server authorization remains the authoritative check.
//   4. Every nav hash parses to the intended view — no dead destinations.
//   5. Labels are unique within a set (one name per destination).

import { describe, it, expect } from 'bun:test'
import { parseHash, routeToHash } from '@/lib/store'
import {
  ADMIN_MENU,
  BEAN_ITEM,
  PYQ_STUDIO_ADMIN_ITEM,
  PYQ_STUDIO_ITEM,
  collectActiveViews,
  GUEST_NAV,
  MY_LEARNING_MENU,
  MY_LEARNING_TRIGGER,
  NAV_UNOWNED_VIEWS,
  RIISHE_ITEM,
  SIGNED_IN_NAV,
  navItemIsActive,
  type NavItemDef,
} from '@/lib/navigation'

/** Guest-rendered set. */
const GUEST_SET: NavItemDef[] = [...GUEST_NAV, RIISHE_ITEM, BEAN_ITEM]
/** Signed-in, non-privileged (student) rendered set. */
const STUDENT_SET: NavItemDef[] = [...SIGNED_IN_NAV, RIISHE_ITEM, BEAN_ITEM]
/** Curator-only rendered set (PYQ_CURATOR without ADMIN): studio stays top-level. */
const CURATOR_ONLY_SET: NavItemDef[] = [...STUDENT_SET, PYQ_STUDIO_ITEM]
/** Admin rendered set: PYQ Studio lives INSIDE the Administration menu. */
const ADMIN_SET: NavItemDef[] = [...STUDENT_SET, ...ADMIN_MENU, PYQ_STUDIO_ADMIN_ITEM]

/** What the header passes to the Administration dropdown for admins. */
const ADMIN_MENU_CONTENT: NavItemDef[] = [...ADMIN_MENU, PYQ_STUDIO_ADMIN_ITEM]

/** Every view token must appear in at most one item's activeFor set. */
function ownershipMap(set: NavItemDef[]): Map<string, string> {
  const seen = new Map<string, string>()
  for (const item of set) {
    for (const view of item.activeFor) {
      const previous = seen.get(view)
      expect(previous).toBeUndefined()
      seen.set(view, item.key)
    }
  }
  return seen
}

describe('navigation — active-state ownership (F3/F4)', () => {
  it('guest set owns every view exactly once (no collisions)', () => {
    const seen = ownershipMap(GUEST_SET)
    expect(seen.get('materials')).toBe('materials') // guest "My Materials" owns materials
    expect(seen.get('riishe')).toBe('riishe') // Riishe AI owns the Riishe surface
    expect(seen.get('topics')).toBe('riishe') // topics browser lives in the Riishe domain
    expect(seen.get('bean')).toBe('bean')
    expect(seen.get('classroom')).toBe('classes')
  })

  it('student set owns every view exactly once (no collisions)', () => {
    const seen = ownershipMap(STUDENT_SET)
    expect(seen.get('workspace')).toBe('my-learning') // My Learning trigger owns the group
    expect(seen.get('materials')).toBe('my-learning') // signed-in materials highlights My Learning
    expect(seen.get('learning')).toBe('my-learning')
    expect(seen.get('goals')).toBe('my-learning')
    expect(seen.get('progress')).toBe('my-learning')
    expect(seen.get('institution-group')).toBe('institution') // F4: deep group highlights Institution
    expect(seen.get('career-employer-org')).toBe('career') // F4: employer workspace highlights Career
    expect(seen.get('teach-apply')).toBe('classes')
    expect(seen.has('pyq-studio')).toBe(false) // students are never curators
  })

  it('curator-only set owns pyq-studio exactly once (top-level studio item)', () => {
    const seen = ownershipMap(CURATOR_ONLY_SET)
    expect(seen.get('pyq-studio')).toBe('pyq')
  })

  it('admin set owns pyq-studio exactly once (inside the Administration menu)', () => {
    const seen = ownershipMap(ADMIN_SET)
    expect(seen.get('pyq-studio')).toBe('pyq')
    expect(seen.get('admin-trust')).toBe('admin-trust')
    expect(seen.get('admin-ci5-reviewers')).toBe('admin-ci5-reviewers')
  })

  it('Riishe item no longer claims materials (the F3 collision is gone)', () => {
    expect(RIISHE_ITEM.activeFor).not.toContain('materials')
    expect(RIISHE_ITEM.activeFor).toContain('riishe')
    expect(RIISHE_ITEM.activeFor).toContain('riishe-research')
    expect(RIISHE_ITEM.activeFor).toContain('riishe-research-session')
  })
})

describe('navigation — My Learning grouping (F6 compact signed-in nav)', () => {
  it('the trigger owns exactly the union of its menu items', () => {
    const menuViews = [...collectActiveViews(MY_LEARNING_MENU)].sort()
    expect([...MY_LEARNING_TRIGGER.activeFor].sort()).toEqual(menuViews)
    // BEAN-FUTUREPATH-1 adds the FuturePath entry (hub + goal deep link).
    expect(menuViews).toEqual(['futurepath', 'futurepath-goal', 'goals', 'learning', 'materials', 'progress', 'workspace'])
  })

  it('every menu item hash parses (dropdown content never dead-ends)', () => {
    for (const item of MY_LEARNING_MENU) {
      expect(parseHash(item.hash).view).not.toBe('not-found')
    }
  })

  it('the signed-in top-level set is compact (8 items incl. the My Learning trigger)', () => {
    expect(SIGNED_IN_NAV.length).toBe(8)
    expect(SIGNED_IN_NAV.map(i => i.key)).toEqual([
      'dashboard', 'my-learning', 'classes', 'institution', 'career', 'catalog', 'academic', 'simulations',
    ])
  })
})

describe('navigation — coverage', () => {
  // Every view of the Route union a signed-in user can reach (58 views).
  const SIGNED_IN_REACHABLE = [
    'home', 'catalog', 'exam', 'topic', 'test', 'result', 'bean', 'progress', 'pdf',
    'materials', 'riishe', 'riishe-research', 'riishe-research-session', 'practice',
    'topics', 'settings', 'auth', 'onboarding', 'dashboard', 'workspace', 'goals',
    'learning', 'pyq-studio', 'academic', 'academic-course', 'academic-paper',
    // SIMULATION-UNIVERSE-1 — scenario practice surfaces
    'simulations', 'simulation', 'simulation-run',
    'classes', 'class', 'teach-apply', 'teach-dashboard', 'teach-review',
    'classroom', 'admin-trust', 'admin-ci5-reviewers', 'reviewer-workspace',
    'expert-apply', 'expert-directory', 'my-reports', 'trust-policy', 'terms',
    'privacy', 'institution', 'institution-org', 'institution-group', 'career',
    'career-profile', 'career-portfolio', 'career-opportunities', 'career-opportunity',
    'career-applications', 'career-employer', 'career-employer-org',
    'admin-organizations', 'admin-career', 'not-found',
  ]

  // The admin set renders the superset of privileged items — use it for the
  // classification contract; the unowned list must cover everything else.
  const ownedAdmin = collectActiveViews(ADMIN_SET)
  const unowned = new Set(NAV_UNOWNED_VIEWS)

  it('the reachable-view list is complete (guards against future route drift)', () => {
    const classified = new Set([...ownedAdmin, ...unowned])
    for (const view of SIGNED_IN_REACHABLE) {
      expect(classified.has(view)).toBe(true)
    }
    expect(SIGNED_IN_REACHABLE.length).toBe(58)
  })

  it('no view is both owned and documented unowned', () => {
    for (const view of NAV_UNOWNED_VIEWS) {
      expect(ownedAdmin.has(view)).toBe(false)
    }
  })

  it('NAV_UNOWNED_VIEWS lists the intentional surfaces (practice is a CTA, policies are footer-reached, trust surfaces are contextual)', () => {
    expect(NAV_UNOWNED_VIEWS).toContain('home')
    expect(NAV_UNOWNED_VIEWS).toContain('practice')
    expect(NAV_UNOWNED_VIEWS).toContain('trust-policy')
    expect(NAV_UNOWNED_VIEWS).toContain('my-reports')
    expect(NAV_UNOWNED_VIEWS).toContain('reviewer-workspace')
    expect(NAV_UNOWNED_VIEWS).toContain('expert-directory')
  })

  it('guest coverage mirrors the guest-reachable views (signed-in-only surfaces excluded)', () => {
    const guestOwned = collectActiveViews(GUEST_SET)
    const guestSignedInOnly = new Set([
      'dashboard', 'workspace', 'goals', 'pyq-studio', 'institution', 'institution-org',
      'institution-group', 'career', 'career-profile', 'career-portfolio',
      'career-applications', 'career-employer', 'career-employer-org',
      'teach-review', 'admin-trust', 'admin-ci5-reviewers', 'admin-organizations',
      'admin-career', 'admin-research', 'onboarding', 'learning', 'futurepath', 'futurepath-goal',
    ])
    for (const view of ownedAdmin) {
      if (guestSignedInOnly.has(view)) continue
      expect(guestOwned.has(view)).toBe(true)
    }
  })
})

describe('navigation — role gating (F6)', () => {
  it('the Administration menu content holds the six consoles + PYQ Studio for admins (ERI-1 added the research console)', () => {
    expect(ADMIN_MENU.map(i => i.hash)).toEqual([
      '#/teach/review',
      '#/admin/trust',
      '#/admin/organizations',
      '#/admin/career',
      '#/admin/research',
      '#/admin/ci5-reviewers',
    ])
    expect(ADMIN_MENU_CONTENT.map(i => i.hash)).toContain('#/pyq-studio')
    expect(ADMIN_MENU_CONTENT[ADMIN_MENU_CONTENT.length - 1].hash).toBe('#/pyq-studio')
  })

  it('every Administration menu item describes its console (honest dropdown copy)', () => {
    for (const item of ADMIN_MENU_CONTENT) {
      expect(item.description.length).toBeGreaterThan(10)
    }
  })

  it('curator-only accounts keep the top-level PYQ Studio item', () => {
    expect(PYQ_STUDIO_ITEM.hash).toBe('#/pyq-studio')
    expect(navItemIsActive(PYQ_STUDIO_ITEM, 'pyq-studio')).toBe(true)
    expect(CURATOR_ONLY_SET.some(i => i.key === 'pyq')).toBe(true)
    expect(ADMIN_SET.some(i => i.key === 'pyq' && i.hash === '#/pyq-studio' && !('description' in i))).toBe(false)
  })

  it('BEAN Intelligence is one definition shared by desktop and mobile (F5 parity)', () => {
    expect(BEAN_ITEM.hash).toBe('#/bean')
    expect(navItemIsActive(BEAN_ITEM, 'bean')).toBe(true)
  })
})

describe('navigation — every item hash parses and round-trips', () => {
  const ALL: NavItemDef[] = [...GUEST_SET, ...CURATOR_ONLY_SET, ...ADMIN_SET, ...MY_LEARNING_MENU]

  it('no dead destinations: each unique nav hash parses to a non-not-found view', () => {
    const hashes = new Set(ALL.map(i => i.hash))
    expect(hashes.size).toBeGreaterThan(12)
    for (const hash of hashes) {
      expect(parseHash(hash).view).not.toBe('not-found')
    }
  })

  it('nav hashes are already canonical (serialization round-trips exactly)', () => {
    for (const hash of new Set(ALL.map(i => i.hash))) {
      const route = parseHash(hash)
      expect(routeToHash(route as never)).toBe(hash)
    }
  })

  it('labels are unique within each rendered set (one name per destination)', () => {
    for (const set of [GUEST_SET, STUDENT_SET, CURATOR_ONLY_SET, ADMIN_SET]) {
      const labels = set.map(i => i.label)
      expect(new Set(labels).size).toBe(labels.length)
    }
  })
})
