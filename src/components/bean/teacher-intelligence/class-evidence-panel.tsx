'use client'

// ─── BEAN Teacher Intelligence Studio (TIS-1) — Class Learning Evidence tab ──
// Aggregate-first studio for ONE of the teacher's own classes. Every number
// shown here is a count, a distribution or an evidence-weighted ratio computed
// server-side over consented, claim-linked learner evidence. There is no
// per-learner row in any payload (structurally impossible — see
// src/lib/teacher-intelligence/dto.ts) and none is rendered here.
// Honest states: no classes, cohort below minimum, no evidence yet, load
// errors, trend-not-yet — each is explicit, never a fabricated zero.

import { useCallback, useEffect, useState } from 'react'
import { api } from '@/lib/api'
import type { MyClassDTO } from '@/lib/types'
import type {
  TisClassEvidencePayload,
  TisPlanItem,
  TisPriority,
  TisTopicAggregate,
} from '@/lib/teacher-intelligence/dto'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Loader2, BarChart3, Users, Activity, ClipboardList, LineChart, RefreshCw, Plus, CheckCircle2, Ban, ArrowUp, ArrowDown, Sparkles, Info } from 'lucide-react'

const BAND_LABELS: Array<{ key: keyof TisTopicAggregate['bands']; label: string; className: string }> = [
  { key: 'strong', label: 'STRONG', className: 'bg-emerald-600/15 text-emerald-700 dark:text-emerald-400' },
  { key: 'developing', label: 'DEVELOPING', className: 'bg-sky-600/15 text-sky-700 dark:text-sky-400' },
  { key: 'learning', label: 'LEARNING', className: 'bg-amber-600/15 text-amber-700 dark:text-amber-400' },
  { key: 'needsRevision', label: 'NEEDS_REVISION', className: 'bg-red-600/15 text-red-700 dark:text-red-400' },
  { key: 'insufficientEvidence', label: 'INSUFFICIENT_EVIDENCE', className: 'bg-muted text-muted-foreground' },
]

function Stat({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="rounded-lg border bg-elevated p-3" data-tis-stat={label}>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums" aria-label={`${label}: ${value}`}>
        {value}
      </p>
      {hint ? <p className="mt-1 text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  )
}

function BandDistribution({ bands, learners }: { bands: TisTopicAggregate['bands']; learners: number }) {
  return (
    <div className="flex flex-wrap gap-1.5" aria-label={`Band distribution over ${learners} learners`}>
      {BAND_LABELS.map(b => (
        <span key={b.key} className={`rounded px-1.5 py-0.5 text-xs font-medium tabular-nums ${b.className}`}>
          {b.label.replace('_', ' ')} {bands[b.key]}
        </span>
      ))}
    </div>
  )
}

export function TeacherClassEvidencePanel() {
  const [classes, setClasses] = useState<MyClassDTO[] | null>(null)
  const [classesError, setClassesError] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState('')
  const [payload, setPayload] = useState<TisClassEvidencePayload | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [planBusy, setPlanBusy] = useState(false)

  useEffect(() => {
    let alive = true
    api
      .teachMyClasses()
      .then(res => {
        if (!alive) return
        setClasses(res.classes)
        const first = res.classes.find(c => c.status === 'COMPLETED') ?? res.classes[0]
        if (first) setSelectedId(first.id)
      })
      .catch((err: Error) => {
        if (alive) setClassesError(err.message || 'Could not load your classes.')
      })
    return () => {
      alive = false
    }
  }, [])

  const loadEvidence = useCallback(async (classId: string) => {
    if (!classId) return
    setLoading(true)
    setError(null)
    try {
      const data = await api.tisClassEvidence(classId)
      setPayload(data)
    } catch (err) {
      setPayload(null)
      setError(err instanceof Error ? err.message : 'Class evidence could not be loaded.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (selectedId) void loadEvidence(selectedId)
  }, [selectedId, loadEvidence])

  const planAction = useCallback(
    async (body: Record<string, unknown>) => {
      if (!payload) return
      setPlanBusy(true)
      try {
        await api.tisPlanAction(body)
        // Re-fetch the whole payload after ANY successful mutation: the
        // priority list is re-computed server-side against the updated plan
        // (planned/dismissed topics leave the suggestions immediately), so a
        // stale list would let the next Add click target an already-planned
        // topic. Everything the teacher sees stays consistent.
        const fresh = await api.tisClassEvidence(payload.class.id)
        setPayload(fresh)
        setError(null)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'The plan could not be updated.')
      } finally {
        setPlanBusy(false)
      }
    },
    [payload],
  )

  const reorder = useCallback(
    async (item: TisPlanItem, direction: 'up' | 'down') => {
      if (!payload) return
      const planned = payload.plan.items.filter(i => i.status === 'PLANNED').sort((a, b) => a.position - b.position)
      const idx = planned.findIndex(i => i.id === item.id)
      const swapWith = direction === 'up' ? planned[idx - 1] : planned[idx + 1]
      if (!swapWith) return
      const reordered = planned.map(i => ({ id: i.id, position: i.position }))
      const a = reordered.find(i => i.id === item.id)
      const b = reordered.find(i => i.id === swapWith.id)
      if (a && b) {
        const tmp = a.position
        a.position = b.position
        b.position = tmp
      }
      await planAction({ action: 'REORDER', classSessionId: payload.class.id, items: reordered })
    },
    [payload, planAction],
  )

  if (classesError) {
    return (
      <EmptyBlock
        icon={<RefreshCw className="h-6 w-6" aria-hidden="true" />}
        title="Could not load your classes"
        description={classesError}
      />
    )
  }
  if (classes === null) {
    return (
      <div className="flex items-center gap-2 p-6 text-muted-foreground" role="status" aria-label="Loading your classes">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Loading your classes…
      </div>
    )
  }
  if (classes.length === 0) {
    return (
      <EmptyBlock
        icon={<BarChart3 className="h-6 w-6" aria-hidden="true" />}
        title="No classes yet"
        description="Create and publish a class first — once learners book it and enable evidence contribution, aggregate class insights appear here."
      />
    )
  }

  const cohort = payload?.cohort

  return (
    <div className="space-y-4" data-testid="teacher-class-evidence-panel">
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <BarChart3 className="h-4 w-4" aria-hidden="true" /> Class Learning Evidence
          </CardTitle>
          <CardDescription>
            Aggregate, consent-gated evidence for one of your classes — what the real learning records say your class
            should practise next, and why.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <label className="text-sm font-medium" htmlFor="tis-class-select">
            Choose a class
          </label>
          <select
            id="tis-class-select"
            data-testid="tis-class-select"
            className="mt-1.5 min-h-[44px] w-full max-w-md rounded-md border bg-background px-3 text-sm"
            value={selectedId}
            onChange={e => setSelectedId(e.target.value)}
          >
            {classes.map(c => (
              <option key={c.id} value={c.id}>
                {c.title} — {c.subject} ({c.status})
              </option>
            ))}
          </select>
        </CardContent>
      </Card>

      {loading && (
        <div className="flex items-center gap-2 p-4 text-muted-foreground" role="status" aria-label="Loading class evidence">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Loading class evidence…
        </div>
      )}

      {error && !loading && (
        <Alert role="alert" variant="destructive" data-testid="tis-error">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {!loading && payload && (
        <>
          {/* Cohort + consent honesty — always shown, counts only. */}
          <Card data-testid="tis-cohort">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm flex items-center gap-2">
                <Users className="h-4 w-4" aria-hidden="true" /> Contributing cohort
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Stat label="Booked learners" value={cohort?.rosterCount ?? 0} />
                <Stat label="Enabled evidence contribution" value={cohort?.consentedLearners ?? 0} />
                <Stat label="With linked evidence" value={cohort?.learnersWithEvidence ?? 0} />
                <Stat label="Cohort minimum" value={cohort?.cohortMinimum ?? 3} hint="for topic detail" />
              </div>
              <p className="mt-3 text-xs text-muted-foreground">{payload.semantics.consentNote}</p>
              <p className="mt-1 text-xs text-muted-foreground">{payload.semantics.aggregateNote}</p>
              {cohort && !cohort.topicDetailAllowed && (
                <Alert className="mt-3" data-testid="tis-cohort-too-small">
                  <Info className="h-4 w-4" aria-hidden="true" />
                  <AlertDescription>
                    {payload.semantics.smallCohortNote} {cohort.learnersWithEvidence} of {cohort.consentedLearners}{' '}
                    enabled learner{cohort.consentedLearners === 1 ? '' : 's'} currently have linked evidence — topic
                    detail stays private until at least {cohort.cohortMinimum} do.
                  </AlertDescription>
                </Alert>
              )}
            </CardContent>
          </Card>

          {/* Participation and activity — shown separately from mastery (the
              six-way separation, enforced in the payload and here in labels). */}
          <div className="grid gap-4 md:grid-cols-2" data-testid="tis-participation-activity">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm">Participation (bookings &amp; attendance)</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <Stat label="Confirmed" value={payload.participation.confirmed} />
                  <Stat label="Attended" value={payload.participation.attended} />
                  <Stat label="No-show" value={payload.participation.noShow} />
                  <Stat label="Cancelled" value={payload.participation.cancelled} />
                  <Stat label="Attendance marked" value={payload.participation.attendanceMarked} />
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm flex items-center gap-2">
                  <Activity className="h-4 w-4" aria-hidden="true" /> Activity (submitted attempts)
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <Stat label={`Active learners (last ${payload.activity.windowDays}d)`} value={payload.activity.activeLearnersInWindow} />
                  <Stat label={`Attempts (last ${payload.activity.windowDays}d)`} value={payload.activity.submittedAttemptsInWindow} />
                  <Stat label="Attempts (all time)" value={payload.activity.submittedAttemptsTotal} />
                </div>
                <p className="mt-3 text-xs text-muted-foreground">{payload.semantics.distinctionNote}</p>
              </CardContent>
            </Card>
          </div>

          {/* Evidence coverage — only above the cohort minimum. */}
          {payload.coverage && (
            <Card data-testid="tis-coverage">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm">Evidence coverage (contributing learners)</CardTitle>
                <CardDescription>
                  Topics come from the learners&rsquo; real evidence — never guessed from the class title.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <Stat label="Topics with evidence" value={payload.coverage.topicsWithEvidence} />
                  <Stat label="Topics still insufficient" value={payload.coverage.topicsWithInsufficientEvidence} hint="below the 5-question minimum" />
                  <Stat label="Distinct answers (total)" value={payload.coverage.totalDistinctEvidence} />
                  <Stat
                    label="Weighted accuracy"
                    value={payload.coverage.weightedAccuracyPct === null ? '—' : `${payload.coverage.weightedAccuracyPct}%`}
                    hint="Σ correct ÷ Σ distinct — never averaged"
                  />
                </div>
                <div className="mt-3">
                  <BandDistribution bands={payload.coverage.bands} learners={payload.cohort.learnersWithEvidence} />
                </div>
                <p className="mt-3 text-xs text-muted-foreground">{payload.semantics.masterySourceNote}</p>
                <p className="mt-1 text-xs text-muted-foreground">{payload.semantics.weightedAccuracyNote}</p>
              </CardContent>
            </Card>
          )}

          {/* Topics — band distributions per topic. */}
          {payload.topics.length > 0 && (
            <Card data-testid="tis-topics">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm">Concepts your class has evidence for</CardTitle>
                <CardDescription>Band counts per concept across contributing learners.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {payload.topics.map(t => (
                  <div key={`${t.domain}:${t.refId}`} className="rounded-lg border p-3" data-testid="tis-topic-row">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-medium">{t.label}</p>
                      <Badge variant="outline" className="text-xs">
                        {t.domain}
                      </Badge>
                    </div>
                    <div className="mt-2">
                      <BandDistribution bands={t.bands} learners={t.learnersWithEvidence} />
                    </div>
                    <p className="mt-2 text-xs text-muted-foreground">
                      {t.learnersWithEvidence} learner{t.learnersWithEvidence === 1 ? '' : 's'} · {t.distinctEvidence}{' '}
                      distinct answers · weighted accuracy{' '}
                      {t.weightedAccuracyPct === null ? 'not yet meaningful' : `${t.weightedAccuracyPct}%`}
                      {t.domain === 'EXAM' && t.verifiedBank !== null ? ` · verified bank ${t.verifiedBank} questions` : ''}
                    </p>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          {/* Explainable reteaching priorities. */}
          {payload.priorities.length > 0 && (
            <Card data-testid="tis-priorities">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm flex items-center gap-2">
                  <Sparkles className="h-4 w-4" aria-hidden="true" /> Reteaching priorities
                </CardTitle>
                <CardDescription>
                  Deterministic ranking from the real numbers — every reason cites its evidence. No AI scores.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {payload.priorities.map((p: TisPriority) => (
                  <div key={`${p.domain}:${p.refId}`} className="rounded-lg border p-3" data-testid="tis-priority-row">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-medium">{p.label}</p>
                        <ul className="mt-1.5 space-y-1">
                          {p.reasons.map((r, i) => (
                            <li key={i} className="text-xs text-muted-foreground">
                              — {r}
                            </li>
                          ))}
                        </ul>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        className="min-h-[44px] shrink-0"
                        disabled={planBusy || payload.plan.items.length >= payload.plan.maxItems}
                        aria-label={`Add ${p.label} to the class plan`}
                        onClick={() =>
                          void planAction({
                            action: 'ADD',
                            classSessionId: payload.class.id,
                            domain: p.domain,
                            topicRefId: p.refId,
                          })
                        }
                      >
                        <Plus className="mr-1 h-4 w-4" aria-hidden="true" /> Add to plan
                      </Button>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          {/* Simulation Universe outcomes — aggregate decision-quality only. */}
          {payload.simulations.length > 0 && (
            <Card data-testid="tis-simulations">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm">Simulation Universe outcomes (contributing learners)</CardTitle>
                <CardDescription>Decision-quality aggregates from completed scenario runs.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {payload.simulations.map(s => (
                  <div key={`${s.scenarioId}:${s.scenarioVersion}`} className="rounded-lg border p-3" data-testid="tis-simulation-row">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-medium">{s.title}</p>
                      <Badge variant="outline" className="text-xs">
                        {s.runsCompleted} completed run{s.runsCompleted === 1 ? '' : 's'} · {s.learnersInvolved} learner
                        {s.learnersInvolved === 1 ? '' : 's'}
                      </Badge>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {(['MODEL', 'ACCEPTABLE', 'POOR', 'SKIPPED'] as const).map(tier => (
                        <span key={tier} className="rounded bg-muted px-1.5 py-0.5 text-xs font-medium tabular-nums">
                          {tier} {s.tierCounts[tier]}
                        </span>
                      ))}
                    </div>
                    {s.alignments.length > 0 && (
                      <p className="mt-2 text-xs text-muted-foreground">
                        Aligned to:{' '}
                        {s.alignments
                          .map(a => (a.resolved && a.label ? a.label : 'an unresolved catalogue node (honest absence)'))
                          .join('; ')}
                      </p>
                    )}
                  </div>
                ))}
                <p className="text-xs text-muted-foreground">{payload.semantics.simulationNote}</p>
                <p className="text-xs text-muted-foreground">{payload.semantics.unprovenNote}</p>
              </CardContent>
            </Card>
          )}

          {/* Trend — honest until snapshots accumulate. */}
          <Card data-testid="tis-trend">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm flex items-center gap-2">
                <LineChart className="h-4 w-4" aria-hidden="true" /> Learning trend over time
              </CardTitle>
            </CardHeader>
            <CardContent>
              {payload.trend.trendAvailable ? (
                <ul className="space-y-2" aria-label="Daily snapshots">
                  {payload.trend.points.map(pt => (
                    <li key={pt.dayKey} className="flex flex-wrap items-center justify-between gap-2 rounded border px-3 py-2 text-sm">
                      <span className="tabular-nums">{pt.dayKey}</span>
                      <span className="text-xs text-muted-foreground tabular-nums">
                        weighted accuracy {pt.weightedAccuracyPct === null ? '—' : `${pt.weightedAccuracyPct}%`} ·{' '}
                        {pt.topicsWithEvidence} topics · {pt.totalDistinctEvidence} distinct answers · strong{' '}
                        {pt.bands.strong} · needs revision {pt.bands.needsRevision}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground" data-testid="tis-trend-empty">
                  {payload.trend.note}
                  {payload.trend.points.length === 1
                    ? ` One snapshot exists (${payload.trend.points[0].dayKey}) — open this tab again on a later day to start the trend.`
                    : ''}
                </p>
              )}
            </CardContent>
          </Card>

          {/* Teacher-owned plan with controlled dismissals. */}
          <Card data-testid="tis-plan">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm flex items-center gap-2">
                <ClipboardList className="h-4 w-4" aria-hidden="true" /> Reteach plan ({payload.plan.items.length}/
                {payload.plan.maxItems})
              </CardTitle>
              <CardDescription>
                Topics enter only from the priority list. Completing or dismissing keeps history — nothing is erased.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {payload.plan.items.length === 0 ? (
                <p className="text-sm text-muted-foreground">No planned topics yet — add one from the priorities above.</p>
              ) : (
                <ul className="space-y-2">
                  {payload.plan.items
                    .slice()
                    .sort((a, b) => a.position - b.position)
                    .map(item => (
                      <li key={item.id} className="rounded-lg border p-3" data-testid="tis-plan-row">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <p className="text-sm font-medium">
                              {item.position}. {item.topicLabel}{' '}
                              <Badge
                                variant="outline"
                                className={
                                  item.status === 'PLANNED'
                                    ? 'ml-1 text-xs'
                                    : item.status === 'COMPLETED'
                                      ? 'ml-1 text-xs bg-emerald-600/15 text-emerald-700 dark:text-emerald-400'
                                      : 'ml-1 text-xs bg-muted text-muted-foreground'
                                }
                              >
                                {item.status}
                              </Badge>
                            </p>
                            {item.note ? <p className="mt-1 text-xs text-muted-foreground">Note: {item.note}</p> : null}
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {item.status === 'PLANNED' && (
                              <>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="min-h-[44px]"
                                  aria-label={`Move ${item.topicLabel} up`}
                                  disabled={planBusy}
                                  onClick={() => void reorder(item, 'up')}
                                >
                                  <ArrowUp className="h-4 w-4" aria-hidden="true" />
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="min-h-[44px]"
                                  aria-label={`Move ${item.topicLabel} down`}
                                  disabled={planBusy}
                                  onClick={() => void reorder(item, 'down')}
                                >
                                  <ArrowDown className="h-4 w-4" aria-hidden="true" />
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="min-h-[44px]"
                                  aria-label={`Mark ${item.topicLabel} completed`}
                                  disabled={planBusy}
                                  onClick={() => void planAction({ action: 'STATUS', itemId: item.id, status: 'COMPLETED' })}
                                >
                                  <CheckCircle2 className="mr-1 h-4 w-4" aria-hidden="true" /> Done
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="min-h-[44px]"
                                  aria-label={`Dismiss ${item.topicLabel} from suggestions`}
                                  disabled={planBusy}
                                  onClick={() => void planAction({ action: 'STATUS', itemId: item.id, status: 'DISMISSED' })}
                                >
                                  <Ban className="mr-1 h-4 w-4" aria-hidden="true" /> Dismiss
                                </Button>
                              </>
                            )}
                            {item.status !== 'PLANNED' && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="min-h-[44px]"
                                aria-label={`Re-plan ${item.topicLabel}`}
                                disabled={planBusy}
                                onClick={() => void planAction({ action: 'STATUS', itemId: item.id, status: 'PLANNED' })}
                              >
                                Re-plan
                              </Button>
                            )}
                          </div>
                        </div>
                      </li>
                    ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  )
}

function EmptyBlock({ icon, title, description }: { icon: React.ReactNode; title: string; description: string }) {
  return (
    <div className="rounded-lg border border-dashed p-8 text-center" data-testid="tis-empty">
      <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-muted">{icon}</div>
      <p className="text-sm font-medium">{title}</p>
      <p className="mx-auto mt-1 max-w-md text-xs text-muted-foreground">{description}</p>
    </div>
  )
}
