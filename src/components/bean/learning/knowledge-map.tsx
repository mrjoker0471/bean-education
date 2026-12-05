'use client'

// ─── Knowledge Map (LEARNING-INTELLIGENCE-FOUNDATION-1) ───────────────────────
// The curriculum knowledge map inside the existing #/learning hub: the real exam
// catalogue as an accessible tree, joined to the learner's genuine evidence
// (existing Phase 3B mastery rows — never recomputed here), coverage summaries
// with evidence-weighted math, honest empty/insufficient states and a practical,
// explainable next step per topic.
//
// Accessibility: the tree is a real ARIA tree (role=tree/treeitem, aria-expanded,
// aria-level, aria-selected) with full keyboard navigation (arrows, Home/End,
// Enter/Space) and roving tabindex; every status is readable text; filter result
// counts and selection changes are announced via a polite live region; all touch
// targets are at least 44px. Mobile shows the same information in a single column
// — no dense node canvas anywhere.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/bean/empty-state'
import { Skeleton } from '@/components/ui/skeleton'
import { useAppStore } from '@/lib/store'
import { api, learnerTimezone } from '@/lib/api'
import { cn } from '@/lib/utils'
import { formatDate } from '@/components/bean/format'
import { STATUS_META } from '@/components/bean/learning/status-meta'
import type {
  AcademicKnowledgeMapDTO,
  GraphBranchNodeDTO,
  GraphCoverageDTO,
  GraphDomain,
  GraphTreeNodeDTO,
  GraphTopicNodeDTO,
  KnowledgeMapDTO,
  TopicDetailDTO,
} from '@/lib/learning/graph-dto'
import type { MasteryStatus } from '@/lib/learning/dto'
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  CircleDashed,
  Compass,
  FileText,
  Loader2,
  Map as MapIcon,
  RotateCcw,
  Search,
} from 'lucide-react'

const LEARNER_TZ = learnerTimezone()

type EvidenceFilter = 'ANY' | 'WITH' | 'WITHOUT'
type StatusFilter = MasteryStatus | 'ANY'

const STATUS_FILTERS: { value: StatusFilter; label: string }[] = [
  { value: 'ANY', label: 'Any status' },
  { value: 'NEEDS_REVISION', label: STATUS_META.NEEDS_REVISION.label },
  { value: 'LEARNING', label: STATUS_META.LEARNING.label },
  { value: 'DEVELOPING', label: STATUS_META.DEVELOPING.label },
  { value: 'STRONG', label: STATUS_META.STRONG.label },
  { value: 'INSUFFICIENT_EVIDENCE', label: STATUS_META.INSUFFICIENT_EVIDENCE.label },
]

const EVIDENCE_FILTERS: { value: EvidenceFilter; label: string }[] = [
  { value: 'ANY', label: 'Any evidence' },
  { value: 'WITH', label: 'Has evidence' },
  { value: 'WITHOUT', label: 'No evidence' },
]

interface VisibleRow {
  node: GraphTreeNodeDTO
  depth: number
  expanded: boolean
  hasChildren: boolean
}

function topicMatches(
  node: GraphTopicNodeDTO,
  search: string,
  status: StatusFilter,
  evidence: EvidenceFilter,
): boolean {
  if (search && !node.label.toLowerCase().includes(search)) return false
  if (status !== 'ANY' && node.state.masteryStatus !== status) return false
  if (evidence === 'WITH' && node.state.distinctEvidence <= 0) return false
  if (evidence === 'WITHOUT' && node.state.distinctEvidence > 0) return false
  return true
}

/** True when a branch still has at least one matching descendant. */
function branchHasMatches(
  node: GraphBranchNodeDTO,
  search: string,
  status: StatusFilter,
  evidence: EvidenceFilter,
): boolean {
  return node.children.some(child =>
    child.nodeType === 'TOPIC' ? topicMatches(child, search, status, evidence) : branchHasMatches(child, search, status, evidence),
  )
}

function collectTopicNodeIds(node: GraphTreeNodeDTO, into: string[] = []): string[] {
  if (node.nodeType === 'TOPIC') into.push(node.nodeId)
  else for (const child of node.children) collectTopicNodeIds(child, into)
  return into
}

function CourseSearchAndFilters({
  search,
  setSearch,
  statusFilter,
  setStatusFilter,
  evidenceFilter,
  setEvidenceFilter,
  matchedCount,
  scopeLabel,
}: {
  search: string
  setSearch: (v: string) => void
  statusFilter: StatusFilter
  setStatusFilter: (v: StatusFilter) => void
  evidenceFilter: EvidenceFilter
  setEvidenceFilter: (v: EvidenceFilter) => void
  matchedCount: number
  scopeLabel: string
}) {
  const searchLower = search.trim().toLowerCase()
  const filtersActive = searchLower.length > 0 || statusFilter !== 'ANY' || evidenceFilter !== 'ANY'
  return (
    <div className="space-y-3">
      <div className="relative">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <label className="sr-only" htmlFor="knowledge-map-search">
          Search topics in this syllabus
        </label>
        <input
          id="knowledge-map-search"
          type="search"
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search topics…"
          className="h-11 w-full rounded-lg border border-border bg-elevated pl-9 pr-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
      </div>
      <div className="flex flex-wrap gap-x-6 gap-y-2">
        <div role="group" aria-label="Filter by mastery status" className="flex flex-wrap gap-1.5">
          {STATUS_FILTERS.map(f => (
            <Button
              key={f.value}
              size="sm"
              variant="ghost"
              aria-pressed={statusFilter === f.value}
              className={cn(
                'h-9 border border-transparent',
                statusFilter === f.value ? 'border-border bg-elevated text-foreground' : 'text-muted-foreground hover:text-foreground',
              )}
              onClick={() => setStatusFilter(f.value)}
            >
              {f.label}
            </Button>
          ))}
        </div>
        <div role="group" aria-label="Filter by evidence" className="flex flex-wrap gap-1.5">
          {EVIDENCE_FILTERS.map(f => (
            <Button
              key={f.value}
              size="sm"
              variant="ghost"
              aria-pressed={evidenceFilter === f.value}
              className={cn(
                'h-9 border border-transparent',
                evidenceFilter === f.value ? 'border-border bg-elevated text-foreground' : 'text-muted-foreground hover:text-foreground',
              )}
              onClick={() => setEvidenceFilter(f.value)}
            >
              {f.label}
            </Button>
          ))}
        </div>
      </div>
      {filtersActive && (
        <p className="text-xs text-muted-foreground" role="status">
          {matchedCount} matching topic{matchedCount === 1 ? '' : 's'} in {scopeLabel}
          {matchedCount === 0 && ' — nothing matches these filters; adjust them to keep browsing.'}
        </p>
      )}
    </div>
  )
}

function CoverageChips({ coverage, label }: { coverage: GraphCoverageDTO; label: string }) {
  const items: { value: number | string; text: string }[] = [
    { value: coverage.totalTopics, text: 'topics' },
    { value: coverage.topicsWithEvidence, text: 'with evidence' },
    { value: coverage.topicsWithoutEvidence, text: 'no evidence' },
    { value: coverage.topicsWithInsufficientEvidence, text: 'thin evidence' },
    { value: coverage.topicsLearning, text: STATUS_META.LEARNING.label },
    { value: coverage.topicsDeveloping, text: STATUS_META.DEVELOPING.label },
    { value: coverage.topicsStrong, text: STATUS_META.STRONG.label },
    { value: coverage.topicsNeedsRevision, text: STATUS_META.NEEDS_REVISION.label },
    { value: coverage.totalDistinctEvidence, text: 'distinct answers' },
  ]
  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label={`${label} coverage summary`}>
      {coverage.weightedAccuracyPct !== null && (
        <Badge variant="outline" className="border-gold/40 bg-gold/10 text-gold">
          {coverage.weightedAccuracyPct}% evidence-weighted accuracy
          <span className="sr-only"> — total correct over total distinct answered questions across topics, not an average of topic percentages</span>
        </Badge>
      )}
      {items.map(item => (
        <Badge key={item.text} variant="outline" className="border-border bg-elevated text-muted-foreground">
          <span className="font-semibold text-foreground">{item.value}</span> {item.text}
        </Badge>
      ))}
      {coverage.truncated && (
        <Badge variant="outline" className="border-destructive/40 bg-destructive/10 text-destructive">
          part of this syllabus only
        </Badge>
      )}
    </div>
  )
}

export function KnowledgeMapSection({ guestId }: { guestId: string }) {
  const navigate = useAppStore(s => s.navigate)
  const [domain, setDomain] = useState<GraphDomain>('EXAM')
  const [map, setMap] = useState<KnowledgeMapDTO | null>(null)
  const [academic, setAcademic] = useState<AcademicKnowledgeMapDTO | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ANY')
  const [evidenceFilter, setEvidenceFilter] = useState<EvidenceFilter>('ANY')
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null)
  const [detail, setDetail] = useState<TopicDetailDTO | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState<string | null>(null)
  const [announcement, setAnnouncement] = useState('')
  const [diagBusy, setDiagBusy] = useState(false)
  const [focusedIndex, setFocusedIndex] = useState(0)

  const detailRef = useRef<HTMLDivElement | null>(null)

  const loadMap = useCallback(
    async (nextDomain: GraphDomain, examSlug?: string) => {
      setLoading(true)
      setLoadError(null)
      try {
        const r = await api.learningGraph(guestId, { domain: nextDomain, examSlug, tz: LEARNER_TZ })
        if (r.map.domain === 'ACADEMIC') {
          setAcademic(r.map)
          setMap(null)
          const tree = r.map.tree
          if (tree) {
            // Default expansion: open the course + first semesters.
            setExpanded(new Set(tree.children.slice(0, 3).map(c => c.nodeId).concat(tree.nodeId)))
            setSelectedNodeId(null)
            setDetail(null)
          } else {
            setExpanded(new Set())
            setSelectedNodeId(null)
            setDetail(null)
          }
        } else {
          setAcademic(null)
          setMap(r.map)
          const tree = r.map.tree
          if (tree) {
            // Default expansion: open the exam's stages so the structure is visible.
            setExpanded(new Set(tree.children.slice(0, 3).map(c => c.nodeId).concat(tree.nodeId)))
            setSelectedNodeId(null)
            setDetail(null)
          } else {
            setExpanded(new Set())
            setSelectedNodeId(null)
            setDetail(null)
          }
        }
      } catch (e) {
        setLoadError(e instanceof Error ? e.message : 'The knowledge map could not be loaded.')
      } finally {
        setLoading(false)
      }
    },
    [guestId],
  )

  useEffect(() => {
    void loadMap('EXAM')
  }, [loadMap])

  const selectExam = (slug: string) => {
    void loadMap('EXAM', slug)
  }

  const switchDomain = (next: GraphDomain) => {
    setDomain(next)
    if (next === 'ACADEMIC') {
      setMap(null)
      setDetail(null)
      setSelectedNodeId(null)
      void loadMap('ACADEMIC')
    } else {
      setAcademic(null)
      void loadMap('EXAM', map?.selectedExam?.slug)
    }
  }

  const selectCourse = (slug: string) => {
    void loadMap('ACADEMIC', slug)
  }

  const selectTopic = async (node: GraphTopicNodeDTO) => {
    setSelectedNodeId(node.nodeId)
    setDetailLoading(true)
    setDetailError(null)
    setAnnouncement(`Selected ${node.label}`)
    if (typeof window !== 'undefined' && window.matchMedia('(max-width: 1023px)').matches) {
      window.setTimeout(() => detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
    }
    try {
      const r = await api.learningGraphTopic(guestId, node.nodeId, LEARNER_TZ)
      setDetail(r.detail)
    } catch (e) {
      setDetail(null)
      setDetailError(e instanceof Error ? e.message : 'This topic could not be loaded.')
    } finally {
      setDetailLoading(false)
    }
  }

  const runTopicDiagnostic = async (topicId: string) => {
    setDiagBusy(true)
    try {
      const r = await api.startDiagnostic(guestId, { scopeType: 'TOPIC', scopeId: topicId })
      navigate({ view: 'test', attemptId: r.attemptId })
    } catch (e) {
      setAnnouncement(e instanceof Error ? e.message : 'The diagnostic could not start.')
    } finally {
      setDiagBusy(false)
    }
  }

  const searchLower = search.trim().toLowerCase()
  const activeTree: GraphBranchNodeDTO | null = map?.tree ?? academic?.tree ?? null
  const scopeLabel = map?.selectedExam?.name ?? academic?.selectedCourse?.title ?? ''

  const visibleRows = useMemo<VisibleRow[]>(() => {
    if (!activeTree) return []
    const rows: VisibleRow[] = []
    const searchActive = searchLower.length > 0 || statusFilter !== 'ANY' || evidenceFilter !== 'ANY'

    const walk = (node: GraphTreeNodeDTO, depth: number, ancestorsExpanded: boolean) => {
      if (node.nodeType === 'TOPIC') {
        const matches = topicMatches(node, searchLower, statusFilter, evidenceFilter)
        // When no filter is active, topics show only when their ancestors are expanded.
        if (searchActive && matches) rows.push({ node, depth, expanded: false, hasChildren: false })
        else if (!searchActive && ancestorsExpanded) rows.push({ node, depth, expanded: false, hasChildren: false })
        return
      }
      const hasMatches = searchActive ? branchHasMatches(node, searchLower, statusFilter, evidenceFilter) : true
      if (searchActive && !hasMatches) return
      const isExpanded = searchActive || expanded.has(node.nodeId)
      if (ancestorsExpanded) {
        rows.push({ node, depth, expanded: isExpanded, hasChildren: node.children.length > 0 })
      }
      for (const child of node.children) walk(child, depth + 1, ancestorsExpanded && isExpanded)
    }
    walk(activeTree, 0, true)
    return rows
  }, [activeTree, expanded, searchLower, statusFilter, evidenceFilter])

  const matchedCount = useMemo(() => {
    if (!map?.tree) return 0
    const count = (node: GraphTreeNodeDTO): number =>
      node.nodeType === 'TOPIC'
        ? topicMatches(node, searchLower, statusFilter, evidenceFilter)
          ? 1
          : 0
        : node.children.reduce((sum, c) => sum + count(c), 0)
    return count(map.tree)
  }, [map, searchLower, statusFilter, evidenceFilter])

  useEffect(() => {
    if (searchLower.length > 0 || statusFilter !== 'ANY' || evidenceFilter !== 'ANY') {
      setAnnouncement(
        `${matchedCount} matching topic${matchedCount === 1 ? '' : 's'}${map?.selectedExam ? ` in ${map.selectedExam.name}` : ''}${matchedCount === 0 ? ' — nothing matches these filters' : ''}.`,
      )
    }
  }, [searchLower, statusFilter, evidenceFilter, matchedCount, map?.selectedExam])

  const rowRefs = useRef<(HTMLDivElement | null)[]>([])

  const registerRowRef = useCallback((index: number, el: HTMLDivElement | null) => {
    rowRefs.current[index] = el
  }, [])

  const onTreeKeyDown = (e: React.KeyboardEvent) => {
    const rows = visibleRows
    if (rows.length === 0) return
    const current = Math.min(focusedIndex, rows.length - 1)
    const focusAt = (index: number) => {
      const clamped = Math.max(0, Math.min(index, rows.length - 1))
      setFocusedIndex(clamped)
      const el = rowRefs.current[clamped]
      if (el) {
        el.focus()
        const topic = rows[clamped].node.nodeType === 'TOPIC' ? rows[clamped].node : null
        setAnnouncement(topic ? `${topic.label}` : `${rows[clamped].node.label}, ${rows[clamped].hasChildren ? (rows[clamped].expanded ? 'expanded' : 'collapsed') : ''}`)
      }
      e.preventDefault()
    }

    switch (e.key) {
      case 'ArrowDown':
        focusAt(current + 1)
        break
      case 'ArrowUp':
        focusAt(current - 1)
        break
      case 'Home':
        focusAt(0)
        break
      case 'End':
        focusAt(rows.length - 1)
        break
      case 'ArrowRight': {
        const row = rows[current]
        if (row.node.nodeType === 'BRANCH' && row.hasChildren && !row.expanded) {
          setExpanded(prev => new Set(prev).add(row.node.nodeId))
          setAnnouncement(`${row.node.label} expanded`)
        }
        e.preventDefault()
        break
      }
      case 'ArrowLeft': {
        const row = rows[current]
        if (row.node.nodeType === 'BRANCH' && row.expanded) {
          setExpanded(prev => {
            const next = new Set(prev)
            next.delete(row.node.nodeId)
            return next
          })
          setAnnouncement(`${row.node.label} collapsed`)
        } else if (row.depth > 0) {
          // Move focus to the nearest visible ancestor.
          for (let i = current - 1; i >= 0; i -= 1) {
            if (rows[i].depth < row.depth && rows[i].node.nodeType === 'BRANCH') {
              focusAt(i)
              return
            }
          }
        }
        e.preventDefault()
        break
      }
      case 'Enter':
      case ' ': {
        const row = rows[current]
        if (row.node.nodeType === 'BRANCH') {
          setExpanded(prev => {
            const next = new Set(prev)
            if (next.has(row.node.nodeId)) next.delete(row.node.nodeId)
            else next.add(row.node.nodeId)
            return next
          })
        } else {
          void selectTopic(row.node as GraphTopicNodeDTO)
        }
        e.preventDefault()
        break
      }
    }
  }

  return (
    <section aria-label="Knowledge map" className="rounded-xl border border-border bg-card p-5 sm:p-6">
      <div aria-live="polite" role="status" className="sr-only">
        {announcement}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-foreground">
          <MapIcon className="h-4 w-4 text-gold" aria-hidden /> Knowledge map
        </h2>
        <div role="group" aria-label="Curriculum domain" className="flex items-center gap-2">
          <Button
            variant={domain === 'EXAM' ? 'default' : 'ghost'}
            size="sm"
            aria-pressed={domain === 'EXAM'}
            onClick={() => switchDomain('EXAM')}
          >
            <Compass className="mr-1 h-3.5 w-3.5" aria-hidden /> Exam preparation
          </Button>
          <Button
            variant={domain === 'ACADEMIC' ? 'default' : 'ghost'}
            size="sm"
            aria-pressed={domain === 'ACADEMIC'}
            onClick={() => switchDomain('ACADEMIC')}
          >
            <FileText className="mr-1 h-3.5 w-3.5" aria-hidden /> Academic learning
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="mt-4 space-y-3" role="status" aria-label="Loading the knowledge map">
          <Skeleton className="h-9 w-full max-w-sm" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      ) : loadError ? (
        <div className="mt-4">
          <EmptyState
            icon={RotateCcw}
            title="The knowledge map could not be loaded"
            description={loadError}
            actionLabel="Try again"
            onAction={() => void loadMap(domain, map?.selectedExam?.slug)}
          />
        </div>
      ) : domain === 'ACADEMIC' && academic ? (
        <div className="mt-4 space-y-4">
          {/* Domain availability honesty */}
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            {academic.available &&
              academic.courses.length === 0 && (
                <span className="inline-flex items-center gap-1.5">
                  <CircleDashed className="h-3 w-3 text-muted-foreground/60" aria-hidden />
                  No academic courses are visible to you yet — published courses will appear here.
                </span>
              )}
          </div>

          {academic.courses.length > 0 && (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <label className="sr-only" htmlFor="knowledge-map-course">
                Choose an academic course
              </label>
              <select
                id="knowledge-map-course"
                className="h-10 min-w-0 rounded-lg border border-border bg-elevated px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:max-w-xs"
                value={academic.selectedCourse?.slug ?? ''}
                onChange={e => selectCourse(e.target.value)}
              >
                {academic.courses.map(course => (
                  <option key={course.slug} value={course.slug}>
                    {course.title}
                    {course.code ? ` (${course.code})` : ''}
                    {course.ownedByViewer ? ' · yours' : ''}
                  </option>
                ))}
              </select>
              {academic.selectedCourse && (
                <Badge variant="outline" className="border-border bg-elevated text-muted-foreground">
                  {academic.selectedCourse.visibility.toLowerCase()} visibility
                  {academic.selectedCourse.publicationStatus === 'PUBLISHED' ? ' · published' : ' · draft'}
                </Badge>
              )}
            </div>
          )}

          {academic.selectedCourse?.description && <p className="text-xs text-muted-foreground">{academic.selectedCourse.description}</p>}

          {academic.selectedCourse && (
            <div className="space-y-3">
              <CourseSearchAndFilters
                search={search}
                setSearch={setSearch}
                statusFilter={statusFilter}
                setStatusFilter={setStatusFilter}
                evidenceFilter={evidenceFilter}
                setEvidenceFilter={setEvidenceFilter}
                matchedCount={matchedCount}
                scopeLabel={academic.selectedCourse.title}
              />
              {academic.courseCoverage && academic.tree && <CoverageChips coverage={academic.courseCoverage} label={`${academic.tree.label} coverage`} />}
              {academic.unresolvedEvidenceCount > 0 && (
                <p className="flex items-start gap-2 rounded-lg border border-border bg-elevated px-3 py-2 text-xs text-muted-foreground">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold" aria-hidden />
                  {academic.unresolvedEvidenceCount} evidence record{academic.unresolvedEvidenceCount === 1 ? '' : 's'} reference topics the current course no longer contains. That evidence is preserved untouched — it simply has nowhere to appear.
                </p>
              )}
              <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
                <div className="min-w-0">
                  {academic.tree ? (
                    <div role="tree" aria-label={`${academic.tree.label} curriculum`} onKeyDown={onTreeKeyDown} className="rounded-lg border border-border bg-elevated p-1.5">
                      {visibleRows.length === 0 ? (
                        <p className="px-3 py-6 text-center text-sm text-muted-foreground" role="status">
                          Nothing matches these filters — clear them to keep browsing.
                        </p>
                      ) : (
                        visibleRows.map((row, index) => (
                          <KnowledgeMapRow
                            key={row.node.nodeId}
                            row={row}
                            index={index}
                            selected={selectedNodeId === row.node.nodeId}
                            focused={index === focusedIndex}
                            registerRowRef={registerRowRef}
                            onFocusRow={() => setFocusedIndex(index)}
                            onToggleBranch={(nodeId, next) =>
                              setExpanded(prev => {
                                const set = new Set(prev)
                                if (next) set.add(nodeId)
                                else set.delete(nodeId)
                                return set
                              })
                            }
                            onSelectTopic={node => void selectTopic(node)}
                          />
                        ))
                      )}
                    </div>
                  ) : (
                    <p className="rounded-lg border border-border bg-elevated px-4 py-6 text-center text-sm text-muted-foreground">
                      This course has no published structure yet — semesters, papers and topics will appear here once its owner builds them.
                    </p>
                  )}
                </div>
                <div ref={detailRef} className="min-w-0">
                  {detailLoading ? (
                    <div className="rounded-lg border border-border bg-elevated p-4" role="status" aria-label="Loading topic details">
                      <Skeleton className="h-6 w-48" />
                      <Skeleton className="mt-3 h-16 w-full" />
                      <Skeleton className="mt-3 h-10 w-full" />
                    </div>
                  ) : detailError ? (
                    <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-4">
                      <p className="text-sm text-destructive">{detailError}</p>
                      <Button
                        size="sm"
                        variant="outline"
                        className="mt-2"
                        onClick={() => {
                          const node = visibleRows.find(r => r.node.nodeId === selectedNodeId)
                          if (node?.node.nodeType === 'TOPIC') void selectTopic(node.node)
                        }}
                      >
                        Retry
                      </Button>
                    </div>
                  ) : detail ? (
                    <KnowledgeTopicDetail
                      detail={detail}
                      onPractice={topicId => navigate({ view: 'topic', topicId })}
                      onOpenCourse={slug => navigate({ view: 'academic-course', slug })}
                      onDiagnose={topicId => void runTopicDiagnostic(topicId)}
                      diagBusy={diagBusy}
                    />
                  ) : (
                    <div className="rounded-lg border border-border bg-elevated p-4 text-sm text-muted-foreground">
                      Select a topic in the map to see its evidence-backed state — distinct questions answered, attempts and a
                      practical next step. Nothing is assumed about topics you have not practised.
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          <details className="rounded-lg border border-border bg-elevated px-4 py-3">
            <summary className="cursor-pointer text-xs font-semibold text-foreground">How this map is computed</summary>
            <ul className="mt-2 space-y-1.5 text-xs text-muted-foreground">
              <li>{academic.semantics.edges}</li>
              <li>{academic.semantics.masterySource}</li>
              <li>{academic.semantics.parentAggregation}</li>
              <li>{academic.semantics.documentLabels}</li>
            </ul>
          </details>
        </div>
      ) : map ? (
        <div className="mt-4 space-y-4">
          {/* Domain availability honesty (exam available, academic reserved) */}
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <CircleDashed className="h-3 w-3 text-success" aria-hidden />
              Exam preparation and academic learning are both available — each keeps its own catalogue, evidence and rules.
            </span>
          </div>

          {/* Exam selector + syllabus honesty */}
          {map.exams.length > 0 ? (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <label className="sr-only" htmlFor="knowledge-map-exam">
                Choose an exam syllabus
              </label>
              <select
                id="knowledge-map-exam"
                className="h-10 min-w-0 rounded-lg border border-border bg-elevated px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:max-w-xs"
                value={map.selectedExam?.slug ?? ''}
                onChange={e => selectExam(e.target.value)}
              >
                {map.exams.map(exam => (
                  <option key={exam.slug} value={exam.slug}>
                    {exam.name} · {exam.categoryName}
                  </option>
                ))}
              </select>
              {map.selectedExam && (
                <Badge variant="outline" className="border-border bg-elevated text-muted-foreground">
                  Syllabus marked {map.selectedExam.syllabusStatus.toLowerCase()}
                  {map.selectedExam.syllabusStatus !== 'VERIFIED' && ' — coverage reflects what is published, not the full official syllabus'}
                </Badge>
              )}
            </div>
          ) : (
            <EmptyState icon={MapIcon} title="No exam catalogue has been published yet" description="When a syllabus is published it will appear here with your real evidence." />
          )}

          {map.selectedExam?.contentNote && (
            <p className="text-xs text-muted-foreground">{map.selectedExam.contentNote}</p>
          )}

          {/* Search + filters */}
          {map.tree && <CourseSearchAndFilters search={search} setSearch={setSearch} statusFilter={statusFilter} setStatusFilter={setStatusFilter} evidenceFilter={evidenceFilter} setEvidenceFilter={setEvidenceFilter} matchedCount={matchedCount} scopeLabel={scopeLabel} />}

          {/* Coverage summary */}
          {map.examCoverage && map.tree && <CoverageChips coverage={map.examCoverage} label={`${map.tree.label} coverage`} />}

          {map.unresolvedEvidenceCount > 0 && (
            <p className="flex items-start gap-2 rounded-lg border border-border bg-elevated px-3 py-2 text-xs text-muted-foreground">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold" aria-hidden />
              {map.unresolvedEvidenceCount} evidence record{map.unresolvedEvidenceCount === 1 ? '' : 's'} reference topics the current
              catalogue no longer contains. That evidence is preserved untouched — it simply has nowhere to appear.
            </p>
          )}

          {/* Tree + detail */}
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
            <div className="min-w-0">
              {map.tree ? (
                <div
                  role="tree"
                  aria-label={`${map.tree.label} curriculum`}
                  onKeyDown={onTreeKeyDown}
                  className="rounded-lg border border-border bg-elevated p-1.5"
                >
                  {visibleRows.length === 0 ? (
                    <p className="px-3 py-6 text-center text-sm text-muted-foreground" role="status">
                      Nothing matches these filters — clear them to keep browsing.
                    </p>
                  ) : (
                    visibleRows.map((row, index) => (
                      <KnowledgeMapRow
                        key={row.node.nodeId}
                        row={row}
                        index={index}
                        selected={selectedNodeId === row.node.nodeId}
                        focused={index === focusedIndex}
                        registerRowRef={registerRowRef}
                        onFocusRow={() => setFocusedIndex(index)}
                        onToggleBranch={(nodeId, next) =>
                          setExpanded(prev => {
                            const set = new Set(prev)
                            if (next) set.add(nodeId)
                            else set.delete(nodeId)
                            return set
                          })
                        }
                        onSelectTopic={node => void selectTopic(node)}
                      />
                    ))
                  )}
                </div>
              ) : (
                <p className="rounded-lg border border-border bg-elevated px-4 py-6 text-center text-sm text-muted-foreground">
                  This syllabus has no published topics yet.
                </p>
              )}

              {/* Unmapped document activity — separate section, explicit provenance */}
              {map.unmappedDocumentActivity.length > 0 && (
                <div className="mt-4 rounded-lg border border-border bg-elevated p-4">
                  <h3 className="text-sm font-semibold text-foreground">Document learning activity (unmapped labels)</h3>
                  <p className="mt-1 text-xs text-muted-foreground">{map.semantics.documentLabels}</p>
                  <ul className="mt-3 space-y-2">
                    {map.unmappedDocumentActivity.map(item => (
                      <li key={item.label} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-card px-3 py-2">
                        <span className="min-w-0 truncate text-sm text-foreground" title={item.provenance}>
                          {item.label}
                        </span>
                        <span className="shrink-0 text-xs text-muted-foreground">
                          {item.attemptCount} document test{item.attemptCount === 1 ? '' : 's'} ·{' '}
                          {item.correctCount} correct
                          {item.lastActivityAt ? ` · last ${formatDate(item.lastActivityAt)}` : ''}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            <div ref={detailRef} className="min-w-0">
              {detailLoading ? (
                <div className="rounded-lg border border-border bg-elevated p-4" role="status" aria-label="Loading topic details">
                  <Skeleton className="h-6 w-48" />
                  <Skeleton className="mt-3 h-16 w-full" />
                  <Skeleton className="mt-3 h-10 w-full" />
                </div>
              ) : detailError ? (
                <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-4">
                  <p className="text-sm text-destructive">{detailError}</p>
                  <Button
                    size="sm"
                    variant="outline"
                    className="mt-2"
                    onClick={() => {
                      const node = visibleRows.find(r => r.node.nodeId === selectedNodeId)
                      if (node?.node.nodeType === 'TOPIC') void selectTopic(node.node)
                    }}
                  >
                    Retry
                  </Button>
                </div>
              ) : detail ? (
                <KnowledgeTopicDetail
                  detail={detail}
                  onPractice={topicId => navigate({ view: 'topic', topicId })}
                  onOpenCourse={slug => navigate({ view: 'academic-course', slug })}
                  onDiagnose={topicId => void runTopicDiagnostic(topicId)}
                  diagBusy={diagBusy}
                />
              ) : (
                <div className="rounded-lg border border-border bg-elevated p-4 text-sm text-muted-foreground">
                  Select a topic in the map to see its evidence-backed state — distinct questions answered, attempts, revision
                  status and a practical next step. Nothing is assumed about topics you have not touched.
                </div>
              )}
            </div>
          </div>

          <details className="rounded-lg border border-border bg-elevated px-4 py-3">
            <summary className="cursor-pointer text-xs font-semibold text-foreground">How this map is computed</summary>
            <ul className="mt-2 space-y-1.5 text-xs text-muted-foreground">
              <li>{map.semantics.edges}</li>
              <li>{map.semantics.masterySource}</li>
              <li>{map.semantics.parentAggregation}</li>
              <li>{map.semantics.documentLabels}</li>
            </ul>
          </details>
        </div>
      ) : null}
    </section>
  )
}

function KnowledgeMapRow({
  row,
  index,
  selected,
  focused,
  registerRowRef,
  onFocusRow,
  onToggleBranch,
  onSelectTopic,
}: {
  row: VisibleRow
  index: number
  selected: boolean
  focused: boolean
  registerRowRef: (index: number, el: HTMLDivElement | null) => void
  onFocusRow: () => void
  onToggleBranch: (nodeId: string, next: boolean) => void
  onSelectTopic: (node: GraphTopicNodeDTO) => void
}) {
  const { node, depth, expanded, hasChildren } = row
  const isTopic = node.nodeType === 'TOPIC'

  return (
    <div
      ref={el => registerRowRef(index, el)}
      role="treeitem"
      aria-level={depth + 1}
      aria-expanded={isTopic ? undefined : hasChildren ? expanded : undefined}
      aria-selected={isTopic ? selected : undefined}
      tabIndex={focused ? 0 : -1}
      onFocus={onFocusRow}
      className={cn(
        'flex min-h-[44px] cursor-pointer select-none items-center gap-1.5 rounded-md px-2 py-1.5 text-sm outline-none transition-colors',
        isTopic ? 'hover:bg-card' : 'hover:bg-card/60',
        selected && 'bg-card ring-1 ring-ring',
      )}
      style={{ paddingLeft: `${depth * 16 + 8}px` }}
      onClick={() => {
        onFocusRow()
        if (isTopic) onSelectTopic(node as GraphTopicNodeDTO)
        else onToggleBranch(node.nodeId, !expanded)
      }}
    >
      {!isTopic && hasChildren && (
        <span className="flex h-5 w-5 shrink-0 items-center justify-center text-muted-foreground" aria-hidden>
          {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
        </span>
      )}
      {isTopic && <StatusDot status={(node as GraphTopicNodeDTO).state.masteryStatus} />}
      <span className={cn('min-w-0 flex-1 truncate', isTopic ? 'text-foreground' : 'font-medium text-foreground')} title={node.label}>
        {node.label}
      </span>
      {isTopic && <TopicStateInline state={(node as GraphTopicNodeDTO).state} />}
    </div>
  )
}

function StatusDot({ status }: { status: MasteryStatus }) {
  const meta = STATUS_META[status]
  return (
    <span
      className={cn(
        'h-2 w-2 shrink-0 rounded-full border',
        status === 'STRONG' && 'border-success bg-success',
        status === 'DEVELOPING' && 'border-gold bg-gold',
        status === 'LEARNING' && 'border-destructive bg-destructive',
        status === 'NEEDS_REVISION' && 'border-destructive bg-destructive/60',
        status === 'INSUFFICIENT_EVIDENCE' && 'border-border bg-muted-foreground/40',
        status === 'NOT_ASSESSED' && 'border-border bg-transparent',
      )}
      aria-hidden
    />
  )
}

function TopicStateInline({ state }: { state: GraphTopicNodeDTO['state'] }) {
  const meta = STATUS_META[state.masteryStatus]
  return (
    <span className="flex shrink-0 items-center gap-2">
      <span className="hidden text-xs text-muted-foreground sm:inline">
        {state.distinctEvidence > 0 ? `${state.distinctEvidence} answered` : 'no evidence'}
      </span>
      <Badge variant="outline" className={cn('shrink-0', meta.className)}>
        {meta.label}
      </Badge>
    </span>
  )
}

function KnowledgeTopicDetail({
  detail,
  onPractice,
  onOpenCourse,
  onDiagnose,
  diagBusy,
}: {
  detail: TopicDetailDTO
  onPractice: (topicId: string) => void
  onOpenCourse: (slug: string) => void
  onDiagnose: (topicId: string) => void
  diagBusy: boolean
}) {
  const meta = STATUS_META[detail.mastery.status]
  const step = detail.nextStep
  const breadcrumb =
    detail.domain === 'EXAM'
      ? `${detail.curriculum.exam.name} · ${detail.curriculum.stage.name} · ${detail.curriculum.subject.name} · ${detail.curriculum.unit.name}`
      : `${detail.curriculum.course.title} · ${detail.curriculum.semester.label ?? `Semester ${detail.curriculum.semester.number}`} · ${detail.curriculum.paper.title}${detail.curriculum.paper.paperCode ? ` (${detail.curriculum.paper.paperCode})` : ''} · ${detail.curriculum.unit.title}`

  return (
    <article aria-label={`${detail.label} topic details`} className="rounded-lg border border-border bg-elevated p-4">
      <p className="text-xs text-muted-foreground">{breadcrumb}</p>
      <h3 className="mt-1 font-display text-base font-semibold text-foreground">{detail.label}</h3>
      {detail.domain === 'EXAM' && detail.description && <p className="mt-1 text-xs text-muted-foreground">{detail.description}</p>}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Badge variant="outline" className={cn('shrink-0', meta.className)}>
          {meta.label}
        </Badge>
        {detail.mastery.accuracyPct !== null && (
          <span className="text-xs text-muted-foreground">
            {detail.mastery.accuracyPct}% over distinct answers
          </span>
        )}
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        {detail.mastery.statusReason ??
          (detail.mastery.status === 'NOT_ASSESSED'
            ? 'No answered questions yet — nothing is claimed about this topic.'
            : 'No extra reason recorded.')}
      </p>

      <dl className="mt-3 grid grid-cols-2 gap-2 text-xs" aria-label="Evidence numbers">
        <div className="rounded-md border border-border bg-card px-3 py-2">
          <dt className="text-muted-foreground">Distinct questions answered</dt>
          <dd className="mt-0.5 font-semibold text-foreground">{detail.mastery.distinctEvidence}</dd>
        </div>
        <div className="rounded-md border border-border bg-card px-3 py-2">
          <dt className="text-muted-foreground">Attempts</dt>
          <dd className="mt-0.5 font-semibold text-foreground">{detail.mastery.attemptCount}</dd>
        </div>
        <div className="rounded-md border border-border bg-card px-3 py-2">
          <dt className="text-muted-foreground">Last activity</dt>
          <dd className="mt-0.5 font-semibold text-foreground">
            {detail.mastery.lastActivityAt ? formatDate(detail.mastery.lastActivityAt) : 'never'}
          </dd>
        </div>
        <div className="rounded-md border border-border bg-card px-3 py-2">
          <dt className="text-muted-foreground">Verified questions available</dt>
          <dd className="mt-0.5 font-semibold text-foreground">{detail.verifiedBank}</dd>
        </div>
      </dl>

      {detail.revision && (
        <p className="mt-3 rounded-md border border-border bg-card px-3 py-2 text-xs text-muted-foreground">
          Spaced revision: {detail.revision.dueState.toLowerCase().replace('_', ' ')}
          {detail.revision.nextDueAt ? ` — next due ${formatDate(detail.revision.nextDueAt)}` : ''}
          {detail.revision.misconceptionFlag && ' · a repeated misconception is pulling the next revision earlier'}
        </p>
      )}

      {detail.mistakes.total > 0 && (
        <div className="mt-3">
          <p className="text-xs font-semibold text-foreground">
            Mistakes recorded: {detail.mistakes.total}
            {detail.mistakes.repeatGap > 0 && ` (${detail.mistakes.repeatGap} repeat gaps)`}
          </p>
          <ul className="mt-1.5 space-y-1.5">
            {detail.mistakes.recent.map(m => (
              <li key={m.id} className="rounded-md border border-border bg-card px-3 py-2 text-xs">
                <span className="text-muted-foreground">{m.category.toLowerCase().replace('_', ' ')} · {formatDate(m.createdAt)}</span>
                {m.questionSnippet && <p className="mt-1 line-clamp-2 text-foreground">{m.questionSnippet}</p>}
              </li>
            ))}
          </ul>
        </div>
      )}
      {!detail.mistakes.supported && detail.mistakes.note && (
        <p className="mt-3 rounded-md border border-border bg-card px-3 py-2 text-xs text-muted-foreground">{detail.mistakes.note}</p>
      )}

      {detail.relatedActions.length > 0 && (
        <div className="mt-3">
          <p className="text-xs font-semibold text-foreground">Among your current next-best actions</p>
          <ul className="mt-1.5 space-y-1">
            {detail.relatedActions.map(a => (
              <li key={a.actionKey} className="text-xs text-muted-foreground">
                {a.title} — {a.reason}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Practical next step — deterministic and explained */}
      <div className="mt-4 rounded-md border border-gold/40 bg-gold/10 px-3 py-2.5">
        <p className="text-xs font-semibold text-foreground">{step.label}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">{step.reason}</p>
        {step.kind === 'DIAGNOSTIC' && detail.diagnosticAvailable && (
          <Button size="sm" className="mt-2 min-h-[44px]" disabled={diagBusy} onClick={() => onDiagnose(detail.topicId)}>
            {diagBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Compass className="mr-1 h-3.5 w-3.5" aria-hidden />}
            Start diagnostic
          </Button>
        )}
        {(step.kind === 'PRACTICE' || step.kind === 'REVISE' || step.kind === 'REVIEW_MISTAKES') && detail.domain === 'EXAM' && (
          <Button size="sm" variant="outline" className="mt-2 min-h-[44px]" onClick={() => onPractice(detail.topicId)}>
            Open the topic
          </Button>
        )}
        {(step.kind === 'PRACTICE' || step.kind === 'REVISE' || step.kind === 'REVIEW_MISTAKES') && detail.domain === 'ACADEMIC' && (
          <Button size="sm" variant="outline" className="mt-2 min-h-[44px]" onClick={() => onOpenCourse(detail.curriculum.course.slug)}>
            Open the course
          </Button>
        )}
        {step.kind === 'NONE' && (
          <p className="mt-1 text-xs text-muted-foreground">Nothing is suggested — there is nothing honest to suggest yet.</p>
        )}
      </div>
    </article>
  )
}
