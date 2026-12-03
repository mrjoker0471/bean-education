/**
 * Workspace (My materials library) list-filter logic — LIST-FILTER-EXPERIENCE-1.
 *
 * DOMAIN-OWNED predicate extracted verbatim from workspace-view.tsx so the
 * result-set equivalence can be proven by tests (the audit boundary keeps
 * predicates per-domain — this is the workspace domain's own module, not a
 * generic engine). The search semantics are exactly the historical ones:
 * trim + lowercase, partial `includes`, Unicode-aware (client-side), across
 * title, originalName, subjectLabel, topicLabel, examLabel and topics[].
 */
import type { MaterialListItemDTO } from '@/lib/types'

export interface WorkspaceFilterState {
  search: string
  subjectFilter: string | null
}

/** The chip key for a material's subject — "Unsorted" when absent/blank. */
export function workspaceSubjectKey(m: MaterialListItemDTO): string {
  return m.subjectLabel?.trim() || 'Unsorted'
}

/**
 * The library's client-side filtering, verbatim from the historical inline
 * `useMemo` in workspace-view.tsx: optional subject-chip narrowing, then the
 * trimmed-lowercase partial match across the material's text fields.
 */
export function applyWorkspaceFilters(
  materials: MaterialListItemDTO[] | null,
  { search, subjectFilter }: WorkspaceFilterState,
): MaterialListItemDTO[] {
  let list = materials ?? []
  if (subjectFilter) {
    list = list.filter(m => workspaceSubjectKey(m) === subjectFilter)
  }
  const q = search.trim().toLowerCase()
  if (q) {
    list = list.filter(m =>
      [m.title, m.originalName, m.subjectLabel, m.topicLabel, m.examLabel, ...m.topics]
        .filter((v): v is string => typeof v === 'string')
        .some(v => v.toLowerCase().includes(q)),
    )
  }
  return list
}
