# LIST-FILTER-EXPERIENCE-1 — Search/Filter Experience Audit (audit-first record)

Status: AUDIT COMPLETE (evidence gathered before any code change; implementation restricted to the demonstrated-compatible presentation-level scope in §4).
Branch: `feat/list-filter-experience-1` (PR stays OPEN/UNMERGED for owner review).
Baseline: `main` @ `a7948615bf88741250e134dc4941654746f34f8a` (post API-SURFACE-GOVERNANCE-1 closeout, PR #86).
Source mandate: `docs/PRODUCT-CONSOLIDATION-AUDIT.md` §2.3 row P3 — "~10 hand-rolled list search/filter bars; only career centralised its filter logic. Each filters a different domain shape; a generic SearchBar would be weaker than the domain filters. Pattern-level duplication only."

## 1. Scope correction (measured, not assumed)

The audit row estimated "~10 hand-rolled list search/filter bars". The exhaustive census in this
milestone (every `search`-matching, filter-state-bearing list surface in `src/`) measures
**22 filter surfaces across 18 files**. Several files host multiple panels (admin-trust ×3,
career-employer ×3, admin-career ×3, pyq-studio ×2). The "~10" was an estimate, not a counting
rule; this document is the corrected census. Surfaces verified by direct file read at baseline
`a7948615`.

## 2. The matrix (all 22 surfaces, ten audit dimensions each)

Legend — "search" = text search matching behavior; SS = server-side matching, CS = client-side
matching; a11y = keyboard/screen-reader support as present in code.

| # | Domain | File / component | Search (fields, mechanics) | Filter categories (select rules) | Sorting | Reset | Empty state | a11y | Mobile | Tests | Logic location |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Exam catalogue | `src/components/bean/views/catalog-view.tsx` `CatalogView` | SS; `/api/exams` SQLite `contains` over name, shortName, authority, state, description, category.name; trim; 350ms debounce | category chips, single-select, `aria-pressed`, `role="group" aria-label="Filter examinations by category"`, count badges | fixed server `featured desc, name asc`, take 200 | "Clear filters" button + in-input X (`aria-label="Clear search"`) + EmptyState reset action | `EmptyState` filter-aware copy; `aria-live="polite"` count | labeled input, live count, group, pressed states — strongest in repo | `max-w-2xl` search; chips wrap; 1/2/3-col grid | route-parse hash tests (q/category round-trip); `/api/exams` search params have no route test | inline component + hash persistence via `store.ts` (`#/catalog?q=&category=`) — the ONLY surface persisting filter state |
| 2 | Classes marketplace | `src/components/bean/views/classes-view.tsx` `BrowsePanel` | SS; `/api/teach/classes` contains over title, description, subject, teacherProfile.teachingName; whole-`Filters` debounce 250ms | 4 single-select shadcn Selects (subject, level, language, duration — subject/language lists hardcoded in file) + date input (client converts to from/to ISO) + free-text teacher Input | fixed server `startsAt asc`; page/pageSize Prev/Next | "Clear" ghost button when `activeFilters > 0`; resets all + page 1 | `EmptyState`, title switches on activeFilters; `role="status"` count | `aria-label` on every control | search row `flex-col md:flex-row`; controls grid 2/3/6 cols | publish/visibility route tests only — browse filter params untested | inline `interface Filters`; params built by `api.teachClasses` in `src/lib/api.ts` |
| 3 | My materials library | `src/components/bean/views/workspace-view.tsx` `WorkspaceView` | CS; `search.trim().toLowerCase()` partial `includes` over title, originalName, subjectLabel, topicLabel, examLabel, topics[]; no debounce | subject chips derived from data incl. "Unsorted" + "All (N)"; single-select toggle via `aria-pressed` | none (server order) | none on input; chip re-click toggles off | `EmptyState` "Nothing matches this filter" | section + input aria-labels, pressed chips; no live count | chips wrap; grid 1/2 cols | none | inline `useMemo`; fully client-side over the loaded library |
| 4 | Discovered topics | `src/components/bean/views/topics-view.tsx` `TopicsView` | CS; `query.trim().toLowerCase()`; matches topic.name OR any subtopics[]; document kept only if a topic matches; no debounce | none (text only) | fixed (API document order) | in-input X `aria-label="Clear topic search"` | `EmptyState` with query echo; `aria-live="polite"` count | labeled input, live count | topic grid 1/2 cols | none | inline `useMemo` |
| 5 | Riishe Studio history | `src/components/bean/riishe-studio.tsx` history panel | SS; `riishe/studio-store.ts` contains over topic + documentTitle (case-insensitivity proven); 300ms debounce → `filters.search` | 2 single-selects: activity kind, status ('all' + enums) | fixed newest-first (updatedAt desc, id tiebreak); cursor pagination + Load more | `filtersActive` derived; inline clear link + "Clear search & filters" button, both `aria-label="Clear history search and filters"` | filter-aware empty copy; `aria-live` "Showing X of Y" | labels on input/selects, live count, `role="alert"` errors | toolbar stacks `flex-col sm:flex-row`; selects grid 2 cols | **strong**: `riishe-phase3h-studio-history.test.ts` H7/H8/H9 (case-insensitivity, narrowing both page+count, cursor composition) | state inline; where-builder in shared server `studio-store.ts` |
| 6 | Career opportunities browse | `src/components/bean/views/career-opportunities-view.tsx` `OpportunityBrowseView` | SS; submit/Enter applies (never per keystroke); draft-vs-applied split (7 draft states vs `applied: OpportunityFilterState`); matches title, description, org displayName/org.name | type Select, work-mode Select (`ACTIVE_WORK_MODES`), location/skill/employer Inputs (Label+htmlFor), deadline Select (`DEADLINE_WINDOW_OPTIONS` → ISO window) — all single-select | fixed server `publishedAt desc, id asc`; server pagination via shared `totalPages`/`clampPage` | the reference reset model: "Clear" button, per-chip removal `removeFilter`, "Clear all" link; chips from `activeFilterChips`, container `aria-label="Filters applied"`, per-chip remove labels | filter-aware `EmptyState` with "Clear filters" action; `aria-live` pagination line | aria-labels, htmlFor labels, aria-hidden icons, `role="status"` | `grid gap-2 sm:grid-cols-[1fr_180px]`, `sm:grid-cols-3`, chips wrap | **strong**: `phase7ui-marketplace-ui-helpers.test.ts` (all pure helpers) + `phase7ui-career-filters.test.ts` (route narrowing, invalid ISO→400, PUBLISHED+APPROVED scoping) | **SHARED LIB `src/lib/career-market-ui.ts`** (the centralized one the audit row names) |
| 7 | Career applications | `src/components/bean/views/career-applications-view.tsx` | — | single status Select (`aria-label="Filter applications by status"`), 'ALL' + statuses | fixed | none (ALL default) | filter-aware `EmptyState` | labeled select | standard stacking | `phase7ui-career-filters.test.ts` (status filter; invalid→400) | inline; labels via career-market-ui |
| 8 | Employer listings | `src/components/bean/views/career-employer-view.tsx` `ListingsPanel` | — | single status Select `aria-label="Filter listings by status"` | fixed | none | per-status empty | labeled select + `<Pagination>` aria-labels | responsive | `phase7ui-career-filters.test.ts` | pagination via `src/lib/employer-ui.ts` |
| 9 | Employer applicants | same file `ApplicantsPanel` | — | single status Select `aria-label="Filter applicants by status"`; per-status counts stay unfiltered (asserted by test) | fixed | none | per-status empty | labeled select | responsive | `phase7ui-career-filters.test.ts` | inline |
| 10 | Candidate discovery | same file `CandidatesPanel` | SS; submit-only form; matches headline/summary/preferredSkills (q OR), roleType→preferredRoleTypes, skill→preferredSkills, location→preferredLocations | 4 text Inputs (aria-label only, no htmlFor) | fixed | none | distinct rate-limit empty state | aria-labels; no label association | responsive grid | `phase7ui-career-filters.test.ts` (roleType+location) | route is rate-limited + audited |
| 11 | PYQ review queue | `src/components/bean/views/pyq-studio-view.tsx` `ReviewTab` | SS; question text `contains` + year number Input; **no debounce — fetches per keystroke** | status chips with live counts (`aria-pressed`, `role="group" aria-label="Review status"`); 2 **native `<select>`** (exam, batch) — mixed with shadcn elsewhere | fixed server `id desc`; limit 50, no pager | none (All defaults) | status-aware `EmptyState` | group/pressed/labels; count line **not** aria-live | chips wrap; controls grid `sm:grid-cols-4` | approve/reject route tests only — **queue filter params untested** | inline |
| 12 | PYQ candidates queue | same file `CandidatesTab` | none (API supports `text` contains; **UI never sends it**) | status chips as `role="radiogroup"` + `role="radio"` + `aria-checked` + counts | fixed `id desc` | none | plain paragraph | radiogroup semantics | wrap | promotion/discard rules tested | inline |
| 13 | PYQ coverage | `src/components/bean/pyq-coverage-tab.tsx` `CoverageTab` | none | source + verification chip rows (`aria-pressed`); changing resets scope+offset; drill-down back resets | catalog order; offset "Showing X–Y of Z" + Prev/Next | scope reset on filter change + back button | "Clear the filters" copy | `role="status"` loading; **chip rows lack group labels**; **dormant `stageFilter`/`subjectFilter` state is API-wired but no control sets it** (only reset paths) | wrap | **strong**: `exam-coverage.test.ts` + `academic-coverage-sqlite.test.ts` ("filters scope COUNTS, never eligibility"; stage/subject without exam → 400) | inline; server libs `exam-coverage.ts`/`academic-coverage.ts` |
| 14 | Academic review queue | `src/components/bean/academic-studio-tab.tsx` `AcademicReviewSection` | none (API supports `q`; no UI field) | status chips rendered as **`role="tablist" aria-label="Status filter"` + `role="tab"` + `aria-selected`** — filter chips misusing tab semantics (no tabpanels; keyboard users expect tab navigation that isn't there) | fixed | none (ALL chip) | "Nothing in this queue" | **invalid filter semantics** | wrap | `academic-review-route.test.ts` (status scoping keeps global counts) | inline. NOTE: the file's OTHER tablist (line 49, "Academic curation sections") is genuine navigation tabs — not a filter, not touched |
| 15 | Admin teacher applications | `src/components/bean/views/teacher-review-view.tsx` `ReviewPanel` | SS; 200ms debounce; OR-contains teachingName / student.email / student.displayName | shadcn **Tabs used as filter** (PENDING/APPROVED/REJECTED/ALL); resets page | fixed `verificationStatus asc, createdAt desc`; page pagination | none | q-aware ("No applications match your search" vs "Queue is clear") | tabs are keyboard-navigable (Radix) | responsive | list+gates route tests; **no q assertion** | inline |
| 16 | Admin trust reviews | `src/components/bean/views/admin-trust-view.tsx` `ReviewsPanel` | — | single state Select (flagged/hidden/published/all) | fixed | none | per-state empty | labeled select | responsive | trust-review-route covers creation; **list params untested** | inline |
| 17 | Admin trust complaints | same file `ComplaintsPanel` | SS; 200ms debounce; OR-contains subject/description/category | 3 Selects (status, category, severity) + Switch "Sensitive only" (htmlFor+aria-label) | fixed `severity desc, createdAt desc` | none | "No complaints match" | labeled controls | toolbar stacks `lg:flex-row`; selects wrap | investigation workflow tested; **list filter params untested** | inline |
| 18 | Admin trust teachers | same file `TeachersPanel` | SS; 200ms debounce; `teachingName contains`; orderBy teachingName asc | — | fixed name asc | none | "No teachers match" | labeled input | responsive | untested | inline |
| 19 | Admin org verification | `src/components/bean/views/admin-organizations-view.tsx` | — | single status Select `aria-label="Filter status"` | fixed | none | "Nothing in this queue" | labeled select | responsive | filter param untested | inline |
| 20 | Admin career ×3 | `src/components/bean/views/admin-career-view.tsx` `ModerationPanel`/`ReportsPanel`/`EligibilityPanel` | — | one status Select `aria-label="Filter status"` each | fixed | none | per-tab empty | labeled selects | responsive | **not covered** by phase7ui-career-filters (that file tests student/employer routes) | inline |
| 21 | Institution assignments | `src/components/bean/views/institution-org-view.tsx` `AssignmentsPanel` | — | 2 Selects with Label+htmlFor+aria-label (group, status); **CS** via shared `filterAssignmentsByGroup` (`src/lib/institution-ui.ts:213`) + inline status predicate | fixed | none (All defaults) | per-filter empty; rendered only when data exists | labels + aria | responsive | `phase7ui-assignment-ui-helpers.test.ts` (null filter → all; group filter keeps only that group) | group predicate in shared `institution-ui.ts`; status predicate inline |
| 22 | PDF in-document search | `src/components/bean/pdf-viewer.tsx` | CS; Ctrl/Cmd+F; case-insensitive `toLowerCase` matching over concatenated text nodes; per-page highlight | — | document order | close button | per-page "no matches" | two labeled inputs (desktop/mobile), prev/next/close aria-labels, full keyboard | mobile input variant | none | adjacent to list filters; documented for completeness, NOT a list filter — untouched by this milestone |

**Explicitly checked and NOT filter experiences** (fixed groupings/forms, recorded to bound the
census): teacher-dashboard class splits (fixed upcoming/drafts/completed/cancelled), exam-view
Study/Practice tabs (fixed doc classification), riishe-research sessions list, expert directory
(plain list), learning/dashboard/progress/goals/result/career hubs (chips are navigation), 
onboarding form chips, institution dialogs, PYQ import/history tabs, ci5/ci6 governance panels,
classroom-intelligence panels.

## 3. Where the domains genuinely differ (consolidation hazards — documented, respected)

1. **Predicates and normalization differ.** Server searches use SQLite `contains` (ASCII
   case-insensitive); client-side filters use `toLowerCase().includes()` (Unicode-aware) —
   observably different for non-ASCII text. The PDF viewer does its own text-node concatenation.
   A shared component cannot own matching.
2. **Search field sets differ** — 11 distinct field lists (see matrix). No generic predicate.
3. **Debounce discipline differs**: 350ms (catalog), 300ms (studio), 250ms (classes), 200ms
   (teacher-review, trust complaints/teachers), submit-only (career browse ×2), **none (PYQ
   review queue — per-keystroke fetches)**. Unifying would change request behavior.
4. **Draft-vs-applied**: only career browse has the two-phase model; everything else applies
   immediately (or debounced-immediately).
5. **Filter semantics**: universally single-select (plus one boolean Switch). Chip semantics
   diverge: `aria-pressed` buttons (4 impls), `role=radio`/`aria-checked` (2), **`role=tab`/
   `aria-selected` misuse** (academic-studio status filter), Radix Tabs-as-filter (teacher-review).
6. **Reset presence differs**: 4 experiences have explicit resets; 18 rely on "All" defaults.
   Adding resets everywhere would change UI behavior (out of scope).
7. **Persistence**: only the exam catalogue persists filter state (hash `q`+`category`,
   round-trip-tested). Changing persistence per surface is out of scope.
8. **Sorting**: always fixed server-side ordering; no user-facing sort control anywhere.
9. **Pagination models differ**: offset page numbers vs cursor (studio) vs offset window
   (coverage).

## 4. Demonstrated-compatible presentation-level mechanics (the implementation scope)

Compatible-by-evidence patterns (verified byte-exact at baseline `a7948615`):

1. **Search-input shell** — `relative` wrapper + absolutely-positioned lucide `Search` icon
   (size 4, muted foreground, `aria-hidden`) + padded `<Input>`. Three variants measured:
   - standard (`left-3` icon, `pl-9` input): career-opportunities, classes, teacher-review,
     trust complaints, trust teachers;
   - large `type="search"` (`left-3.5` icon + `pointer-events-none`, `pl-10 pr-12`/`pr-10` input,
     in-input ghost X clear button — catalog & topics);
   - compact (`left-2.5 h-3.5` icon, `h-9 pl-8 text-xs` input — studio history).
   Workspace uses the standard geometry plus `pointer-events-none` on the icon and its own input
   classes. **Plan: one `SearchInput` component; every caller passes its exact current classes
   (no class merging, replacement semantics) so each migrated surface renders byte-identical
   markup.** State, debounce, submit semantics, and predicates remain 100% caller-owned.
2. **In-input clear interaction** — catalog/topics share one byte-identical X-button pattern
   (ghost `size="icon"`, `absolute right-2 top-1/2 h-8 w-8`, `aria-label`). Plan: `SearchInput`
   optional `onClear` + `clearLabel` renders exactly that markup; only callers whose semantics
   match adopt it (catalog, topics). Studio's clear is a *combined* "search & filters" reset —
   different semantics, stays as-is.
3. **Responsive filter-toolbar layout** — `flex flex-col gap-* sm:flex-row` / stacked-grid
   patterns recur; plan: document (and optionally adopt where markup is already identical) —
   lowest priority, only where byte-identity is preserved.
4. **Labeling/a11y consistency** — in-scope additive corrections with zero behavior change:
   - academic-studio status filter: `tablist/tab/aria-selected` → `group` + buttons with
     `aria-pressed` (matches the 4 other chip implementations; keyboard expectation corrected);
   - pyq-coverage chip rows: add `role="group"` + `aria-label` (additive);
   - pyq review-queue count line: add `aria-live="polite"` (matches 4 other surfaces);
   - workspace: add the same live-count line (additive).

**Out of scope (explicitly, per the milestone boundary):** no generic filter engine; no
predicate merging or re-normalization; no debounce unification; no adding reset controls to the
18 surfaces that lack them; no persistence changes; no sort controls; no pagination-model
changes; no API contract changes (including the dormant `/api/pyq/candidates?text=` param and
the dormant pyq-coverage `stage`/`subject` params — reported, untouched); no removal of the
unconsumed `GET /api/teach/teachers` filter backend (reported to the owner for a future
API-governance decision); no schema/migration; no new dependencies; no UI redesign.

## 5. Test and validation plan

- Focused component tests for `SearchInput` via `react-dom/server` `renderToStaticMarkup`
  (exact-markup assertions per variant — no new dependencies; react/react-dom already present).
- **Result-set equivalence proofs** for the client-side surfaces whose predicates are extracted
  for testability (workspace materials, topics): reference implementations (the pre-migration
  inline logic, copied verbatim) are compared against the extracted functions over
  representative fixtures — identical result sets required.
- Per-surface regression: server-side surfaces keep their state/param wiring untouched; the
  equivalence claim there is structural (bindings unchanged) + existing suites green.
- Full regression, lint, `tsc --noEmit`, production build (via CI), browser evidence for
  representative affected roles and surfaces.
