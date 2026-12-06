'use client'

// ─── Simulation Universe — run runner + completion review (SIMULATION-UNIVERSE-1)
// One run view for the whole lifecycle: progress through decision points, see
// the consequence and rubric feedback for the choice you committed, submit when
// every point is decided (or submit with honest gaps), and review the full
// outcome afterwards.
//
// Integrity mirrors the server contract:
//   • the runner payload never carries tiers/feedback/consequences — they
//     appear only after a commitment, for the chosen option;
//   • the server is the source of truth on sequence — a 409 (stale/racing
//     write) resyncs from the server state with a spoken announcement;
//   • completion review is fetched from the server's stored deterministic
//     outcome, never recomputed client-side;
//   • the outcome carries the explicit non-mastery disclosure, verbatim.

import { useCallback, useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion'
import { EmptyState } from '@/components/bean/empty-state'
import { useAppStore } from '@/lib/store'
import { api } from '@/lib/api'
import { SIMULATION_SEMANTICS_NOTE } from '@/lib/simulation/dto'
import type {
  DecisionCommittedDTO,
  ScenarioOutcomeDTO,
  ScenarioRunStateDTO,
  SanitizedDecisionPointDTO,
} from '@/lib/simulation/dto'
import { cn } from '@/lib/utils'
import { tierBadgeClass } from '@/components/bean/views/simulation-view'
import { formatDate } from '@/components/bean/format'
import {
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  CircleDashed,
  ExternalLink,
  FlaskConical,
  Loader2,
  MapPin,
  Send,
  ShieldCheck,
} from 'lucide-react'

type Phase = 'loading' | 'running' | 'ready-to-submit' | 'review' | 'error'

export function SimulationRunView({ runId }: { runId: string }) {
  const guestId = useAppStore(s => s.guestId)
  const navigate = useAppStore(s => s.navigate)

  const [phase, setPhase] = useState<Phase>('loading')
  const [error, setError] = useState<string | null>(null)
  const [state, setState] = useState<ScenarioRunStateDTO | null>(null)
  const [scenarioTitle, setScenarioTitle] = useState('')
  const [outcome, setOutcome] = useState<ScenarioOutcomeDTO | null>(null)

  // Decision interaction state
  const [selectedOptionId, setSelectedOptionId] = useState<string | null>(null)
  const [committing, setCommitting] = useState(false)
  const [reveal, setReveal] = useState<DecisionCommittedDTO | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [resyncNote, setResyncNote] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const announcementRef = useRef<string>('')
  const liveMessage = resyncNote ?? (reveal ? `Decision assessed: ${reveal.tier} band. Feedback shown below.` : '')

  const loadState = useCallback(async (): Promise<ScenarioRunStateDTO | null> => {
    if (!guestId) return null
    try {
      const data = await api.simulationRunState(runId, guestId)
      setState(data.state)
      setScenarioTitle(data.scenarioTitle)
      setError(null)
      if (data.state.status === 'COMPLETED') {
        try {
          const res = await api.simulationRunResult(runId, guestId)
          setOutcome(res)
          setPhase('review')
        } catch {
          setError('The completed outcome could not be loaded right now.')
          setPhase('error')
        }
      } else if (data.state.status === 'ABANDONED') {
        setError('This run was abandoned. Start a fresh run from the scenario page.')
        setPhase('error')
      } else if (data.state.nextDecision) {
        setPhase('running')
      } else {
        setPhase('ready-to-submit')
      }
      return data.state
    } catch {
      setError('This run could not be loaded. It may not exist, or it may belong to a different learner session.')
      setPhase('error')
      return null
    }
  }, [guestId, runId])

  useEffect(() => {
    void loadState()
    return () => {
      announcementRef.current = ''
    }
  }, [loadState])

  const nextDecision: SanitizedDecisionPointDTO | null = state?.nextDecision ?? null

  const resetDecisionUi = () => {
    setSelectedOptionId(null)
    setReveal(null)
    setActionError(null)
  }

  const commit = async () => {
    if (!guestId || !nextDecision || !selectedOptionId || committing || reveal) return
    setCommitting(true)
    setActionError(null)
    try {
      const res = await api.simulationRecordDecision(runId, guestId, nextDecision.id, selectedOptionId)
      setReveal(res)
      announcementRef.current = `Decision assessed: ${res.tier} band.`
    } catch (err) {
      // Out-of-sequence/committed decisions: the server state is authoritative —
      // resync the runner from it and tell the learner what happened.
      const fresh = await loadState()
      if (fresh) {
        setResyncNote('Your view was out of sync — the run state has been refreshed from the server. If a decision was already committed, it stands and cannot be changed.')
        resetDecisionUi()
        window.setTimeout(() => setResyncNote(null), 6000)
      } else {
        setActionError('The decision could not be recorded. Please retry.')
      }
    } finally {
      setCommitting(false)
    }
  }

  const continueToNext = async () => {
    resetDecisionUi()
    await loadState()
  }

  const submit = async () => {
    if (!guestId || submitting) return
    setSubmitting(true)
    setActionError(null)
    try {
      const res = await api.simulationSubmitRun(runId, guestId)
      setOutcome(res.outcome)
      setPhase('review')
    } catch {
      // The server state may have moved (e.g. another tab submitted) — resync.
      await loadState()
      setActionError('Submission did not complete — the run state has been refreshed. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  const abandon = async () => {
    if (!guestId) return
    try {
      await api.simulationAbandonRun(runId, guestId)
      navigate({ view: 'simulation', scenarioId: state?.scenarioId ?? '' })
    } catch {
      setActionError('The run could not be abandoned right now.')
    }
  }

  if (!guestId && phase === 'loading') {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 pb-16 pt-6 sm:px-6" aria-busy="true" aria-live="polite">
        <p className="text-sm text-muted-foreground">Loading your learner session…</p>
      </div>
    )
  }

  if (phase === 'error') {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 pb-16 pt-6 sm:px-6">
        <Button variant="ghost" size="sm" className="min-h-[44px]" onClick={() => navigate({ view: 'simulations' })}>
          <ArrowLeft className="mr-1 h-4 w-4" aria-hidden /> Simulation Universe
        </Button>
        <EmptyState icon={FlaskConical} title="Run unavailable" description={error ?? 'Something went wrong.'} />
      </div>
    )
  }

  if (phase === 'loading') {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 pb-16 pt-6 sm:px-6" aria-busy="true" aria-live="polite">
        <div className="h-6 w-1/3 animate-pulse rounded bg-muted" />
        <div className="mt-6 h-24 w-full animate-pulse rounded bg-muted" />
        <span className="sr-only">Loading run…</span>
      </div>
    )
  }

  // ── Review (completed) ──
  if (phase === 'review' && outcome) {
    return <RunReview outcome={outcome} onBack={() => navigate({ view: 'simulations' })} />
  }

  if (!state) return null

  // ── Runner (in progress) ──
  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-16 pt-6 sm:px-6" role="region" aria-label={`Scenario run: ${scenarioTitle}`}>
      <Button variant="ghost" size="sm" className="min-h-[44px]" onClick={() => navigate({ view: 'simulations' })}>
        <ArrowLeft className="mr-1 h-4 w-4" aria-hidden /> Simulation Universe
      </Button>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-bold tracking-tight">{scenarioTitle}</h1>
        <div className="flex items-center gap-2">
          <Badge variant="secondary" aria-live="polite">
            {state.recordedCount}/{state.decisionCount} decisions
          </Badge>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="ghost" size="sm" className="min-h-[44px] text-muted-foreground">
                Abandon
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Abandon this run?</AlertDialogTitle>
                <AlertDialogDescription>
                  The run will be marked abandoned and its recorded decisions kept in your history. You can start a
                  fresh run from the scenario page at any time.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel className="min-h-[44px]">Keep run</AlertDialogCancel>
                <AlertDialogAction className="min-h-[44px]" onClick={() => void abandon()}>
                  Abandon run
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </div>

      {/* Progress rail */}
      <div
        className="mt-4 flex items-center gap-1.5"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={state.decisionCount}
        aria-valuenow={state.recordedCount}
        aria-label={`Progress: ${state.recordedCount} of ${state.decisionCount} decisions recorded`}
      >
        {Array.from({ length: state.decisionCount }).map((_, i) => (
          <div
            key={i}
            className={cn(
              'h-1.5 flex-1 rounded-full',
              i < state.recordedCount ? 'bg-primary' : 'bg-muted',
            )}
            aria-hidden
          />
        ))}
      </div>

      {/* Screen-reader announcements for resyncs and assessments */}
      <p className="sr-only" role="status" aria-live="polite">
        {liveMessage}
      </p>

      {resyncNote && (
        <p className="mt-4 rounded-lg border border-amber-500/40 bg-amber-50/70 p-3 text-sm text-amber-900 dark:bg-amber-950/30 dark:text-amber-200" role="alert">
          {resyncNote}
        </p>
      )}
      {actionError && (
        <p className="mt-4 text-sm text-destructive" role="alert">
          {actionError}
        </p>
      )}

      {phase === 'ready-to-submit' ? (
        <Card className="mt-6 p-6">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5 text-emerald-600" aria-hidden />
            <h2 className="text-lg font-semibold">Every decision is recorded</h2>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            Submitting computes your outcome server-side against the published rubric. Undecided points would stay
            honest gaps — you have none left, so nothing is skipped.
          </p>
          <Button className="mt-4 min-h-[44px]" onClick={() => void submit()} disabled={submitting}>
            {submitting ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> Computing outcome…
              </>
            ) : (
              <>
                <Send className="mr-2 h-4 w-4" aria-hidden /> Submit and see outcome
              </>
            )}
          </Button>
        </Card>
      ) : nextDecision ? (
        <Card className="mt-6 p-6">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Decision {nextDecision.index + 1} of {state.decisionCount}
          </p>
          <h2 className="mt-2 text-base font-semibold leading-relaxed">{nextDecision.prompt}</h2>
          {nextDecision.context && (
            <p className="mt-2 rounded-lg bg-muted/60 p-3 text-sm leading-relaxed text-muted-foreground">
              {nextDecision.context}
            </p>
          )}

          <div className="mt-4" role="group" aria-labelledby={`decision-${nextDecision.id}-label`}>
            <span id={`decision-${nextDecision.id}-label`} className="sr-only">
              Choose one option for decision {nextDecision.index + 1}
            </span>
            <div className="space-y-2.5">
              {nextDecision.options.map(o => {
                const selected = selectedOptionId === o.id
                return (
                  <button
                    key={o.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      if (!reveal) setSelectedOptionId(o.id)
                    }}
                    disabled={!!reveal}
                    className={cn(
                      'flex min-h-[44px] w-full items-center gap-3 rounded-lg border p-4 text-left text-sm leading-relaxed transition-colors',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      selected
                        ? 'border-primary bg-primary/5 ring-1 ring-primary'
                        : 'border-border bg-card hover:bg-muted/50',
                      reveal && 'opacity-70',
                    )}
                  >
                    <span
                      className={cn(
                        'flex h-5 w-5 shrink-0 items-center justify-center rounded-full border',
                        selected ? 'border-primary bg-primary text-primary-foreground' : 'border-muted-foreground/40',
                      )}
                      aria-hidden
                    >
                      {selected && <CheckCircle2 className="h-3.5 w-3.5" />}
                    </span>
                    {o.label}
                  </button>
                )
              })}
            </div>
          </div>

          {!reveal ? (
            <Button className="mt-5 min-h-[44px]" onClick={() => void commit()} disabled={!selectedOptionId || committing}>
              {committing ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> Committing…
                </>
              ) : (
                'Commit this decision'
              )}
            </Button>
          ) : (
            <div className="mt-5 rounded-lg border p-4" aria-live="polite">
              <div className="flex items-center gap-2">
                <span className={cn('rounded-full border px-3 py-1 text-xs font-semibold', tierBadgeClass(reveal.tier))}>
                  {reveal.tier === 'MODEL' ? 'Model band' : reveal.tier === 'ACCEPTABLE' ? 'Acceptable band' : 'Poor band'}
                </span>
                {reveal.duplicate && <Badge variant="outline">already recorded</Badge>}
              </div>
              <h3 className="mt-3 text-sm font-semibold">What happened next</h3>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{reveal.consequence}</p>
              <h3 className="mt-3 text-sm font-semibold">Rubric feedback</h3>
              <p className="mt-1 text-sm leading-relaxed">{reveal.feedback}</p>
              <Button className="mt-4 min-h-[44px]" onClick={() => void continueToNext()}>
                Continue
                <ChevronRight className="ml-1 h-4 w-4" aria-hidden />
              </Button>
            </div>
          )}
        </Card>
      ) : null}

      <p className="mt-6 text-xs leading-relaxed text-muted-foreground">{SIMULATION_SEMANTICS_NOTE}</p>
    </div>
  )
}

// ── Completion review ──

function RunReview({ outcome, onBack }: { outcome: ScenarioOutcomeDTO; onBack: () => void }) {
  const tiers: { key: keyof typeof outcome.tierCounts; label: string }[] = [
    { key: 'MODEL', label: 'Model' },
    { key: 'ACCEPTABLE', label: 'Acceptable' },
    { key: 'POOR', label: 'Poor' },
    { key: 'SKIPPED', label: 'Skipped' },
  ]
  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-16 pt-6 sm:px-6" role="region" aria-label={`Outcome review: ${outcome.scenarioTitle}`}>
      <Button variant="ghost" size="sm" className="min-h-[44px]" onClick={onBack}>
        <ArrowLeft className="mr-1 h-4 w-4" aria-hidden /> Simulation Universe
      </Button>

      <p className="mt-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">Outcome review</p>
      <h1 className="text-2xl font-bold tracking-tight">{outcome.scenarioTitle}</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Completed {formatDate(outcome.completedAt)} · scenario version {outcome.scenarioVersion}
      </p>

      <Card className="mt-4 border-amber-500/30 bg-amber-50/60 p-4 dark:bg-amber-950/20">
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden />
          <p className="text-sm leading-relaxed text-amber-900 dark:text-amber-200">{outcome.unprovenNote}</p>
        </div>
      </Card>

      <section className="mt-6" aria-labelledby="outcome-quality">
        <h2 id="outcome-quality" className="text-lg font-semibold">
          Decision quality
        </h2>
        <p className="mt-1 text-sm leading-relaxed">{outcome.decisionQualityLabel}</p>
        <div className="mt-3 flex flex-wrap gap-2" aria-label="Decision band counts">
          {tiers.map(t => (
            <span key={t.key} className={cn('rounded-full border px-3 py-1 text-xs font-medium', tierBadgeClass(t.key))}>
              {t.label}: {outcome.tierCounts[t.key]}
            </span>
          ))}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          {outcome.decidedCount} of {outcome.decidedCount + outcome.skippedCount} decisions recorded
          {outcome.skippedCount > 0 ? ` · ${outcome.skippedCount} left as honest gaps` : ''}
        </p>
      </section>

      {outcome.criteriaSummary.length > 0 && (
        <section className="mt-6" aria-labelledby="outcome-criteria">
          <h2 id="outcome-criteria" className="text-lg font-semibold">
            By rubric criterion
          </h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[420px] text-sm">
              <caption className="sr-only">Decisions per rubric criterion and band</caption>
              <thead>
                <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <th scope="col" className="py-2 pr-4 font-medium">Criterion</th>
                  <th scope="col" className="py-2 pr-4 font-medium">Model</th>
                  <th scope="col" className="py-2 pr-4 font-medium">Acceptable</th>
                  <th scope="col" className="py-2 pr-4 font-medium">Poor</th>
                  <th scope="col" className="py-2 font-medium">Skipped</th>
                </tr>
              </thead>
              <tbody>
                {outcome.criteriaSummary.map(c => (
                  <tr key={c.criteriaId} className="border-b last:border-0">
                    <th scope="row" className="py-2 pr-4 text-left font-normal">{c.label}</th>
                    <td className="py-2 pr-4">{c.model}</td>
                    <td className="py-2 pr-4">{c.acceptable}</td>
                    <td className="py-2 pr-4">{c.poor}</td>
                    <td className="py-2">{c.skipped}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="mt-6" aria-labelledby="outcome-decisions">
        <h2 id="outcome-decisions" className="text-lg font-semibold">
          Every decision, with the full rubric
        </h2>
        <Accordion type="single" collapsible className="mt-3">
          {outcome.perDecision.map(d => (
            <AccordionItem key={d.decisionId} value={d.decisionId}>
              <AccordionTrigger className="text-left">
                <span className="flex items-center gap-2">
                  <span
                    className={cn('inline-flex shrink-0 rounded-full border px-2 py-0.5 text-xs font-semibold', tierBadgeClass(d.tier))}
                  >
                    {d.tier === 'SKIPPED' ? 'Skipped' : d.tier}
                  </span>
                  <span className="text-sm">
                    {d.index + 1}. {d.prompt.length > 80 ? `${d.prompt.slice(0, 80)}…` : d.prompt}
                  </span>
                </span>
              </AccordionTrigger>
              <AccordionContent className="space-y-3 text-sm leading-relaxed">
                {d.tier === 'SKIPPED' ? (
                  <p className="flex items-center gap-2 text-muted-foreground">
                    <CircleDashed className="h-4 w-4" aria-hidden /> You did not record a decision here — an honest gap,
                    counted as neither right nor wrong.
                  </p>
                ) : (
                  <p>
                    <span className="font-medium">Your choice:</span> {d.chosenOptionLabel}
                  </p>
                )}
                {d.feedback && (
                  <p>
                    <span className="font-medium">Feedback:</span> {d.feedback}
                  </p>
                )}
                {d.consequence && (
                  <p className="text-muted-foreground">
                    <span className="font-medium text-foreground/80">What happened next:</span> {d.consequence}
                  </p>
                )}
                <p className="rounded-lg bg-muted/60 p-3">
                  <span className="font-medium">Model-band reference:</span> {d.modelFeedback}
                </p>
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </section>

      {outcome.alignments.length > 0 && (
        <section className="mt-6" aria-labelledby="outcome-next">
          <h2 id="outcome-next" className="text-lg font-semibold">
            Where this goes next
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Scenario decisions demonstrate judgement in context. Whether you can answer verified questions on the
            aligned topics is established by practice and diagnostics — the existing instruments:
          </p>
          <ul className="mt-3 space-y-2">
            {outcome.alignments.map(a =>
              a.resolved && a.linkHref ? (
                <li key={a.nodeId}>
                  <Button
                    variant="outline"
                    size="sm"
                    className="min-h-[44px]"
                    onClick={() => {
                      window.location.hash = a.linkHref!
                    }}
                  >
                    <MapPin className="mr-1 h-3.5 w-3.5" aria-hidden />
                    Practise {a.label}
                    <ExternalLink className="ml-1 h-3.5 w-3.5" aria-hidden />
                  </Button>
                </li>
              ) : (
                <li key={a.nodeId} className="text-sm text-muted-foreground">
                  Aligned curriculum node {a.nodeId} is not in this catalogue yet — practice will link here once it is.
                </li>
              ),
            )}
          </ul>
        </section>
      )}
    </div>
  )
}
