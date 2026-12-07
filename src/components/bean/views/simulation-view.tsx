'use client'

// ─── Simulation Universe — hub + scenario detail (SIMULATION-UNIVERSE-1) ───────
// Discovery and transparent detail for scenario-based practice. Honest states
// everywhere: loading, empty, error, unresolvable alignments. The assessment
// criteria are shown BEFORE a learner starts (transparent rubric), decision
// content never leaves owned runs, and every card carries the provenance label
// (BEAN-original practice content). No gamification, no mastery vocabulary.

import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { Separator } from '@/components/ui/separator'
import { EmptyState } from '@/components/bean/empty-state'
import { SectionHeading } from '@/components/bean/section-heading'
import { useAppStore } from '@/lib/store'
import { api } from '@/lib/api'
import { SIMULATION_SEMANTICS_NOTE } from '@/lib/simulation/dto'
import type {
  ScenarioDetailDTO,
  ScenarioRunListDTO,
  ScenarioRunSummaryDTO,
  ScenarioSummaryDTO,
} from '@/lib/simulation/dto'
import { cn } from '@/lib/utils'
import { formatDate } from '@/components/bean/format'
import {
  ArrowLeft,
  Clock3,
  FlaskConical,
  ListChecks,
  Loader2,
  MapPin,
  Play,
  RotateCcw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'

// ─── Shared pieces ──────────────────────────────────────────────────────────────

function DifficultyBadge({ difficulty }: { difficulty: 'FOUNDATIONAL' | 'APPLIED' }) {
  return (
    <Badge variant="outline" className="border-amber-500/40 text-amber-700 dark:text-amber-400">
      {difficulty === 'FOUNDATIONAL' ? 'Foundational' : 'Applied'}
    </Badge>
  )
}

function AlignmentChips({
  alignments,
}: {
  alignments: { domain: 'EXAM' | 'ACADEMIC'; nodeId: string; label: string | null; resolved: boolean; linkHref: string | null }[]
}) {
  if (alignments.length === 0) return null
  return (
    <div className="flex flex-wrap items-center gap-2" aria-label="Curriculum alignment">
      <MapPin className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
      {alignments.map(a =>
        a.resolved && a.label ? (
          <span
            key={a.nodeId}
            className="rounded-full border bg-secondary/50 px-3 py-1 text-xs font-medium text-secondary-foreground"
          >
            {a.label}
            <span className="sr-only"> ({a.domain === 'EXAM' ? 'exam curriculum' : 'academic curriculum'} alignment)</span>
          </span>
        ) : (
          <span
            key={a.nodeId}
            className="rounded-full border border-dashed px-3 py-1 text-xs text-muted-foreground"
          >
            Curriculum node not in this catalogue yet
          </span>
        ),
      )}
    </div>
  )
}

function ProvenanceNote({ note }: { note: string }) {
  return (
    <p className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
      <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
      <span>
        <span className="font-medium">BEAN original practice content.</span> {note}
      </span>
    </p>
  )
}

// ─── Hub (#/simulations) ────────────────────────────────────────────────────────

export function SimulationsView() {
  const guestId = useAppStore(s => s.guestId)
  const navigate = useAppStore(s => s.navigate)

  const [scenarios, setScenarios] = useState<ScenarioSummaryDTO[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [runs, setRuns] = useState<ScenarioRunListDTO | null>(null)
  const [runsError, setRunsError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        const data = await api.simulationsList()
        if (alive) {
          setScenarios(data.scenarios)
          setLoadError(null)
        }
      } catch {
        if (alive) setLoadError('The Simulation Universe could not be loaded right now. Please retry.')
      }
    })()
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    if (!guestId) return
    let cancelled = false
    api.simulationRuns(guestId)
      .then(data => {
        if (cancelled) return
        setRuns(data)
        setRunsError(null)
      })
      .catch(() => {
        if (!cancelled) setRunsError('Run history could not be loaded right now.')
      })
    return () => {
      cancelled = true
    }
  }, [guestId])

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-16 pt-6 sm:px-6" role="region" aria-label="Simulation Universe">
      <SectionHeading
        eyebrow="Simulation Universe"
        title="Practise decisions, not just answers"
        description="Structured, contextual scenarios on the same evidence model as your practice and diagnostics. You make consequential decisions, see the reasoning behind each assessment, and finish with an honest account of what the run demonstrated — and what it did not."
      />

      <Card className="mt-4 border-amber-500/30 bg-amber-50/60 dark:bg-amber-950/20">
        <CardContent className="flex items-start gap-3 p-4">
          <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden />
          <p className="text-sm leading-relaxed text-amber-900 dark:text-amber-200">{SIMULATION_SEMANTICS_NOTE}</p>
        </CardContent>
      </Card>

      {/* Scenario discovery */}
      <section className="mt-8" aria-labelledby="simulations-discovery-heading">
        <h2 id="simulations-discovery-heading" className="text-lg font-semibold">
          Scenarios
        </h2>
        {loadError ? (
          <div className="mt-3 rounded-lg border border-destructive/40 bg-destructive/5 p-4 text-sm text-destructive" role="alert">
            {loadError}
            <Button variant="outline" size="sm" className="ml-3" onClick={() => window.location.reload()}>
              Retry
            </Button>
          </div>
        ) : scenarios === null ? (
          <div className="mt-3 grid gap-4 sm:grid-cols-2" aria-busy="true" aria-live="polite">
            {[0, 1].map(i => (
              <Card key={i} className="p-6">
                <div className="h-4 w-1/3 animate-pulse rounded bg-muted" />
                <div className="mt-3 h-3 w-2/3 animate-pulse rounded bg-muted" />
                <div className="mt-2 h-3 w-full animate-pulse rounded bg-muted" />
                <div className="mt-2 h-3 w-5/6 animate-pulse rounded bg-muted" />
              </Card>
            ))}
            <span className="sr-only">Loading scenarios…</span>
          </div>
        ) : scenarios.length === 0 ? (
          <EmptyState
            icon={FlaskConical}
            title="No scenarios published yet"
            description="The first scenario set is being prepared. Check back soon."
          />
        ) : (
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            {scenarios.map(s => (
              <Card key={s.id} className="flex flex-col p-5">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-semibold">{s.title}</h3>
                  <DifficultyBadge difficulty={s.difficulty} />
                </div>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{s.summary}</p>
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1">
                    <Clock3 className="h-3.5 w-3.5" aria-hidden /> ~{s.estMinutes} min
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <ListChecks className="h-3.5 w-3.5" aria-hidden /> {s.decisionCount} decision{s.decisionCount === 1 ? '' : 's'}
                  </span>
                  <span>{s.criteriaLabels.join(' · ')}</span>
                </div>
                <div className="mt-3">
                  <AlignmentChips alignments={s.alignments} />
                </div>
                <div className="mt-auto pt-4">
                  <Button className="min-h-[44px] w-full sm:w-auto" onClick={() => navigate({ view: 'simulation', scenarioId: s.id })}>
                    Open scenario
                    <span className="sr-only"> — {s.title}</span>
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        )}
      </section>

      {/* Run history */}
      <section className="mt-10" aria-labelledby="simulations-runs-heading">
        <h2 id="simulations-runs-heading" className="text-lg font-semibold">
          Your runs
        </h2>
        {!guestId ? (
          <p className="mt-2 text-sm text-muted-foreground">Loading your learner session…</p>
        ) : runsError ? (
          <p className="mt-2 text-sm text-destructive" role="alert">
            {runsError}
          </p>
        ) : runs === null ? (
          <p className="mt-2 text-sm text-muted-foreground" aria-live="polite">
            Loading run history…
          </p>
        ) : runs.runs.length === 0 ? (
          <EmptyState
            icon={FlaskConical}
            title="No runs yet"
            description="Open a scenario above to begin your first run. Progress saves automatically, so you can leave and resume any time."
          />
        ) : (
          <ul className="mt-3 space-y-2">
            {runs.runs.map(r => (
              <li key={r.runId}>
                <Card className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{r.scenarioTitle}</span>
                      {r.status === 'IN_PROGRESS' && (
                        <Badge variant="outline" className="border-sky-600/40 text-sky-700 dark:text-sky-400">
                          In progress
                        </Badge>
                      )}
                      {r.status === 'COMPLETED' && (
                        <Badge variant="outline" className="border-emerald-600/40 text-emerald-700 dark:text-emerald-400">
                          Completed
                        </Badge>
                      )}
                      {r.status === 'ABANDONED' && <Badge variant="outline">Abandoned</Badge>}
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {r.recordedCount}/{r.decisionCount} decisions recorded · started {formatDate(r.startedAt)}
                      {r.completedAt ? ` · completed ${formatDate(r.completedAt)}` : ''}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {r.status === 'IN_PROGRESS' && (
                      <Button size="sm" className="min-h-[44px]" onClick={() => navigate({ view: 'simulation-run', runId: r.runId })}>
                        <RotateCcw className="mr-1 h-3.5 w-3.5" aria-hidden /> Resume
                      </Button>
                    )}
                    {r.status === 'COMPLETED' && (
                      <Button size="sm" variant="outline" className="min-h-[44px]" onClick={() => navigate({ view: 'simulation-run', runId: r.runId })}>
                        Review outcome
                      </Button>
                    )}
                  </div>
                </Card>
              </li>
            ))}
            {runs.truncated && (
              <li className="text-xs text-muted-foreground">Showing your 20 most recent runs — older runs remain in your history.</li>
            )}
          </ul>
        )}
      </section>
    </div>
  )
}

// ─── Detail (#/simulations/<scenarioId>) ────────────────────────────────────────

export function SimulationDetailView({ scenarioId }: { scenarioId: string }) {
  const guestId = useAppStore(s => s.guestId)
  const navigate = useAppStore(s => s.navigate)

  const [detail, setDetail] = useState<ScenarioDetailDTO | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [starting, setStarting] = useState(false)
  const [startError, setStartError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        const d = await api.simulationDetail(scenarioId)
        if (alive) {
          setDetail(d)
          setError(null)
        }
      } catch {
        if (alive) setError('This scenario could not be loaded. It may not exist.')
      }
    })()
    return () => {
      alive = false
    }
  }, [scenarioId])

  const begin = async () => {
    if (!guestId || starting) return
    setStarting(true)
    setStartError(null)
    try {
      const res = await api.simulationBeginRun(scenarioId, guestId)
      navigate({ view: 'simulation-run', runId: res.runId })
    } catch {
      setStartError('The run could not be started right now. Please retry.')
      setStarting(false)
    }
  }

  if (error) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 pb-16 pt-6 sm:px-6">
        <Button variant="ghost" size="sm" className="min-h-[44px]" onClick={() => navigate({ view: 'simulations' })}>
          <ArrowLeft className="mr-1 h-4 w-4" aria-hidden /> Simulation Universe
        </Button>
        <EmptyState icon={FlaskConical} title="Scenario unavailable" description={error} />
      </div>
    )
  }

  if (!detail) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 pb-16 pt-6 sm:px-6" aria-busy="true" aria-live="polite">
        <div className="h-8 w-2/3 animate-pulse rounded bg-muted" />
        <div className="mt-4 h-3 w-full animate-pulse rounded bg-muted" />
        <div className="mt-2 h-3 w-5/6 animate-pulse rounded bg-muted" />
        <span className="sr-only">Loading scenario…</span>
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-16 pt-6 sm:px-6" role="region" aria-label={`Scenario: ${detail.title}`}>
      <Button variant="ghost" size="sm" className="min-h-[44px]" onClick={() => navigate({ view: 'simulations' })}>
        <ArrowLeft className="mr-1 h-4 w-4" aria-hidden /> Simulation Universe
      </Button>

      <div className="mt-2 flex flex-wrap items-center gap-2">
        <h1 className="text-2xl font-bold tracking-tight">{detail.title}</h1>
        <DifficultyBadge difficulty={detail.difficulty} />
        <Badge variant="secondary">v{detail.version}</Badge>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          <Clock3 className="h-4 w-4" aria-hidden /> about {detail.estMinutes} minutes
        </span>
        <span className="inline-flex items-center gap-1">
          <ListChecks className="h-4 w-4" aria-hidden /> {detail.decisionCount} decision{detail.decisionCount === 1 ? '' : 's'}, no timer
        </span>
      </div>
      <p className="mt-4 leading-relaxed text-muted-foreground">{detail.summary}</p>

      <div className="mt-4">
        <AlignmentChips alignments={detail.alignments} />
      </div>

      <div className="mt-6">
        <ProvenanceNote note={detail.provenance.note} />
      </div>

      <section className="mt-8" aria-labelledby="scenario-objectives">
        <h2 id="scenario-objectives" className="text-lg font-semibold">
          What you will practise
        </h2>
        <ul className="mt-2 space-y-2">
          {detail.objectives.map((o, i) => (
            <li key={i} className="flex items-start gap-2 text-sm leading-relaxed">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" aria-hidden />
              {o}
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-8" aria-labelledby="scenario-rubric">
        <h2 id="scenario-rubric" className="text-lg font-semibold">
          How decisions are assessed
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Every decision is scored against this published rubric — the same criteria shown here are the ones the server
          applies. Each option sits in one of three bands: model (what a careful decision-maker would do), acceptable
          (partly right, with a cost), or poor (the judgement the scenario is teaching you to avoid). Your choices are
          assessed server-side; feedback appears after you commit each decision.
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {detail.criteria.map(c => (
            <Card key={c.id} className="p-4">
              <h3 className="text-sm font-semibold">{c.label}</h3>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{c.description}</p>
            </Card>
          ))}
        </div>
      </section>

      <Separator className="my-8" />

      <section aria-labelledby="scenario-start">
        <h2 id="scenario-start" className="sr-only">
          Start or resume
        </h2>
        {startError && (
          <p className="mb-3 text-sm text-destructive" role="alert">
            {startError}
          </p>
        )}
        <Button className="min-h-[44px] w-full sm:w-auto" onClick={() => void begin()} disabled={starting || !guestId}>
          {starting ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> Preparing your run…
            </>
          ) : (
            <>
              <Play className="mr-2 h-4 w-4" aria-hidden /> Begin or resume run
            </>
          )}
        </Button>
        {!guestId && (
          <p className="mt-2 text-xs text-muted-foreground">Preparing your learner session — the button unlocks in a moment.</p>
        )}
        <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
          Progress saves automatically after every decision — leave any time and resume from the same decision point.
          {detail.decisionCount} decision{detail.decisionCount === 1 ? '' : 's'} · about {detail.estMinutes} minutes · no timer.
        </p>
      </section>
    </div>
  )
}

/** Shared small helper re-exported for the run view's tier chips. */
export function tierBadgeClass(tier: string): string {
  switch (tier) {
    case 'MODEL':
      return 'border-emerald-600/40 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
    case 'ACCEPTABLE':
      return 'border-amber-600/40 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
    case 'POOR':
      return 'border-rose-600/40 bg-rose-50 text-rose-800 dark:bg-rose-950/40 dark:text-rose-300'
    case 'SKIPPED':
      return 'border-muted-foreground/30 bg-muted text-muted-foreground'
    default:
      return cn('border bg-secondary text-secondary-foreground')
  }
}
