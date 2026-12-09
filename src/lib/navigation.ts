/**
 * Single source of truth for BEAN Education primary navigation (desktop AND
 * mobile — `header.tsx` consumes the same definitions for both surfaces, so
 * they cannot drift).
 *
 * PRODUCT-CONSOLIDATION-1: extracted from header.tsx so the invariants are
 * testable without React:
 *   1. Within a rendered nav set, every route view is owned by EXACTLY ONE
 *      item (`activeFor` sets are disjoint) — two items can never highlight
 *      at the same time.
 *   2. Role-gated consoles (admin) live in one grouped menu; their routes are
 *      still enforced server-side — hiding them here is not the security check.
 *   3. Deep routes highlight their owning parent domain item
 *      (e.g. `institution-group` → Institution, `career-employer-org` → Career).
 *
 * Pure data + pure helpers: no React, no icons, no store. header.tsx maps keys
 * to lucide icons; tests assert the invariants (tests/unit/navigation.test.ts).
 * Canonical destinations and ownership rules are documented in
 * docs/PRODUCT-INFORMATION-ARCHITECTURE.md.
 */

export interface NavItemDef {
  key: string
  label: string
  hash: string
  /** Route views this item highlights. Disjoint across a rendered nav set. */
  activeFor: readonly string[]
}

export interface AdminNavItemDef extends NavItemDef {
  /** One-line purpose shown inside the Administration menu. */
  description: string
}

/** Guest navigation — guest mode is fully functional and keeps its own set. */
export const GUEST_NAV: readonly NavItemDef[] = [
  { key: 'catalog', label: 'Exams', hash: '#/catalog', activeFor: ['catalog', 'exam', 'topic', 'test', 'result'] },
  { key: 'academic', label: 'Academic', hash: '#/academic', activeFor: ['academic', 'academic-course', 'academic-paper'] },
  { key: 'learning', label: 'Learning', hash: '#/learning', activeFor: ['learning'] },
  // SIMULATION-UNIVERSE-1 — scenario-based practice sits beside the learning
  // surfaces (same evidence model, different instrument: decisions, not MCQs).
  { key: 'simulations', label: 'Simulations', hash: '#/simulations', activeFor: ['simulations', 'simulation', 'simulation-run'] },
  { key: 'classes', label: 'Classes', hash: '#/classes', activeFor: ['classes', 'class', 'classroom', 'teach-apply', 'teach-dashboard'] },
  { key: 'opportunities', label: 'Opportunities', hash: '#/career/opportunities', activeFor: ['career-opportunities', 'career-opportunity'] },
  { key: 'materials', label: 'My Materials', hash: '#/materials', activeFor: ['materials'] },
  { key: 'progress', label: 'My Progress', hash: '#/progress', activeFor: ['progress'] },
]

/**
 * My Learning menu (signed-in) — the four personal surfaces grouped behind ONE
 * top-level trigger so the primary navigation stays compact
 * (docs/PRODUCT-INFORMATION-ARCHITECTURE.md §3). Guests keep flat top-level
 * items because their set is smaller; desktop and mobile render the same
 * grouped structure for signed-in users.
 */
export const MY_LEARNING_MENU: readonly AdminNavItemDef[] = [
  {
    key: 'learning',
    label: 'Learning intelligence',
    hash: '#/learning',
    activeFor: ['learning'],
    description: 'Mastery map, revision plan and next-best actions',
  },
  {
    key: 'futurepath',
    label: 'FuturePath',
    hash: '#/futurepath',
    activeFor: ['futurepath', 'futurepath-goal'],
    description: 'Learner-stated goal trajectories with honest gaps',
  },
  {
    key: 'workspace',
    label: 'My Learning',
    hash: '#/workspace',
    activeFor: ['workspace', 'materials'],
    description: 'Your document library, subjects and organise tools',
  },
  {
    key: 'goals',
    label: 'Goals',
    hash: '#/goals',
    activeFor: ['goals'],
    description: 'Create and track your study goals',
  },
  {
    key: 'progress',
    label: 'My Progress',
    hash: '#/progress',
    activeFor: ['progress'],
    description: 'Attempts, accuracy and weak topics',
  },
]

/** The My Learning trigger owns the union of its menu items' views. */
export const MY_LEARNING_TRIGGER: NavItemDef = {
  key: 'my-learning',
  label: 'My Learning',
  hash: '#/workspace',
  activeFor: [...collectActiveViews(MY_LEARNING_MENU)],
}

/** Signed-in top-level navigation — personal surfaces live in the My Learning menu. */
export const SIGNED_IN_NAV: readonly NavItemDef[] = [
  { key: 'dashboard', label: 'Dashboard', hash: '#/dashboard', activeFor: ['dashboard'] },
  MY_LEARNING_TRIGGER,
  { key: 'classes', label: 'Classes', hash: '#/classes', activeFor: ['classes', 'class', 'classroom', 'teach-apply', 'teach-dashboard'] },
  { key: 'institution', label: 'Institution', hash: '#/institution', activeFor: ['institution', 'institution-org', 'institution-group'] },
  { key: 'career', label: 'Career', hash: '#/career', activeFor: ['career', 'career-profile', 'career-portfolio', 'career-opportunities', 'career-opportunity', 'career-applications', 'career-employer', 'career-employer-org'] },
  { key: 'catalog', label: 'Exams', hash: '#/catalog', activeFor: ['catalog', 'exam', 'topic', 'test', 'result'] },
  { key: 'academic', label: 'Academic', hash: '#/academic', activeFor: ['academic', 'academic-course', 'academic-paper'] },
  // SIMULATION-UNIVERSE-1 — same destination as the guest set; owned by one
  // item so highlight ownership stays disjoint.
  { key: 'simulations', label: 'Simulations', hash: '#/simulations', activeFor: ['simulations', 'simulation', 'simulation-run'] },
]

/** Riishe AI — own-document pipeline hub incl. research and the topics browser. */
export const RIISHE_ITEM: NavItemDef = {
  key: 'riishe',
  label: 'Riishe AI',
  hash: '#/riishe',
  activeFor: ['riishe', 'riishe-research', 'riishe-research-session', 'topics'],
}

/** BEAN Intelligence — exam-context chat (desktop and mobile, F5 parity). */
export const BEAN_ITEM: NavItemDef = {
  key: 'bean',
  label: 'BEAN Intelligence',
  hash: '#/bean',
  activeFor: ['bean'],
}

/**
 * PYQ Studio — curator working studio. Curator-only accounts keep it as a
 * top-level item; ADMINS reach it inside the Administration menu (keeping the
 * admin top-level set compact). Same destination either way.
 */
export const PYQ_STUDIO_ITEM: NavItemDef = {
  key: 'pyq',
  label: 'PYQ Studio',
  hash: '#/pyq-studio',
  activeFor: ['pyq-studio'],
}

/** PYQ Studio as an Administration-menu entry (admins; curators keep top-level). */
export const PYQ_STUDIO_ADMIN_ITEM: AdminNavItemDef = {
  ...PYQ_STUDIO_ITEM,
  description: 'Previous-year question import, review and coverage',
}

/**
 * Administration menu (ADMIN only) — one grouped entry point for the five
 * governance consoles (F6). Grouping changes only the entry points; each
 * console remains a separate screen with its own server-enforced authorization.
 */
export const ADMIN_MENU: readonly AdminNavItemDef[] = [
  {
    key: 'teach-review',
    label: 'Teacher review',
    hash: '#/teach/review',
    activeFor: ['teach-review'],
    description: 'Approve or reject teacher applications',
  },
  {
    key: 'admin-trust',
    label: 'Trust Center',
    hash: '#/admin/trust',
    activeFor: ['admin-trust'],
    description: 'Reviews, complaints, appeals and teacher trust actions',
  },
  {
    key: 'admin-organizations',
    label: 'Organizations',
    hash: '#/admin/organizations',
    activeFor: ['admin-organizations'],
    description: 'Verify organization registrations and audit history',
  },
  {
    key: 'admin-career',
    label: 'Career moderation',
    hash: '#/admin/career',
    activeFor: ['admin-career'],
    description: 'Opportunities, safety reports and adult eligibility',
  },
  {
    key: 'admin-research',
    label: 'Research insights',
    hash: '#/admin/research',
    activeFor: ['admin-research'],
    description: 'Aggregate-only governed research over consented learners',
  },
  {
    key: 'admin-ci5-reviewers',
    label: 'Reviewer governance',
    hash: '#/admin/ci5-reviewers',
    activeFor: ['admin-ci5-reviewers'],
    description: 'Expert reviewer governance and verification workbench',
  },
]

/** True when this item should highlight for the given route view. */
export function navItemIsActive(item: NavItemDef, view: string): boolean {
  return item.activeFor.includes(view)
}

/** Union of all views owned by a set of items (used for menu-trigger states). */
export function collectActiveViews(items: readonly NavItemDef[]): Set<string> {
  const set = new Set<string>()
  for (const item of items) for (const view of item.activeFor) set.add(view)
  return set
}

/**
 * View tokens that intentionally highlight NO nav item: the home surface, the
 * practice action-CTA, account/legal surfaces and secondary destinations
 * reached through their owning domain (docs/PRODUCT-INFORMATION-ARCHITECTURE.md
 * §3 rule 8). Exported so tests assert coverage against this exact list.
 */
export const NAV_UNOWNED_VIEWS: readonly string[] = [
  'home',
  'practice',
  'settings',
  'auth',
  'onboarding',
  'pdf',
  'not-found',
  'terms',
  'privacy',
  'trust-policy',
  'my-reports',
  'expert-directory',
  'expert-apply',
  'reviewer-workspace',
]
