/**
 * Discovered-topics list-filter logic — LIST-FILTER-EXPERIENCE-1.
 *
 * DOMAIN-OWNED predicate extracted verbatim from topics-view.tsx so the
 * result-set equivalence can be proven by tests (per-domain, not a generic
 * engine). Semantics are exactly the historical ones: trim + lowercase,
 * partial `includes` (Unicode-aware, client-side) over the topic name OR any
 * subtopic; a document survives only when at least one of its topics matches
 * (all documents pass when the query is empty).
 */
import type { RiisheTopicDocDTO } from '@/lib/types'

export interface TopicsFilterState {
  documents: RiisheTopicDocDTO[]
}

/**
 * The topics view's client-side filtering, verbatim from the historical inline
 * `useMemo` in topics-view.tsx (including its two-stage document filter — the
 * first stage is the historical guard, the second is the operative one).
 */
export function filterTopicDocuments({ documents }: TopicsFilterState, q: string): RiisheTopicDocDTO[] {
  return documents
    .map(doc => ({
      ...doc,
      topics: doc.topics.filter(t => {
        if (!q) return true
        if (t.name.toLowerCase().includes(q)) return true
        return t.subtopics.some(s => s.toLowerCase().includes(q))
      }),
    }))
    .filter(doc => doc.topics.length > 0 || (!q && true))
    .filter(doc => (q ? doc.topics.length > 0 : true))
}
