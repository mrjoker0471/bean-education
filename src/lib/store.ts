'use client'

import { create } from 'zustand'
import { v4 as uuidv4 } from 'uuid'
import { api } from './api'
import type { AuthedStudent, BeanContext, BeanSettings, LegalStatusDTO } from './types'

export type Route =
  | { view: 'home' }
  | { view: 'catalog'; category?: string; q?: string }
  | { view: 'exam'; slug: string; tab?: string }
  | { view: 'topic'; topicId: string }
  | { view: 'test'; attemptId: string }
  | { view: 'result'; attemptId: string; questionId?: string }
  | { view: 'bean'; seeded?: boolean }
  | { view: 'progress' }
  | { view: 'pdf'; resourceId: string }
  | { view: 'materials' }
  | { view: 'riishe'; docId?: string; page?: number; topic?: string }
  | { view: 'riishe-research' }
  | { view: 'riishe-research-session'; sessionId: string }
  | { view: 'practice'; doc?: string; topics?: string }
  | { view: 'topics' }
  | { view: 'settings' }
  | { view: 'auth' }
  // Phase 2B — student experience & curation
  | { view: 'onboarding'; edit?: boolean }
  | { view: 'dashboard' }
  | { view: 'workspace' }
  | { view: 'goals' }
  | { view: 'learning' }
  // BEAN-FUTUREPATH-1 — learner-stated goal trajectories (additive; every
  // existing route unchanged).
  | { view: 'futurepath' }
  | { view: 'futurepath-goal'; goalId: string }
  | { view: 'pyq-studio' }
  // SIMULATION-UNIVERSE-1 — scenario-based practice (additive; every existing
  // route unchanged). Hub → scenario detail → run (runner + completion review).
  | { view: 'simulations' }
  | { view: 'simulation'; scenarioId: string }
  | { view: 'simulation-run'; runId: string }
  // ACADEMIC-CATALOG-1 — academic course catalogue (additive; every existing
  // route unchanged). Course → semester → paper → unit → topic → practice.
  | { view: 'academic' }
  | { view: 'academic-course'; slug: string }
  | { view: 'academic-paper'; paperId: string; courseSlug?: string }
  // Phase 4A — BEAN Teach marketplace (additive; every existing route unchanged)
  | { view: 'classes'; tab?: 'browse' | 'bookings' }
  | { view: 'class'; classId: string }
  | { view: 'teach-apply' }
  | { view: 'teach-dashboard' }
  | { view: 'teach-review' }
  // Phase 5 — BEAN Live Classroom (additive)
  | { view: 'classroom'; classId: string }
  // Phase 6 — BEAN Trust & Quality (additive)
  | { view: 'admin-trust' }
  // CI-5 — expert reviewer governance (additive)
  | { view: 'admin-ci5-reviewers' }
  | { view: 'reviewer-workspace' }
  // CI-6 — real expert network (additive)
  | { view: 'expert-apply' }
  | { view: 'expert-directory' }
  | { view: 'my-reports' }
  | { view: 'trust-policy' }
  // Public experience, authentication & legal foundation (additive)
  | { view: 'terms' }
  | { view: 'privacy' }
  // Phase 7 — Institution & Career (additive; every existing route unchanged)
  | { view: 'institution' }
  | { view: 'institution-org'; orgId: string; section?: 'overview' | 'members' | 'groups' | 'classes' | 'assignments' | 'resources' | 'reports' | 'intelligence' }
  | { view: 'institution-group'; orgId: string; groupId: string; tab?: InstitutionGroupTab }
  | { view: 'career' }
  | { view: 'career-profile' }
  | { view: 'career-portfolio' }
  | { view: 'career-opportunities' }
  | { view: 'career-opportunity'; opportunityId: string }
  | { view: 'career-applications' }
  | { view: 'career-employer' }
  | { view: 'career-employer-org'; orgId: string; tab?: EmployerWorkspaceTab }
  | { view: 'admin-organizations' }
  | { view: 'admin-career' }
  // ERI-1 — governed research insights workspace (additive)
  | { view: 'admin-research' }
  | { view: 'not-found' }

/** Tabs of the group workspace (#/institution/:orgId/groups/:groupId[/:tab]).
 *  Unknown tab segments parse to `undefined` so the view falls back to overview. */
export type InstitutionGroupTab = 'overview' | 'roster' | 'classes' | 'assignments' | 'resources' | 'announcements'

/** Tabs of the employer workspace (#/career/employer/:orgId[/:tab]).
 *  Unknown tab segments parse to `undefined` so the view falls back to listings. */
export type EmployerWorkspaceTab = 'listings' | 'candidates'

export const EMPLOYER_WORKSPACE_TABS: readonly EmployerWorkspaceTab[] = ['listings', 'candidates']

export const INSTITUTION_GROUP_TABS: readonly InstitutionGroupTab[] = [
  'overview',
  'roster',
  'classes',
  'assignments',
  'resources',
  'announcements',
]

/**
 * PRODUCT-CONSOLIDATION-1 (F9): legacy hash spellings that parseHash accepts
 * for backward compatibility but routeToHash never emits. Bookmarks/typed URLs
 * are rewritten to the canonical form (without a history entry) on boot and on
 * every hashchange, so one view never lives at two addresses. Strict, exact
 * matches only — never rewrites anything parseHash would treat differently.
 */
export function canonicalizeHash(hash: string): string {
  if (hash === '#/riishe-research') return '#/riishe/research'
  const session = /^#\/riishe-research-session\/([^/?]+)/.exec(hash)
  if (session) return `#/riishe/research/${session[1]}${hash.slice(session[0].length)}`
  return hash
}

export function parseHash(hash: string): Route {
  const raw = hash.replace(/^#/, '')
  const [path, query] = raw.split('?')
  const params = new URLSearchParams(query ?? '')
  const parts = (path ?? '').split('/').filter(Boolean)

  if (parts.length === 0) return { view: 'home' }
  switch (parts[0]) {
    case 'catalog':
      return { view: 'catalog', category: params.get('category') ?? undefined, q: params.get('q') ?? undefined }
    case 'exam':
      return parts[1] ? { view: 'exam', slug: parts[1], tab: params.get('tab') ?? undefined } : { view: 'not-found' }
    case 'topic':
      return parts[1] ? { view: 'topic', topicId: parts[1] } : { view: 'not-found' }
    case 'test':
      return parts[1] ? { view: 'test', attemptId: parts[1] } : { view: 'not-found' }
    case 'result':
      return parts[1] ? { view: 'result', attemptId: parts[1], questionId: params.get('q') ?? undefined } : { view: 'not-found' }
    case 'bean':
      return { view: 'bean', seeded: params.get('seeded') === '1' }
    case 'progress':
      return { view: 'progress' }
    case 'pdf':
      return parts[1] ? { view: 'pdf', resourceId: decodeURIComponent(parts[1]) } : { view: 'not-found' }
    case 'materials':
      return { view: 'materials' }
    case 'riishe':
      // Phase 3A: research paths share the /riishe prefix — intercept first.
      if (parts[1] === 'research') {
        return parts[2]
          ? { view: 'riishe-research-session', sessionId: decodeURIComponent(parts[2]) }
          : { view: 'riishe-research' }
      }
      return {
        view: 'riishe',
        docId: parts[1] ? decodeURIComponent(parts[1]) : undefined,
        page: params.get('page') ? Number(params.get('page')) || undefined : undefined,
        topic: params.get('topic') ?? undefined,
      }
    case 'riishe-research':
      return { view: 'riishe-research' }
    case 'riishe-research-session':
      return { view: 'riishe-research-session', sessionId: parts[1] ? decodeURIComponent(parts[1]) : '' }
    case 'practice':
      return { view: 'practice', doc: params.get('doc') ?? undefined, topics: params.get('topics') ?? undefined }
    case 'topics':
      return { view: 'topics' }
    case 'settings':
      return { view: 'settings' }
    case 'auth':
      return { view: 'auth' }
    // Phase 2B — student experience & curation
    case 'onboarding':
      return { view: 'onboarding', edit: params.get('edit') === '1' }
    case 'dashboard':
      return { view: 'dashboard' }
    case 'workspace':
      return { view: 'workspace' }
    case 'goals':
      return { view: 'goals' }
    // BEAN-FUTUREPATH-1 — learner-stated goal trajectories
    case 'futurepath':
      if (parts[1]) return { view: 'futurepath-goal', goalId: decodeURIComponent(parts[1]) }
      return { view: 'futurepath' }
    // Phase 3B — personal learning intelligence (works for guests AND students)
    case 'learning':
      return { view: 'learning' }
    case 'pyq-studio':
      return { view: 'pyq-studio' }
    // SIMULATION-UNIVERSE-1 — scenario practice
    case 'simulations':
      if (!parts[1]) return { view: 'simulations' }
      if (parts[1] === 'run' && parts[2]) return { view: 'simulation-run', runId: decodeURIComponent(parts[2]) }
      return { view: 'simulation', scenarioId: decodeURIComponent(parts[1]) }
    // ACADEMIC-CATALOG-1 — academic course catalogue
    case 'academic':
      if (!parts[1]) return { view: 'academic' }
      if (parts[1] === 'course' && parts[2]) return { view: 'academic-course', slug: decodeURIComponent(parts[2]) }
      if (parts[1] === 'paper' && parts[2]) return { view: 'academic-paper', paperId: decodeURIComponent(parts[2]), courseSlug: params.get('course') ?? undefined }
      return { view: 'academic' }
    // Phase 4A — BEAN Teach marketplace
    case 'classes':
      return parts[1]
        ? { view: 'class', classId: decodeURIComponent(parts[1]) }
        : { view: 'classes', tab: params.get('tab') === 'bookings' ? 'bookings' : 'browse' }
    case 'teach':
      if (parts[1] === 'apply') return { view: 'teach-apply' }
      if (parts[1] === 'dashboard') return { view: 'teach-dashboard' }
      if (parts[1] === 'review') return { view: 'teach-review' }
      return { view: 'not-found' }
    // Phase 5 — BEAN Live Classroom
    case 'classroom':
      return parts[1] ? { view: 'classroom', classId: decodeURIComponent(parts[1]) } : { view: 'not-found' }
    // Phase 6 — BEAN Trust & Quality
    case 'admin':
      if (parts[1] === 'trust') return { view: 'admin-trust' }
      if (parts[1] === 'organizations') return { view: 'admin-organizations' }
      if (parts[1] === 'career') return { view: 'admin-career' }
      if (parts[1] === 'research') return { view: 'admin-research' }
      if (parts[1] === 'ci5-reviewers') return { view: 'admin-ci5-reviewers' }
      return { view: 'not-found' }
    // CI-5 — expert reviewer governance
    case 'reviewer':
      return { view: 'reviewer-workspace' }
    // CI-6 — real expert network
    case 'expert-apply':
      return { view: 'expert-apply' }
    case 'experts':
      return { view: 'expert-directory' }
    case 'my-reports':
      return { view: 'my-reports' }
    case 'trust-policy':
      return { view: 'trust-policy' }
    // Public experience, authentication & legal foundation
    case 'terms':
      return { view: 'terms' }
    case 'privacy':
      return { view: 'privacy' }
    // Phase 7 — Institution & Career
    case 'institution':
      if (!parts[1]) return { view: 'institution' }
      // #/institution/:orgId/groups/:groupId[/:tab] — one group's workspace.
      // `#/institution/:orgId/groups` (no groupId) stays the org groups section.
      if (parts[2] === 'groups' && parts[3]) {
        const groupTab = INSTITUTION_GROUP_TABS.includes(parts[4] as InstitutionGroupTab)
          ? (parts[4] as InstitutionGroupTab)
          : undefined
        return {
          view: 'institution-group',
          orgId: decodeURIComponent(parts[1]),
          groupId: decodeURIComponent(parts[3]),
          tab: groupTab,
        }
      }
      return {
        view: 'institution-org',
        orgId: decodeURIComponent(parts[1]),
        section: ['overview', 'members', 'groups', 'classes', 'assignments', 'resources', 'reports', 'intelligence'].includes(parts[2] ?? '')
          ? (parts[2] as 'overview' | 'members' | 'groups' | 'classes' | 'assignments' | 'resources' | 'reports' | 'intelligence')
          : undefined,
      }
    case 'career': {
      const section = parts[1]
      if (!section) return { view: 'career' }
      if (section === 'profile') return { view: 'career-profile' }
      if (section === 'portfolio') return { view: 'career-portfolio' }
      if (section === 'opportunities') {
        return parts[2]
          ? { view: 'career-opportunity', opportunityId: decodeURIComponent(parts[2]) }
          : { view: 'career-opportunities' }
      }
      if (section === 'applications') return { view: 'career-applications' }
      // #/career/employer            — employer hub (auto-redirects to the first org)
      // #/career/employer/:orgId[/:tab] — one employer organization's workspace.
      // Unknown tab segments parse to `undefined` (view falls back to listings).
      if (section === 'employer') {
        if (!parts[2]) return { view: 'career-employer' }
        return {
          view: 'career-employer-org',
          orgId: decodeURIComponent(parts[2]),
          tab: EMPLOYER_WORKSPACE_TABS.includes(parts[3] as EmployerWorkspaceTab)
            ? (parts[3] as EmployerWorkspaceTab)
            : undefined,
        }
      }
      return { view: 'not-found' }
    }
    default:
      return { view: 'not-found' }
  }
}

export function routeToHash(route: Route): string {
  switch (route.view) {
    case 'home': return '#/'
    case 'catalog': {
      const p = new URLSearchParams()
      if (route.category) p.set('category', route.category)
      if (route.q) p.set('q', route.q)
      const qs = p.toString()
      return `#/catalog${qs ? '?' + qs : ''}`
    }
    case 'exam': return `#/exam/${route.slug}${route.tab ? `?tab=${route.tab}` : ''}`
    case 'topic': return `#/topic/${route.topicId}`
    case 'test': return `#/test/${route.attemptId}`
    case 'result': return `#/result/${route.attemptId}${route.questionId ? `?q=${encodeURIComponent(route.questionId)}` : ''}`
    case 'bean': return `#/bean${route.seeded ? '?seeded=1' : ''}`
    case 'progress': return '#/progress'
    case 'pdf': return `#/pdf/${encodeURIComponent(route.resourceId)}`
    case 'materials': return '#/materials'
    case 'riishe': {
      const p = new URLSearchParams()
      if (route.page) p.set('page', String(route.page))
      if (route.topic) p.set('topic', route.topic)
      const qs = p.toString()
      const base = route.docId ? `#/riishe/${encodeURIComponent(route.docId)}` : '#/riishe'
      return `${base}${qs ? '?' + qs : ''}`
    }
    case 'riishe-research':
      return '#/riishe/research'
    case 'riishe-research-session':
      return `#/riishe/research/${encodeURIComponent(route.sessionId)}`
    case 'practice': {
      const p = new URLSearchParams()
      if (route.doc) p.set('doc', route.doc)
      if (route.topics) p.set('topics', route.topics)
      const qs = p.toString()
      return `#/practice${qs ? '?' + qs : ''}`
    }
    case 'topics': return '#/topics'
    case 'settings': return '#/settings'
    case 'auth': return '#/auth'
    // Phase 2B — student experience & curation
    case 'onboarding': return `#/onboarding${route.edit ? '?edit=1' : ''}`
    case 'dashboard': return '#/dashboard'
    case 'workspace': return '#/workspace'
    // PRODUCT-CONSOLIDATION-1: the learning hub had no serialization case —
    // `navigate({ view: 'learning' })` fell through to '#/' (the dashboard's
    // "Open hub" button navigated HOME). Now it serializes to its route.
    case 'learning': return '#/learning'
    case 'goals': return '#/goals'
    case 'futurepath': return '#/futurepath'
    case 'futurepath-goal': return `#/futurepath/${encodeURIComponent(route.goalId)}`
    case 'pyq-studio': return '#/pyq-studio'
    // SIMULATION-UNIVERSE-1 — scenario practice
    case 'simulations': return '#/simulations'
    case 'simulation': return `#/simulations/${encodeURIComponent(route.scenarioId)}`
    case 'simulation-run': return `#/simulations/run/${encodeURIComponent(route.runId)}`
    // ACADEMIC-CATALOG-1 — academic course catalogue
    case 'academic': return '#/academic'
    case 'academic-course': return `#/academic/course/${encodeURIComponent(route.slug)}`
    case 'academic-paper': {
      const p = new URLSearchParams()
      if (route.courseSlug) p.set('course', route.courseSlug)
      const qs = p.toString()
      return `#/academic/paper/${encodeURIComponent(route.paperId)}${qs ? '?' + qs : ''}`
    }
    // Phase 4A — BEAN Teach marketplace
    case 'classes': return `#/classes${route.tab === 'bookings' ? '?tab=bookings' : ''}`
    case 'class': return `#/classes/${encodeURIComponent(route.classId)}`
    case 'teach-apply': return '#/teach/apply'
    case 'teach-dashboard': return '#/teach/dashboard'
    case 'teach-review': return '#/teach/review'
    // Phase 5 — BEAN Live Classroom
    case 'classroom': return `#/classroom/${encodeURIComponent(route.classId)}`
    // Phase 6 — BEAN Trust & Quality
    case 'admin-trust': return '#/admin/trust'
    case 'admin-ci5-reviewers': return '#/admin/ci5-reviewers'
    case 'reviewer-workspace': return '#/reviewer'
    case 'expert-apply': return '#/expert-apply'
    case 'expert-directory': return '#/experts'
    case 'my-reports': return '#/my-reports'
    case 'trust-policy': return '#/trust-policy'
    // Public experience, authentication & legal foundation
    case 'terms': return '#/terms'
    case 'privacy': return '#/privacy'
    // Phase 7 — Institution & Career
    case 'institution': return '#/institution'
    case 'institution-org': {
      const base = `#/institution/${encodeURIComponent(route.orgId)}`
      return route.section ? `${base}/${route.section}` : base
    }
    case 'institution-group': {
      const groupBase = `#/institution/${encodeURIComponent(route.orgId)}/groups/${encodeURIComponent(route.groupId)}`
      return route.tab ? `${groupBase}/${route.tab}` : groupBase
    }
    case 'career': return '#/career'
    case 'career-profile': return '#/career/profile'
    case 'career-portfolio': return '#/career/portfolio'
    case 'career-opportunities': return '#/career/opportunities'
    case 'career-opportunity': return `#/career/opportunities/${encodeURIComponent(route.opportunityId)}`
    case 'career-applications': return '#/career/applications'
    case 'career-employer': return '#/career/employer'
    case 'career-employer-org': {
      const base = `#/career/employer/${encodeURIComponent(route.orgId)}`
      return route.tab ? `${base}/${route.tab}` : base
    }
    case 'admin-organizations': return '#/admin/organizations'
    case 'admin-career': return '#/admin/career'
    case 'admin-research': return '#/admin/research'
    default: return '#/'
  }
}

interface AppState {
  route: Route
  guestId: string
  beanContext: BeanContext | null
  beanSettings: BeanSettings
  /** Signed-in student (null = guest mode — fully functional). */
  authedStudent: AuthedStudent | null
  /** True once the initial session probe (/api/auth/me) has settled. */
  authChecked: boolean
  /** Server-computed legal acceptance state (null for guests / before probe). */
  legalStatus: LegalStatusDTO | null
  _hydrated: boolean
  init: () => void
  navigate: (route: Route) => void
  setRoute: (route: Route) => void
  setBeanContext: (ctx: BeanContext | null) => void
  setBeanSettings: (s: Partial<BeanSettings>) => void
  refreshAuth: () => Promise<void>
  authSignIn: (email: string, password: string) => Promise<void>
  /** Legacy programmatic signup — callers MUST pass the server-validated
   *  legal versions and an honest age declaration; optional-purpose consents
   *  are never preselected here. */
  authSignUp: (input: {
    email: string
    password: string
    displayName?: string
    acceptedTermsVersion: string
    privacyNoticeVersion: string
    ageDeclaration: 'ADULT_18_PLUS' | 'UNDER_18'
    intent: 'STUDENT' | 'TEACHER' | 'INSTITUTION'
  }) => Promise<void>
  authSignOut: () => Promise<void>
  authDeleteAccount: () => Promise<void>
  claimGuestData: () => Promise<{ attempts: number; documents: number; tests: number; chatTurns: number }>
}

const GUEST_KEY = 'bean_guest_id'
const BEAN_SETTINGS_KEY = 'bean_bean_settings'

export const useAppStore = create<AppState>((set, get) => ({
  route: { view: 'home' },
  guestId: '',
  beanContext: null,
  beanSettings: { style: 'exam-focused', showSourceContext: true },
  authedStudent: null,
  authChecked: false,
  legalStatus: null,
  _hydrated: false,
  init: () => {
    if (get()._hydrated) return
    let guestId = ''
    try {
      guestId = localStorage.getItem(GUEST_KEY) ?? ''
      if (!guestId) {
        guestId = uuidv4()
        localStorage.setItem(GUEST_KEY, guestId)
      }
      const rawSettings = localStorage.getItem(BEAN_SETTINGS_KEY)
      if (rawSettings) {
        const parsed = JSON.parse(rawSettings) as Partial<BeanSettings>
        set({ beanSettings: { ...get().beanSettings, ...parsed } })
      }
    } catch {
      guestId = uuidv4()
    }
    // Canonicalize legacy alias spellings in place before first parse (F9).
    const initialHash = canonicalizeHash(window.location.hash)
    if (initialHash !== window.location.hash) {
      try {
        window.history.replaceState(null, '', initialHash)
      } catch {
        // Non-fatal — parsing the original hash still lands on the right view.
      }
    }
    set({ guestId, route: parseHash(initialHash), _hydrated: true })
    window.addEventListener('hashchange', () => {
      const canonical = canonicalizeHash(window.location.hash)
      if (canonical !== window.location.hash) {
        try {
          window.history.replaceState(null, '', canonical)
        } catch {
          // Non-fatal.
        }
      }
      set({ route: parseHash(canonical) })
    })
    // Session probe (Phase 2A): settle the signed-in/guest state once on boot.
    void get().refreshAuth()
  },
  navigate: (route) => {
    const hash = routeToHash(route)
    if (window.location.hash === hash) {
      set({ route })
    } else {
      window.location.hash = hash // triggers hashchange listener
    }
    window.scrollTo({ top: 0 })
  },
  setRoute: (route) => set({ route }),
  setBeanContext: (ctx) => set({ beanContext: ctx }),
  setBeanSettings: (s) => {
    const next = { ...get().beanSettings, ...s }
    set({ beanSettings: next })
    try {
      localStorage.setItem(BEAN_SETTINGS_KEY, JSON.stringify(next))
    } catch { /* non-fatal */ }
  },

  // ─── Student identity (Phase 2A): additive — guest mode stays unchanged ───
  refreshAuth: async () => {
    try {
      const { student, legal } = await api.authMe()
      set({ authedStudent: student, legalStatus: legal ?? null, authChecked: true })
    } catch {
      set({ authedStudent: null, legalStatus: null, authChecked: true })
    }
  },
  authSignIn: async (email, password) => {
    const { student } = await api.authLogin({ email, password })
    set({ authedStudent: student, authChecked: true })
    // Auto-claim this device's guest data into the account (idempotent, safe:
    // only rows with no owner are claimed; guest identity is preserved).
    const gid = get().guestId
    if (gid) await api.claimGuest(gid).catch(() => undefined)
  },
  authSignUp: async input => {
    const { student } = await api.authRegister(input)
    set({ authedStudent: student, authChecked: true })
    const gid = get().guestId
    if (gid) await api.claimGuest(gid).catch(() => undefined)
  },
  authSignOut: async () => {
    await api.authLogout()
    set({ authedStudent: null, legalStatus: null })
  },
  authDeleteAccount: async () => {
    await api.deleteStudentAccount({ confirm: 'DELETE' })
    set({ authedStudent: null, legalStatus: null })
  },
  claimGuestData: async () => {
    const gid = get().guestId
    if (!gid) return { attempts: 0, documents: 0, tests: 0, chatTurns: 0 }
    const res = await api.claimGuest(gid)
    return res.claims
  },
}))

export function navigateExam(slug: string, tab?: string) {
  useAppStore.getState().navigate({ view: 'exam', slug, tab })
}

/**
 * Privacy control (Settings): discard the device's guest identity and start a
 * fresh, empty session. Updates BOTH the stored identity and the live store so
 * the running app immediately uses the new session. Only affects the LOCAL
 * identity — server-side records are deleted separately via DELETE /api/account
 * (the Settings UI makes both steps explicit).
 */
export function resetGuestIdentity(): void {
  const fresh = uuidv4()
  try {
    localStorage.setItem(GUEST_KEY, fresh)
  } catch {
    // Non-fatal: without localStorage the app already runs an ephemeral session.
  }
  useAppStore.setState({ guestId: fresh, beanContext: null })
}
