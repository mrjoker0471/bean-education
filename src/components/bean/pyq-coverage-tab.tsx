'use client'

// ─── Coverage workspace tab (EXAM-CONTENT-1) ─────────────────────────────────
// Curator-facing aggregate view of what the question bank actually contains.
// All data comes from GET /api/pyq/coverage (server-side PYQ_CURATOR/ADMIN
// guard — this UI mirrors the gate, it never replaces it). Responses are
// aggregate-only: no question text, options or answer keys exist here.
//
// Honesty rules:
//   • Counts come straight from the database — nothing is estimated.
//   • An empty catalogue renders an honest empty state, never a fake number.
//   • Topic eligibility mirrors the real practice contract (VERIFIED-only,
//     minimum 4 questions — the /api/tests/start threshold), so "cannot start
//     practice" rows are exact, not optimistic.
//   • "Ready for practice" always means the student-facing eligibility today,
//     independent of the curator's source/status filter (which scopes counts).

import { useEffect, useMemo, useState } from 'react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/bean/empty-state'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import {
  ArrowLeft,
  BarChart3,
  CheckCircle2,
  Database,
  FileQuestion,
  Landmark,
  Layers,
  ListFilter,
  Loader2,
  Lock,
} from 'lucide-react'
import type {
  CoverageCountsDTO,
  CoverageExamDetailDTO,
  CoverageOverviewResponse,
  CoverageTopicRowDTO,
} from '@/lib/types'

export type StudioTab = 'import' | 'review' | 'candidates' | 'coverage' | 'history' | 'academic'

type SourceFilter = '' | 'ORIGINAL' | 'PYQ_VERIFIED' | 'PYQ_UNVERIFIED'
type StatusFilter = '' | 'VERIFIED' | 'UNVERIFIED' | 'REJECTED'

const PAGE_SIZE = 25

const SOURCE_LABELS: Record<Exclude<SourceFilter, ''>, string> = {
  ORIGINAL: 'Original',
  PYQ_VERIFIED: 'Verified PYQ',
  PYQ_UNVERIFIED: 'Unverified PYQ',
}

const STATUS_LABELS: Record<Exclude<StatusFilter, ''>, string> = {
  VERIFIED: 'Verified',
  UNVERIFIED: 'Unverified',
  REJECTED: 'Rejected',
}

function Chip({
  active,
  label,
  onClick,
}: {
  active: boolean
  label: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
        active
          ? 'border-gold/50 bg-gold/15 text-gold'
          : 'border-border text-muted-foreground hover:border-gold/30 hover:text-foreground',
      )}
    >
      {label}
    </button>
  )
}

function eligibilityMeta(eligibility: CoverageTopicRowDTO['eligibility'], eligible: number): { label: string; className: string; icon: React.ReactNode } {
  if (eligibility === 'READY') {
    return { label: 'Ready for practice', className: 'border-success/40 text-success bg-success/10', icon: <CheckCircle2 className="h-3 w-3" /> }
  }
  if (eligibility === 'INSUFFICIENT') {
    return { label: `${eligible}/4 verified — cannot start practice yet`, className: 'border-gold/40 text-gold bg-gold/10', icon: <Lock className="h-3 w-3" /> }
  }
  return { label: 'No verified questions', className: 'border-border text-muted-foreground bg-muted/30', icon: <Lock className="h-3 w-3" /> }
}

function MixBar({ counts }: { counts: CoverageCountsDTO }) {
  const total = counts.total
  if (total <= 0) {
    return <span className="text-xs text-muted-foreground">No questions</span>
  }
  const pct = (n: number) => Math.round((n / total) * 100)
  return (
    <div className="min-w-[120px]">
      <div className="flex h-2 w-full overflow-hidden rounded-full bg-muted">
        <div className="h-full bg-gold" style={{ width: `${pct(counts.original)}%` }} aria-hidden />
        <div className="h-full bg-success" style={{ width: `${pct(counts.pyqVerified)}%` }} aria-hidden />
        <div className="h-full bg-gold/40" style={{ width: `${pct(counts.pyqUnverified)}%` }} aria-hidden />
      </div>
      <p className="mt-1 text-[11px] text-muted-foreground">
        {counts.practiceEligible}/{total} practice-eligible · {counts.original} original · {counts.pyqVerified} verified PYQ · {counts.pyqUnverified} unverified PYQ
        {counts.rejected > 0 ? ` · ${counts.rejected} rejected` : ''}
      </p>
    </div>
  )
}

function StatCard({ icon, label, value, sub }: { icon: React.ReactNode; label: string; value: string | number; sub?: string }) {
  return (
    <div className="glass-soft rounded-xl border border-border p-4">
      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.15em] text-gold">
        {icon} {label}
      </div>
      <p className="mt-2 font-display text-2xl font-bold text-foreground">{value}</p>
      {sub ? <p className="mt-1 text-xs text-muted-foreground">{sub}</p> : null}
    </div>
  )
}

export function CoverageTab({ onNavigateTab }: { onNavigateTab: (tab: StudioTab) => void }) {
  const [examKey, setExamKey] = useState<string | null>(null)
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('')
  const [stageFilter, setStageFilter] = useState('')
  const [subjectFilter, setSubjectFilter] = useState('')
  const [offset, setOffset] = useState(0)
  const [overview, setOverview] = useState<CoverageOverviewResponse | null>(null)
  const [detail, setDetail] = useState<CoverageExamDetailDTO | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const clearScopeOnFilterChange = (apply: () => void) => {
    apply()
    setOffset(0)
    setStageFilter('')
    setSubjectFilter('')
  }

  useEffect(() => {
    let cancelled = false
    const run = async () => {
      setLoading(true)
      setError(null)
      try {
        const body = await api.pyqCoverage({
          exam: examKey ?? undefined,
          stage: stageFilter || undefined,
          subject: subjectFilter || undefined,
          source: sourceFilter || undefined,
          status: statusFilter || undefined,
          limit: PAGE_SIZE,
          offset,
        })
        if (cancelled) return
        if (body.view === 'overview') {
          setOverview(body)
          setDetail(null)
        } else {
          setDetail(body)
          setOverview(null)
        }
      } catch (err) {
        if (cancelled) return
        setError(err instanceof Error ? err.message : 'Could not load coverage data')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    void run()
    return () => {
      cancelled = true
    }
  }, [examKey, stageFilter, subjectFilter, sourceFilter, statusFilter, offset])

  const exams = overview?.exams
  const topicsPage = detail?.topicsPage
  const topicItems = useMemo(() => topicsPage?.items ?? [], [topicsPage])

  const pageStart = offset + 1
  const pageEnd = offset + (exams?.items.length ?? topicsPage?.items.length ?? 0)
  const totalRows = exams?.total ?? topicsPage?.total ?? 0
  const hasPrev = offset > 0
  const hasNext = pageEnd < totalRows

  const pager = (
    <div className="mt-4 flex items-center justify-between gap-3">
      <p className="text-xs text-muted-foreground">
        {totalRows > 0 ? `Showing ${pageStart}–${pageEnd} of ${totalRows}` : 'No rows'}
      </p>
      <div className="flex gap-2">
        <Button
          variant="outline"
          size="sm"
          className="border-border text-muted-foreground hover:bg-elevated"
          disabled={!hasPrev || loading}
          onClick={() => setOffset(o => Math.max(o - PAGE_SIZE, 0))}
        >
          Previous
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="border-border text-muted-foreground hover:bg-elevated"
          disabled={!hasNext || loading}
          onClick={() => setOffset(o => o + PAGE_SIZE)}
        >
          Next
        </Button>
      </div>
    </div>
  )

  const filterRow = (
    <div className="mt-4 space-y-2">
      <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.15em] text-muted-foreground">
        <ListFilter className="h-3.5 w-3.5" aria-hidden /> Question filters (scope the counts; topic eligibility always reflects what students can practice now)
      </p>
      <div role="group" aria-label="Question source and verification filters" className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-muted-foreground">Source:</span>
        <Chip active={sourceFilter === ''} label="All" onClick={() => clearScopeOnFilterChange(() => setSourceFilter(''))} />
        {(Object.keys(SOURCE_LABELS) as Exclude<SourceFilter, ''>[]).map(s => (
          <Chip key={s} active={sourceFilter === s} label={SOURCE_LABELS[s]} onClick={() => clearScopeOnFilterChange(() => setSourceFilter(s))} />
        ))}
        <span className="ml-3 text-xs text-muted-foreground">Verification:</span>
        <Chip active={statusFilter === ''} label="All" onClick={() => clearScopeOnFilterChange(() => setStatusFilter(''))} />
        {(Object.keys(STATUS_LABELS) as Exclude<StatusFilter, ''>[]).map(s => (
          <Chip key={s} active={statusFilter === s} label={STATUS_LABELS[s]} onClick={() => clearScopeOnFilterChange(() => setStatusFilter(s))} />
        ))}
      </div>
    </div>
  )

  if (loading && !overview && !detail) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center" role="status" aria-label="Loading coverage">
        <Loader2 className="h-6 w-6 animate-spin text-gold" />
      </div>
    )
  }

  if (error) {
    return (
      <Alert variant="destructive" className="mt-6">
        <AlertDescription>{error}</AlertDescription>
      </Alert>
    )
  }

  // ─── Exam drill-down ────────────────────────────────────────────────────────
  if (detail) {
    return (
      <section aria-label="Exam coverage detail" className="mt-6">
        <Button
          variant="outline"
          size="sm"
          className="border-border text-muted-foreground hover:bg-elevated"
          onClick={() => {
            setExamKey(null)
            setStageFilter('')
            setSubjectFilter('')
            setOffset(0)
          }}
        >
          <ArrowLeft className="mr-2 h-3.5 w-3.5" aria-hidden /> All exams
        </Button>

        <header className="mt-4">
          <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-gold">
            <Landmark className="h-3.5 w-3.5" aria-hidden /> {detail.exam.authority}
          </p>
          <h2 className="mt-1 font-display text-2xl font-bold text-foreground">{detail.exam.name}</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            {detail.exam.status} · {detail.topics.total} topics · {detail.summary.practiceEligible}/{detail.summary.total} questions practice-eligible
          </p>
        </header>

        {filterRow}

        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <StatCard icon={<CheckCircle2 className="h-3.5 w-3.5" />} label="Practice-ready topics" value={detail.topics.practiceReady} sub="≥4 verified questions — can start practice today" />
          <StatCard icon={<Lock className="h-3.5 w-3.5" />} label="Not enough yet" value={detail.topics.insufficient} sub="1–3 verified questions — below the practice threshold" />
          <StatCard icon={<Database className="h-3.5 w-3.5" />} label="No verified questions" value={detail.topics.noEligible} sub="empty or entirely unverified/rejected" />
        </div>

        {detail.stages.length > 0 && (
          <div className="mt-6">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Layers className="h-4 w-4 text-gold" aria-hidden /> Stages
            </h3>
            <div className="mt-2 overflow-x-auto rounded-xl border border-border">
              <table className="w-full min-w-[480px] text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/30 text-left text-xs uppercase tracking-wide text-muted-foreground">
                    <th className="px-3 py-2 font-medium">Stage</th>
                    <th className="px-3 py-2 font-medium">Topics</th>
                    <th className="px-3 py-2 font-medium">Questions (filtered)</th>
                    <th className="px-3 py-2 font-medium">Practice-eligible</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.stages.map(s => (
                    <tr key={s.id} className="border-b border-border/60 last:border-0">
                      <td className="px-3 py-2 text-foreground">{s.name}</td>
                      <td className="px-3 py-2 text-muted-foreground">{s.topics}</td>
                      <td className="px-3 py-2 text-muted-foreground">{s.counts.total}</td>
                      <td className="px-3 py-2 text-muted-foreground">{s.counts.practiceEligible}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {detail.subjects.length > 0 && (
          <div className="mt-6">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Layers className="h-4 w-4 text-gold" aria-hidden /> Subjects
            </h3>
            <div className="mt-2 overflow-x-auto rounded-xl border border-border">
              <table className="w-full min-w-[480px] text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/30 text-left text-xs uppercase tracking-wide text-muted-foreground">
                    <th className="px-3 py-2 font-medium">Subject</th>
                    <th className="px-3 py-2 font-medium">Topics</th>
                    <th className="px-3 py-2 font-medium">Questions (filtered)</th>
                    <th className="px-3 py-2 font-medium">Practice-eligible</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.subjects.map(su => (
                    <tr key={su.id} className="border-b border-border/60 last:border-0">
                      <td className="px-3 py-2 text-foreground">{su.name}</td>
                      <td className="px-3 py-2 text-muted-foreground">{su.topics}</td>
                      <td className="px-3 py-2 text-muted-foreground">{su.counts.total}</td>
                      <td className="px-3 py-2 text-muted-foreground">{su.counts.practiceEligible}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <div className="mt-6">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <FileQuestion className="h-4 w-4 text-gold" aria-hidden /> Topics
            <span className="text-xs font-normal text-muted-foreground">({topicsPage?.total ?? 0} in scope)</span>
          </h3>
          {topicItems.length === 0 ? (
            <div className="mt-3">
              <EmptyState
                icon={FileQuestion}
                title="No topics in this scope"
                description="The current stage/subject scope has no topics. Clear the filters or pick another exam."
              />
            </div>
          ) : (
            <div className="mt-2 overflow-x-auto rounded-xl border border-border">
              <table className="w-full min-w-[720px] text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/30 text-left text-xs uppercase tracking-wide text-muted-foreground">
                    <th className="px-3 py-2 font-medium">Topic</th>
                    <th className="px-3 py-2 font-medium">Path</th>
                    <th className="px-3 py-2 font-medium">Coverage</th>
                    <th className="px-3 py-2 font-medium">Practice status</th>
                  </tr>
                </thead>
                <tbody>
                  {topicItems.map(t => {
                    const meta = eligibilityMeta(t.eligibility, t.counts.practiceEligible)
                    return (
                      <tr key={t.id} className="border-b border-border/60 last:border-0">
                        <td className="px-3 py-2 font-medium text-foreground">{t.name}</td>
                        <td className="px-3 py-2 text-xs text-muted-foreground">
                          {t.stageName} › {t.subjectName} › {t.unitName}
                        </td>
                        <td className="px-3 py-2"><MixBar counts={t.counts} /></td>
                        <td className="px-3 py-2">
                          <span className={cn('inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium', meta.className)}>
                            {meta.icon} {meta.label}
                          </span>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
          {pager}
        </div>
      </section>
    )
  }

  // ─── Overview ───────────────────────────────────────────────────────────────
  if (!overview) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center" role="status" aria-label="Loading coverage">
        <Loader2 className="h-6 w-6 animate-spin text-gold" />
      </div>
    )
  }

  const { summary } = overview
  if (summary.catalog.exams === 0 && summary.questions.total === 0) {
    return (
      <div className="mt-6">
        <EmptyState
          icon={BarChart3}
          title="No exam catalogue or questions yet"
          description="The database contains no exams and no questions, so there is no coverage to report yet. Once the catalogue is seeded and content is imported or authored, this workspace shows the real verified coverage — counts only, never estimates."
          actionLabel="Go to import"
          onAction={() => onNavigateTab('import')}
        />
      </div>
    )
  }

  return (
    <section aria-label="Coverage overview" className="mt-6">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          icon={<Landmark className="h-3.5 w-3.5" />}
          label="Catalogue"
          value={summary.catalog.exams}
          sub={`${summary.catalog.stages} stages · ${summary.catalog.subjects} subjects · ${summary.catalog.units} units · ${summary.catalog.topics} topics`}
        />
        <StatCard
          icon={<CheckCircle2 className="h-3.5 w-3.5" />}
          label="Practice-eligible"
          value={summary.questions.practiceEligible}
          sub={`of ${summary.questions.total} questions (VERIFIED only)`}
        />
        <StatCard
          icon={<Database className="h-3.5 w-3.5" />}
          label="Original vs PYQ"
          value={`${summary.questions.bySource.ORIGINAL} / ${summary.questions.bySource.PYQ_VERIFIED}`}
          sub={`original / verified historical PYQ · ${summary.questions.bySource.PYQ_UNVERIFIED} awaiting review`}
        />
        <StatCard
          icon={<Lock className="h-3.5 w-3.5" />}
          label="Topics blocked from practice"
          value={summary.topics.noEligible}
          sub={`${summary.topics.practiceReady} ready · ${summary.topics.insufficient} below the 4-question minimum · ${summary.topics.withoutQuestions} have no questions at all`}
        />
      </div>

      {filterRow}

      <div className="mt-6">
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <BarChart3 className="h-4 w-4 text-gold" aria-hidden /> Exam coverage
          </h3>
          <p className="text-xs text-muted-foreground">Open an exam for stage, subject and topic drill-down</p>
        </div>
        {exams && exams.items.length > 0 ? (
          <div className="mt-2 overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[760px] text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/30 text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="px-3 py-2 font-medium">Exam</th>
                  <th className="px-3 py-2 font-medium">Topics</th>
                  <th className="px-3 py-2 font-medium">Practice-ready topics</th>
                  <th className="px-3 py-2 font-medium">Question coverage</th>
                  <th className="px-3 py-2 font-medium" aria-label="Open exam details" />
                </tr>
              </thead>
              <tbody>
                {exams.items.map(e => (
                  <tr key={e.id} className="border-b border-border/60 last:border-0">
                    <td className="px-3 py-2">
                      <p className="font-medium text-foreground">{e.name}</p>
                      <p className="text-[11px] text-muted-foreground">{e.authority}</p>
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">{e.topics}</td>
                    <td className="px-3 py-2">
                      <span className={cn('inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium',
                        e.practiceReadyTopics > 0 ? 'border-success/40 text-success bg-success/10' : 'border-border text-muted-foreground bg-muted/30')}>
                        {e.practiceReadyTopics}
                      </span>
                    </td>
                    <td className="px-3 py-2"><MixBar counts={e.counts} /></td>
                    <td className="px-3 py-2 text-right">
                      <Button
                        variant="outline"
                        size="sm"
                        className="border-gold/40 text-gold hover:bg-gold/10"
                        onClick={() => {
                          setExamKey(e.id)
                          setOffset(0)
                          setStageFilter('')
                          setSubjectFilter('')
                        }}
                      >
                        Details
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="mt-3">
            <EmptyState
              icon={Landmark}
              title="No exams in the catalogue"
              description="Coverage needs a seeded exam catalogue. The PYQ import workflow also requires an existing examSlug — see the curator handbook."
              actionLabel="Go to import"
              onAction={() => onNavigateTab('import')}
            />
          </div>
        )}
        {exams && exams.items.length > 0 && pager}
      </div>
    </section>
  )
}
