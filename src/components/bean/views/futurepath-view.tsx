'use client'

// BEAN FUTUREPATH 1 — the learner-facing FuturePath view (#/futurepath).
//
// First-use/empty state, goal list with factual counts, and the goal detail.
// The futurepath-goal deep route renders the same component with the goalId —
// hash navigation stays shareable and the back button is honest.

import { useCallback, useEffect, useState } from 'react'
import { Compass, ListChecks, Route as RouteIcon } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/bean/empty-state'
import { Skeleton } from '@/components/ui/skeleton'
import { useAppStore } from '@/lib/store'
import { api } from '@/lib/api'
import { GoalDetail } from '@/components/bean/futurepath/goal-detail'
import { CreateGoalDialog } from '@/components/bean/futurepath/create-goal-dialog'
import type { FuturePathGoalSummaryDTO } from '@/lib/learning/futurepath-dto'

const STATUS_LABELS: Record<string, string> = {
  ACTIVE: 'Active',
  PAUSED: 'Paused',
  COMPLETED: 'Completed',
  ARCHIVED: 'Archived',
}

function deadlineSummary(targetDate: string | null): string | null {
  if (!targetDate) return null
  const days = Math.ceil((new Date(targetDate).getTime() - Date.now()) / 86_400_000)
  if (Number.isNaN(days)) return null
  if (days > 0) return `${days} day${days === 1 ? '' : 's'} left`
  if (days === 0) return 'due today'
  return `${Math.abs(days)} day${Math.abs(days) === 1 ? '' : 's'} past your deadline`
}

export function FuturePathView({ goalId }: { goalId?: string }) {
  const guestId = useAppStore(s => s.guestId)
  const navigate = useAppStore(s => s.navigate)
  const [goals, setGoals] = useState<FuturePathGoalSummaryDTO[] | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [truncated, setTruncated] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)

  const load = useCallback(async () => {
    if (!guestId) return
    setLoading(true)
    setError(null)
    try {
      const res = await api.futurePathList(guestId)
      setGoals(res.goals)
      setTruncated(res.truncated)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Your FuturePath goals could not be loaded. Try again.')
    } finally {
      setLoading(false)
    }
  }, [guestId])

  useEffect(() => {
    void load()
  }, [load])

  if (goalId) {
    return <GoalDetail goalId={goalId} onBack={() => navigate({ view: 'futurepath' })} />
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
      <header>
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-gold">BEAN FuturePath</p>
        <h1 className="mt-2 font-display text-2xl font-semibold text-foreground sm:text-3xl">Your goal trajectories</h1>
        <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
          State a goal, see the honest gap between your verified learning state and your target, and follow a realistic, explainable sequence. You control every
          step — and unknown evidence stays unknown.
        </p>
      </header>

      {error && (
        <div className="mt-6">
          <EmptyState
            icon={Compass}
            title="Could not load your FuturePath goals"
            description={error}
            actionLabel="Try again"
            onAction={() => void load()}
          />
        </div>
      )}

      {loading && !error && (
        <div className="mt-6 space-y-4" role="status" aria-label="Loading FuturePath goals">
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
        </div>
      )}

      {!loading && !error && goals !== null && goals.length === 0 && (
        <div className="mt-6">
          <EmptyState
            icon={RouteIcon}
            title="No goals yet"
            description="FuturePath connects what you have actually demonstrated — from real attempts — to what you want to achieve next. State your first goal to begin; nothing is inferred about you."
            actionLabel="State your first goal"
            onAction={() => setCreateOpen(true)}
          />
          <section aria-label="How FuturePath works" className="mt-6 rounded-xl border border-border bg-card p-5 sm:p-6">
            <h2 className="font-display text-lg font-semibold text-foreground">How FuturePath works</h2>
            <ol className="mt-3 space-y-2 text-sm text-muted-foreground">
              <li>1. You state a goal — target, motivation, optional deadline. That record is yours and yours alone.</li>
              <li>2. You pick the curriculum concepts the goal needs, from the real catalogues. BEAN never invents requirements.</li>
              <li>3. Each requirement shows its honest evidence state: demonstrated, thin evidence, not assessed, or not assessable — with the real numbers.</li>
              <li>4. FuturePath sequences the work in evidence stages — repair, establish evidence, strengthen, demonstrate — each step with its reason.</li>
              <li>5. You reorder, dismiss or pause anything; progress is recomputed from real evidence and every change is explained.</li>
            </ol>
          </section>
        </div>
      )}

      {!loading && !error && goals !== null && goals.length > 0 && (
        <div className="mt-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground" aria-live="polite">
              {goals.length} goal{goals.length === 1 ? '' : 's'} — factual counts only, never a percentage of your goal.
            </p>
            <Button className="min-h-[44px] bg-gold text-black hover:bg-gold/90" onClick={() => setCreateOpen(true)} data-testid="futurepath-create-cta">
              State a goal
            </Button>
          </div>
          {truncated && <p className="mt-2 text-xs text-muted-foreground">Showing the {goals.length} most recently updated goals.</p>}
          <ul className="mt-4 grid gap-4 md:grid-cols-2">
            {goals.map(goal => {
              const coverage = goal.trajectory?.coverage ?? null
              return (
                <li key={goal.id}>
                  <button
                    type="button"
                    className="w-full rounded-xl border border-border bg-card p-5 text-left transition-colors hover:border-gold/40"
                    onClick={() => navigate({ view: 'futurepath-goal', goalId: goal.id })}
                    data-testid="futurepath-goal-card"
                    aria-label={`Open goal: ${goal.title}`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <h2 className="font-display text-lg font-semibold text-foreground">{goal.title}</h2>
                      <Badge variant="outline" className="shrink-0">
                        {STATUS_LABELS[goal.status] ?? goal.status}
                      </Badge>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {goal.domain && goal.scopeKey
                        ? `${goal.scopeLabel ?? goal.scopeKey} · ${goal.domain === 'EXAM' ? 'exam catalogue' : 'academic course'}`
                        : 'Stated-only goal — no verified requirement mapping yet'}
                    </p>
                    {coverage ? (
                      <p className="mt-2 text-xs text-muted-foreground">
                        {coverage.requirements === 0
                          ? 'No requirements stated yet.'
                          : `${coverage.demonstrated}/${coverage.requirements} requirements demonstrated · ${coverage.insufficientEvidence} thin evidence · ${coverage.notAssessed} not assessed${coverage.unresolved ? ` · ${coverage.unresolved} unmapped` : ''}`}
                      </p>
                    ) : (
                      <p className="mt-2 text-xs text-muted-foreground">No trajectory computed yet.</p>
                    )}
                    <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
                      <ListChecks className="h-3.5 w-3.5" aria-hidden />
                      {goal.requirementCount} requirement{goal.requirementCount === 1 ? '' : 's'}
                      {deadlineSummary(goal.targetDate) ? ` · ${deadlineSummary(goal.targetDate)}` : ''}
                    </p>
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      )}

      <CreateGoalDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        onCreated={async goalId => {
          setCreateOpen(false)
          navigate({ view: 'futurepath-goal', goalId })
        }}
      />
    </div>
  )
}
