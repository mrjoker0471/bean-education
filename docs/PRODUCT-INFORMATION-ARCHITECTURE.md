# PRODUCT-CONSOLIDATION-1 — Product Information Architecture

Status: CANONICAL IA for BEAN Education after consolidation.
Baseline: `main` @ `4ab95cd1c3b2d6a54aea457bda3cd8c5f6e59d41`.
Audit record: `docs/PRODUCT-CONSOLIDATION-AUDIT.md` (finding IDs F1–F17 referenced below).

## 1. Product domains

Features are organised around user goals. Candidate domains from the milestone brief,
resolved to the domains that actually exist in the product (no artificial splits):

| Domain | Purpose | Canonical surfaces |
|---|---|---|
| Home | Discovery + personal entry | `#/` |
| Government Exams | Exam catalogue & study | `#/catalog` → `#/exam/:slug` → `#/topic/:id` → `#/test/:id` → `#/result/:id` (+ `#/pdf/:id` contextual) |
| Academic Courses | University-style catalogue | `#/academic` → `#/academic/course/:slug` → `#/academic/paper/:id` |
| Riishe AI & Materials | Own-document pipeline: upload → analyse → practice → research | `#/riishe[/:docId]`, `#/riishe/research[/:sessionId]`, `#/materials`, `#/topics`, `#/practice`, `#/test/:id` (shared runner) |
| BEAN Intelligence | Exam-context AI chat | `#/bean` |
| My Learning (signed-in) | Personal surfaces | `#/dashboard`, `#/learning` (intelligence hub), `#/workspace` (library), `#/goals`, `#/progress` |
| Classes & Teaching | Marketplace + teaching | `#/classes[?tab=bookings]`, `#/classes/:id`, `#/classroom/:id`, `#/teach/apply`, `#/teach/dashboard`, `#/teach/review` (admin) |
| Institutions | Org workspaces | `#/institution` → `#/institution/:orgId[/:section]` → `#/institution/:orgId/groups/:groupId[/:tab]` |
| Career & Opportunities | Career hub + marketplace + employer | `#/career` → profile/portfolio/opportunities(+detail)/applications; `#/career/employer[/:orgId[/:tab]]` |
| Trust, Safety & Support | Policies, reports, expert network | `#/trust-policy`, `#/my-reports`, `#/experts`, `#/expert-apply`, `#/reviewer` |
| Administration (admin/curator) | Governance consoles | `#/pyq-studio` (curator), `#/admin/trust`, `#/admin/teach/review` → `#/teach/review`, `#/admin/organizations`, `#/admin/career`, `#/admin/ci5-reviewers` |
| Account & Legal | Identity, privacy, policies | `#/settings`, `#/auth`, `#/onboarding[?edit=1]`, `#/terms`, `#/privacy` |

Government exams and academic courses share the assessment runner and adapter
(`src/lib/assessment-source.ts`) but remain two catalogues, two data models, two
permission domains and two user journeys (audit K4) — deliberately never merged.

## 2. Canonical destination registry

Every route has exactly one canonical hash (`routeToHash` is the single serialiser).
`parseHash` remains the single parser. Secondary destinations are reachable through
their domain hub, the footer, or contextual links — never through duplicate top-level
navigation.

| Canonical hash | View | Status | Primary entry |
|---|---|---|---|
| `#/` | home | primary | brand lockup, not-found recovery |
| `#/catalog[?category&q]` | catalog | primary | header "Exams", footer, home cards |
| `#/exam/:slug[?tab=]` | exam | primary | catalog cards, results "Practice exam" |
| `#/topic/:id` | topic | primary | exam syllabus, learning/progress links |
| `#/test/:id` | test | contextual | every practice starter; owned by Exams/Riishe items for active state |
| `#/result/:id[?q=]` | result | contextual | runner completion, dashboard, progress |
| `#/bean` | bean | primary | header (desktop + mobile, F5), footer, home card |
| `#/progress` | progress | primary | header "My Progress", dashboard link |
| `#/pdf/:resourceId` | pdf | contextual | document rows, exam/topic resources |
| `#/materials` | materials | primary (guest nav "My Materials"; signed-in: workspace "Upload new material") | header, home card |
| `#/riishe[/:docId?page&topic]` | riishe | primary | header "Riishe AI" |
| `#/riishe/research[/:sessionId]` | riishe-research(-session) | secondary | Riishe hub "Deep Research" |
| `#/practice[?doc&topics]` | practice | action-CTA | header "Start practising", topics/learning empty states |
| `#/topics` | topics | secondary (F8) | workspace + Riishe hub links; active state owned by Riishe item |
| `#/settings` | settings | primary | header account button, footer |
| `#/auth` | auth | gate | header "Sign in", all sign-in gates |
| `#/onboarding[?edit=1]` | onboarding | contextual | post-auth routing, settings "Edit profile" |
| `#/dashboard` | dashboard | primary (signed-in) | header "Dashboard", post-auth |
| `#/workspace` | workspace | primary (signed-in) | header "My Learning", dashboard |
| `#/goals` | goals | primary (signed-in) | header "Goals", dashboard |
| `#/learning` | learning | primary | header "Learning", dashboard "Open hub" |
| `#/pyq-studio` | pyq-studio | role-gated (curator/admin) | curator-only: header item; admin: Administration menu |
| `#/academic`(+course/paper) | academic* | primary | header "Academic" |
| `#/classes[?tab]` / `#/classes/:id` / `#/classroom/:id` | classes/class/classroom | primary/contextual | header "Classes" |
| `#/teach/apply` | teach-apply | contextual | home begin-path (F1 fix), classes CTA, gates |
| `#/teach/dashboard` | teach-dashboard | role-contextual | classes CTA (approved teachers), class detail (owner) |
| `#/teach/review` | teach-review | admin | Administration menu (F6) |
| `#/admin/trust` | admin-trust | admin (F6) | Administration menu |
| `#/admin/ci5-reviewers` | admin-ci5-reviewers | admin (F6, F10) | Administration menu |
| `#/reviewer` | reviewer-workspace | role-contextual | expert-apply approved state (F7) |
| `#/expert-apply` | expert-apply | role-contextual | expert directory empty state |
| `#/experts` | expert-directory | secondary (F7) | footer "Expert directory" |
| `#/my-reports` | my-reports | role-contextual | classes bookings strip, teacher dashboard, trust policy |
| `#/trust-policy` | trust-policy | public | footer, settings, home trust strip |
| `#/institution[/:orgId[/:section]]` | institution* | primary (signed-in) | header "Institution" |
| `#/institution/:orgId/groups/:groupId[/:tab]` | institution-group | contextual (F4 active state) | org groups section |
| `#/career` (+profile/portfolio/opportunities/applications) | career* | primary (signed-in) / public opportunities | header "Career", guest "Opportunities" |
| `#/career/employer[/:orgId[/:tab]]` | career-employer(-org) | role-contextual (F4 active state) | career hub (employer members) |
| `#/admin/organizations` | admin-organizations | admin | Administration menu (F6) |
| `#/admin/career` | admin-career | admin | Administration menu (F6) |
| `#/terms` / `#/privacy` | terms/privacy | public | footer, settings, auth |
| anything else | not-found | safe fallback | — |

## 3. Navigation structure

Single source of truth: `src/lib/navigation.ts` (pure, dependency-free, unit-tested).
`header.tsx` consumes it for BOTH desktop and mobile — the two surfaces are defined once
and therefore cannot drift (F3, F4, F5 fixed structurally, not by hand-editing two lists).

### Guest navigation (7 top-level items)
Exams · Academic · Learning · Classes · Opportunities · My Materials · My Progress · **Riishe AI** · **BEAN Intelligence** — plus the "Practise" CTA and "Sign in".

### Signed-in navigation (7 top-level items + one grouped menu)
Dashboard · **My Learning ▾** · Classes · Institution · Career · Exams · Academic · **Riishe AI** · **BEAN Intelligence** — plus the "Practise" CTA and the account button.
- **My Learning ▾** groups the four personal surfaces behind one trigger so the primary row stays
  compact and nothing duplicates (measured: all role sets fit exactly at the 1280px desktop
  breakpoint): Learning intelligence (`#/learning`), My Learning (`#/workspace`), Goals (`#/goals`),
  My Progress (`#/progress`). The trigger highlights when ANY of its views is active.
- Guests keep flat top-level items (their set is smaller); desktop and mobile render the SAME
  definitions for each role, so the two surfaces cannot drift.

### Role-gated
- **Admin only**: one **Administration ▾** dropdown (F6) containing: Teacher Review, Trust Center,
  Organizations, Career Moderation, Reviewer Governance, and PYQ Studio (admins get the compact
  governance grouping). The trigger highlights when any of its routes is active. Consoles remain
  separate screens — only the entry points are grouped; the server still enforces every role rule.
- **Curator-only accounts** (PYQ_CURATOR without ADMIN): "PYQ Studio" stays a top-level item —
  same destination, no governance consoles they cannot use.

### Active-ownership rules (enforced by test)
1. Exactly one nav item owns each view token per rendered role set (`activeFor` sets are disjoint —
   enforced by `tests/unit/navigation.test.ts`).
2. Riishe AI owns: `riishe`, `riishe-research`, `riishe-research-session`, `topics`.
3. My Learning trigger owns: `learning`, `workspace`, `materials`, `goals`, `progress` (signed-in).
   Guest "My Materials" owns `materials` alone.
4. Exams owns: `catalog`, `exam`, `topic`, `test`, `result`. Academic owns `academic*`.
5. Classes owns: `classes`, `class`, `classroom`, `teach-apply`, `teach-dashboard` (guest set
   included for gate honesty).
6. Institution owns `institution`, `institution-org`, `institution-group`; Career owns `career*`
   incl. `career-employer-org`.
7. Administration trigger owns its five console routes plus `pyq-studio` (admins); the top-level
   PYQ Studio item owns it for curator-only accounts.
8. Intentionally un-highlighted: `home`, `practice` (CTA), `settings`, `auth`, `onboarding`, `pdf`,
   `not-found`, and the secondary/contextual trust surfaces (`trust-policy`, `my-reports`, `experts`,
   `expert-apply`, `reviewer-workspace`, `terms`, `privacy`) — they are reached through their owning
   domain or footer, documented here as canonical.

## 4. Legacy aliases and canonicalisation

`canonicalizeHash` (in `store.ts`, applied on boot and on every hashchange):

| Accepted (legacy) | Canonical | Mechanism |
|---|---|---|
| `#/riishe-research` | `#/riishe/research` | `history.replaceState`, no history entry; parser still accepts both |
| `#/riishe-research-session/:id` | `#/riishe/research/:id` | same |

The never-valid `#/teach-apply` spelling is NOT an alias: it was a bug (F1) and is fixed at the
source (home begin-path emits `#/teach/apply`); the parser intentionally keeps returning
`not-found` for it.

## 5. Shared services and components (ownership map)

| Concern | Canonical owner | Consumers |
|---|---|---|
| Navigation definitions | `src/lib/navigation.ts` | `header.tsx`, `navigation.test.ts` |
| Route parse/serialise/canonicalise | `src/lib/store.ts` | everything |
| Material edit (rename/organise) | `src/components/bean/material-edit-dialog.tsx` (F13) | `workspace-view.tsx` (full mode), `materials-view.tsx` (title mode) |
| Organisation verification badge copy/classes | `src/lib/institution-ui.ts` (`verificationBadgeClass`, `verificationLabel`) (F14) | `institution-view.tsx`, `institution-org-view.tsx` |
| Assessment question loading | `src/lib/assessment-source.ts` (BANK / RIISHE / ACADEMIC) | attempt routes, runner, result |
| Coverage (aggregate-only) | `exam-coverage.ts` (government) / `academic-coverage.ts` (academic) — deliberately two modules | PYQ Studio tabs |
| Duration presets & masking | `src/lib/exam-lock.ts` | both catalogues' practice flows |
| Status badges (syllabus/resource/access) | `src/components/bean/status-badge.tsx` | exam/topic/pdf surfaces |
| Empty states | `src/components/bean/empty-state.tsx` | 45+ consumers (settings-view is the remaining deliberate holdout) |

## 6. Discoverability guarantees (post-consolidation)

Every feature is reachable without typing a URL:

- Expert network: footer → `#/experts` → "Apply as an expert" → `#/expert-apply` → approved → `#/reviewer`.
- Trust Center + Reviewer Governance: header Administration ▾ (admin).
- Topics browser: workspace and Riishe hub links → `#/topics`.
- Deep Research: Riishe hub → `#/riishe/research`.
- Employer workspace: career hub (employer members only) → `#/career/employer/:orgId`.
- Legal/re-acceptance paths: always reachable (settings/auth/policies remain outside any gate).

## 7. Documented non-goals (from audit §2.3)

API routes with no current client caller are preserved (server surface is contract). Shared
uploader, generic search bar, spinner/badge/card-grid primitives, state-handling unification
and client/server mirror codegen are explicitly recorded as follow-ups — none is required to
make the product feel like one coherent system, and all would be broad refactors that the
milestone rules prohibit.
