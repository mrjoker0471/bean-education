'use client'

// BEAN FUTUREPATH 1 — goal detail (learner-facing).
//
// Honesty rules rendered here (pinned by tests):
//   • The stated block is labelled as the learner's own record ("You stated
//     this") — nothing on the surface is inferred.
//   • Every requirement shows its honest evidence category, its real numbers
//     (or their honest absence) and WHY the recommended step appears.
//   • Unresolved requirements stay UNMAPPED — never renamed, never replaced.
//   • Steps explain their evidence stage; the learner can reorder within a
//     stage, dismiss, restore, recompute, pause, resume, complete, archive or
//     delete. Every material change is recorded (event log + version history).
//   • No percentage of goal completion, no readiness score, no predicted date.
//     The optional deadline is shown as arithmetic only (days left).

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ArrowLeft,
  ArrowDown,
  ArrowUp,
  Calendar,
  CheckCircle2,
  ChevronDown,
  Compass,
  Eye,
  EyeOff,
  ListChecks,
  MinusCircle,
  Pause,
  PlayCircle,
  Plus,
  RefreshCw,
  Route,
  Target,
  Trash2,
  XCircle,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { EmptyState } from '@/components/bean/empty-state'
import { Skeleton } from '@/components/ui/skeleton'
import { useAppStore } from '@/lib/store'
import { api, learnerTimezone } from '@/lib/api'
import type {
  FuturePathGoalDetailDTO,
  FuturePathGoalEventDTO,
  FuturePathGoalSummaryDTO,
  FuturePathStageNumber,
  FuturePathStepDTO,
  FuturePathTrajectoryDTO,
} from '@/lib/learning/futurepath-dto'
import type { TwinTopicCategory } from '@/lib/learning/twin-dto'

// Readable category labels shared with the twin surface (text, never colour alone).
const CATEGORY_META: Record<TwinTopicCategory, { label: string; className: string }> = {
  DEMONSTRATED: { label: 'Demonstrated', className: 'border-success/40 text-success bg-success/10' },
  REGRESSED: { label: 'Regressed', className: 'border-destructive bg-destructive/20 text-destructive' },
  INSUFFICIENT_EVIDENCE: { label: 'Thin evidence', className: 'border-border text-muted-foreground bg-muted' },
  NOT_ASSESSED: { label: 'Not assessed', className: 'border-border text-muted-foreground bg-muted' },
  NOT_ASSESSABLE: { label: 'Not assessable', className: 'border-border text-muted-foreground bg-muted' },
}

const GAP_KIND_EXPLANATION: Record<string, string> = {
  REVISION_DUE: 'Spaced revision on this topic is due — repair before building anything new on it.',
  REPEAT_GAPS: 'You have repeated mistakes on this topic — they are the first thing worth fixing.',
  REGRESSED: 'The latest results fell below the revision line — the topic needs rebuilding.',
  EVIDENCE_GAP: 'Not enough verified evidence yet — establish an honest baseline first.',
  STRENGTHEN: 'In a band below strong — more distinct answers consolidate it.',
  DEMONSTRATED: 'Strong mastery — a proof of mastery can be issued through your proofs surface.',
  MAINTAINED: 'Strong mastery with an active proof — demonstrated and proven.',
  NO_INSTRUMENT: 'No verified practice material exists for this topic yet — nothing can be practised or assessed here, and nothing is claimed.',
  UNMAPPED: 'This topic no longer resolves in the catalogue. It stays exactly as you stated it — unmapped, with no state invented.',
}

const EVENT_LABELS: Record<string, string> = {
  CREATED: 'Goal created',
  STATED_EDITED: 'Stated details edited',
  REQUIREMENT_ADDED: 'Requirement added',
  REQUIREMENT_REMOVED: 'Requirement removed',
  STATUS_CHANGED: 'Status changed',
}

function deadlineLine(targetDate: string | null, now = new Date()): string | null {
  if (!targetDate) return null
  const t = new Date(targetDate)
  if (Number.isNaN(t.getTime())) return null
  const days = Math.ceil((t.getTime() - now.getTime()) / 86_400_000)
  if (days > 0) return `${days} day${days === 1 ? '' : 's'} remaining (your stated deadline)`
  if (days === 0) return 'Due today (your stated deadline)'
  const past = Math.abs(days)
  return `${past} day${past === 1 ? '' : 's'} past your stated deadline`
}

export function GoalDetail({
  goalId,
  onBack,
  onEdited,
}: {
  goalId: string
  onBack: () => void
  onEdited?: (summary: FuturePathGoalSummaryDTO | null) => void
}) {
  const guestId = useAppStore(s => s.guestId)
  const [detail, setDetail] = useState<FuturePathGoalDetailDTO | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [stagesOpen, setStagesOpen] = useState(true)
  const [dismissedOpen, setDismissedOpen] = useState(false)
  const [eventsOpen, setEventsOpen] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const [editTitle, setEditTitle] = useState('')
  const [editMotivation, setEditMotivation] = useState('')
  const [editOutcome, setEditOutcome] = useState('')
  const [editDeadline, setEditDeadline] = useState('')
  const [addReqOpen, setAddReqOpen] = useState(false)

  const load = useCallback(async () => {
    if (!guestId) return
    setLoading(true)
    setNotice(null)
    try {
      const res = await api.futurePathDetail(guestId, goalId, learnerTimezone())
      setDetail(res.detail)
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'The goal could not be loaded. Try again.')
    } finally {
      setLoading(false)
    }
  }, [guestId, goalId])

  useEffect(() => {
    void load()
  }, [load])

  const withBusy = useCallback(
    async (fn: () => Promise<void>) => {
      if (busy) return
      setBusy(true)
      setNotice(null)
      try {
        await fn()
      } catch (err) {
        setNotice(err instanceof Error ? err.message : 'That did not work — please try again.')
      } finally {
        setBusy(false)
      }
    },
    [busy],
  )

  const applyStatus = (status: 'ACTIVE' | 'PAUSED' | 'COMPLETED' | 'ARCHIVED') =>
    withBusy(async () => {
      if (!guestId) return
      await api.futurePathUpdate(guestId, goalId, { status })
      await load()
      onEdited?.(null)
    })

  const stepControl = (action: 'DISMISS' | 'RESTORE' | 'MOVE', step: FuturePathStepDTO, position?: number) =>
    withBusy(async () => {
      if (!guestId) return
      await api.futurePathStepControl(guestId, goalId, { action, stepKey: step.key, ...(position !== undefined ? { position } : {}) }, learnerTimezone())
      await load()
    })

  const recompute = () =>
    withBusy(async () => {
      if (!guestId) return
      await api.futurePathRecompute(guestId, goalId, learnerTimezone())
      await load()
    })

  const removeRequirement = (requirementId: string) =>
    withBusy(async () => {
      if (!guestId) return
      await api.futurePathRemoveRequirement(guestId, goalId, requirementId, learnerTimezone())
      await load()
    })

  const openEdit = () => {
    if (!detail) return
    setEditTitle(detail.goal.title)
    setEditMotivation(detail.goal.motivation ?? '')
    setEditOutcome(detail.goal.outcomeNote ?? '')
    setEditDeadline(detail.goal.targetDate ? detail.goal.targetDate.slice(0, 10) : '')
    setEditOpen(true)
  }

  const saveEdit = () =>
    withBusy(async () => {
      if (!guestId || !detail) return
      await api.futurePathUpdate(guestId, goalId, {
        title: editTitle.trim(),
        motivation: editMotivation.trim() || null,
        outcomeNote: editOutcome.trim() || null,
        targetDate: editDeadline ? new Date(`${editDeadline}T12:00:00Z`).toISOString() : null,
      })
      setEditOpen(false)
      await load()
    })

  const grouped = useMemo(() => {
    const steps = detail?.trajectory?.state.stages ?? []
    const proposed = steps.filter(s => s.status === 'PROPOSED')
    const dismissed = steps.filter(s => s.status === 'DISMISSED')
    const byStage = new Map<FuturePathStageNumber, FuturePathStepDTO[]>()
    for (const s of proposed) {
      const arr = byStage.get(s.stage) ?? []
      arr.push(s)
      byStage.set(s.stage, arr)
    }
    return { byStage, dismissed, proposedCount: proposed.length }
  }, [detail])

  if (loading) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 lg:px-8" role="status" aria-label="Loading goal detail">
        <Skeleton className="h-8 w-64" />
        <div className="mt-6 grid gap-6 lg:grid-cols-3">
          <Skeleton className="h-40 lg:col-span-3" />
          <Skeleton className="h-64 lg:col-span-2" />
          <Skeleton className="h-64" />
        </div>
      </div>
    )
  }

  if (!detail) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
        <EmptyState
          icon={XCircle}
          title="Goal not found"
          description="This FuturePath goal does not exist or belongs to another learner."
          actionLabel="Back to FuturePath"
          onAction={onBack}
        />
      </div>
    )
  }

  const goal = detail.goal
  const trajectory = detail.trajectory
  const state = trajectory?.state ?? null
  const coverage = state?.coverage ?? null
  const isActive = goal.status === 'ACTIVE'
  const isMapped = Boolean(goal.domain && goal.scopeKey)
  const deadline = deadlineLine(goal.targetDate)

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="ghost" onClick={onBack} className="min-h-[44px] text-muted-foreground">
          <ArrowLeft className="mr-1 h-4 w-4" aria-hidden /> FuturePath
        </Button>
        <div className="flex flex-wrap items-center gap-2">
          {isActive && (
            <>
              <Button variant="outline" size="sm" className="min-h-[44px]" onClick={openEdit}>
                Edit stated details
              </Button>
              <Button variant="outline" size="sm" className="min-h-[44px]" onClick={() => applyStatus('PAUSED')} disabled={busy}>
                <Pause className="mr-1 h-4 w-4" aria-hidden /> Pause
              </Button>
              <Button variant="outline" size="sm" className="min-h-[44px] border-success/40 text-success hover:bg-success/10" onClick={() => applyStatus('COMPLETED')} disabled={busy}>
                <CheckCircle2 className="mr-1 h-4 w-4" aria-hidden /> Mark complete
              </Button>
            </>
          )}
          {goal.status === 'PAUSED' && (
            <Button variant="outline" size="sm" className="min-h-[44px]" onClick={() => applyStatus('ACTIVE')} disabled={busy}>
              <PlayCircle className="mr-1 h-4 w-4" aria-hidden /> Resume
            </Button>
          )}
          {(goal.status === 'COMPLETED' || goal.status === 'ARCHIVED') && (
            <Button variant="outline" size="sm" className="min-h-[44px]" onClick={() => applyStatus('ACTIVE')} disabled={busy}>
              <PlayCircle className="mr-1 h-4 w-4" aria-hidden /> Reopen
            </Button>
          )}
          {!confirmDelete ? (
            <Button variant="outline" size="sm" className="min-h-[44px] text-destructive hover:bg-destructive/10" onClick={() => setConfirmDelete(true)}>
              <Trash2 className="mr-1 h-4 w-4" aria-hidden /> Delete
            </Button>
          ) : (
            <div className="flex items-center gap-2" role="group" aria-label="Confirm delete">
              <span className="text-xs text-muted-foreground">Delete permanently?</span>
              <Button
                variant="destructive"
                size="sm"
                className="min-h-[44px]"
                disabled={busy}
                onClick={() =>
                  withBusy(async () => {
                    if (!guestId) return
                    await api.futurePathDelete(guestId, goalId)
                    onBack()
                  })
                }
              >
                Yes, delete
              </Button>
              <Button variant="ghost" size="sm" className="min-h-[44px]" onClick={() => setConfirmDelete(false)}>
                Cancel
              </Button>
            </div>
          )}
        </div>
      </div>

      {notice && (
        <p className="mt-4 text-xs text-destructive" role="alert">
          {notice}
        </p>
      )}

      {/* Stated record — provenance is the learner, always. */}
      <section aria-label="Your stated goal" className="mt-6 rounded-xl border border-border bg-card p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-gold">You stated this</p>
            <h1 className="mt-2 font-display text-2xl font-semibold text-foreground">{goal.title}</h1>
            {goal.motivation && <p className="mt-2 max-w-2xl text-sm text-muted-foreground">Why: {goal.motivation}</p>}
            {goal.outcomeNote && <p className="mt-1 max-w-2xl text-sm text-muted-foreground">What done looks like to you: {goal.outcomeNote}</p>}
            {deadline && (
              <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
                <Calendar className="h-3.5 w-3.5" aria-hidden /> {deadline}
              </p>
            )}
            <p className="mt-2 text-xs text-muted-foreground">
              {isMapped
                ? `Scope: ${goal.scopeLabel ?? goal.scopeKey} (${goal.domain === 'EXAM' ? 'exam catalogue' : 'academic course'})`
                : 'Stated-only goal — no curriculum scope mapped yet, so no verified requirement mapping is available.'}
            </p>
          </div>
          <Badge variant="outline" className="shrink-0">
            {goal.status === 'ACTIVE' ? 'Active' : goal.status === 'PAUSED' ? 'Paused' : goal.status === 'COMPLETED' ? 'Completed' : 'Archived'}
          </Badge>
        </div>
      </section>

      {!isMapped && (
        <section aria-label="No verified mapping" className="mt-6 rounded-xl border border-dashed border-border bg-card p-5 sm:p-6">
          <h2 className="font-display text-lg font-semibold text-foreground">No verified requirement mapping yet</h2>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
            FuturePath can map requirements and build an honest trajectory for exam-catalogue goals and academic-course goals, where the repository has real
            evidence. This goal is kept exactly as you stated it — its lifecycle works fully — and BEAN does not invent requirements for it.
          </p>
        </section>
      )}

      {isMapped && (
        <>
          {/* Honest gap board */}
          <section aria-label="Requirements and honest gaps" className="mt-6 rounded-xl border border-border bg-card p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-foreground">
                <Target className="h-4 w-4 text-gold" aria-hidden /> Requirements and honest gaps
              </h2>
              {isActive && (
                <Button variant="outline" size="sm" className="min-h-[44px]" onClick={() => setAddReqOpen(true)}>
                  <Plus className="mr-1 h-4 w-4" aria-hidden /> Add requirement
                </Button>
              )}
            </div>

            {coverage && (
              <p className="mt-2 text-xs text-muted-foreground" aria-live="polite">
                {coverage.requirements === 0
                  ? 'No requirements stated yet — add the concepts this goal needs.'
                  : `${coverage.resolved} of ${coverage.requirements} requirements currently resolve in the catalogue; ${coverage.demonstrated} demonstrated, ${coverage.insufficientEvidence} with thin evidence, ${coverage.notAssessed} not assessed, ${coverage.notAssessable} not assessable${coverage.regressed ? `, ${coverage.regressed} regressed` : ''}${coverage.unresolved ? `, ${coverage.unresolved} unmapped` : ''}.`}
              </p>
            )}

            {!state || state.requirements.length === 0 ? (
              <EmptyState
                icon={ListChecks}
                title="No requirements stated yet"
                description="Add the curriculum concepts this goal needs. FuturePath never invents requirements — you choose them from the real catalogue."
              />
            ) : (
              <ul className="mt-4 divide-y divide-border">
                {state.requirements.map(req => (
                  <li key={req.requirementId} className="flex flex-wrap items-start justify-between gap-3 py-4" data-testid="futurepath-requirement-row">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {req.mapping === 'UNRESOLVED' ? (
                          <Badge variant="outline" className="border-border text-muted-foreground bg-muted">
                            Unmapped
                          </Badge>
                        ) : (
                          req.category && (
                            <Badge variant="outline" className={CATEGORY_META[req.category].className}>
                              {CATEGORY_META[req.category].label}
                            </Badge>
                          )
                        )}
                        <span className="font-medium text-foreground">{req.label ?? 'Unmapped topic'}</span>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">{GAP_KIND_EXPLANATION[req.gapKind]}</p>
                      {req.mapping === 'RESOLVED' && (
                        <p className="mt-1 text-xs text-muted-foreground">
                          {req.distinctEvidence > 0
                            ? `Evidence: ${req.correctDistinct}/${req.distinctEvidence} distinct answered questions correct across ${req.attemptCount} attempt${req.attemptCount === 1 ? '' : 's'}${req.verifiedBank > 0 ? ` · ${req.verifiedBank} verified practice questions available` : ''}.`
                            : req.verifiedBank > 0
                              ? `No attempts recorded on this topic yet · ${req.verifiedBank} verified practice questions available.`
                              : 'No attempts recorded and no verified practice material exists for this topic.'}
                          {req.hasActiveProof ? ' An active proof of mastery exists for this topic.' : ''}
                        </p>
                      )}
                      {req.mapping === 'RESOLVED' && req.step && <p className="mt-1 text-xs text-muted-foreground">Why this step: {req.step.reason}</p>}
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {req.mapping === 'RESOLVED' && req.step && req.step.href && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="min-h-[44px] border-gold/40 text-gold hover:bg-gold/10"
                          onClick={() => {
                            window.location.hash = req.step?.href ?? ''
                          }}
                          disabled={!isActive}
                        >
                          Begin step
                        </Button>
                      )}
                      {isActive && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="min-h-[44px] text-destructive hover:bg-destructive/10"
                          aria-label={`Remove requirement ${req.label ?? req.nodeId}`}
                          onClick={() => removeRequirement(req.requirementId)}
                          disabled={busy}
                        >
                          <MinusCircle className="h-4 w-4" aria-hidden />
                        </Button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Trajectory */}
          <section aria-label="Trajectory" className="mt-6 rounded-xl border border-border bg-card p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-foreground">
                <Route className="h-4 w-4 text-gold" aria-hidden /> Trajectory
              </h2>
              <div className="flex items-center gap-2">
                {trajectory && (
                  <Badge variant="outline" className="font-mono text-xs">
                    v{trajectory.version}
                  </Badge>
                )}
                <Button variant="outline" size="sm" className="min-h-[44px]" onClick={recompute} disabled={busy || !isActive}>
                  <RefreshCw className={busy ? 'mr-1 h-4 w-4 animate-spin' : 'mr-1 h-4 w-4'} aria-hidden /> Recompute
                </Button>
              </div>
            </div>

            {!trajectory ? (
              <p className="mt-3 text-sm text-muted-foreground">
                No trajectory computed yet{isActive ? '' : ` — the goal is ${goal.status.toLowerCase()} and its trajectory stays frozen`}. Recompute to build one
                from your current evidence.
              </p>
            ) : (
              <>
                <p className="mt-2 text-xs text-muted-foreground">
                  {trajectory.reproduced
                    ? 'Recomputed — your evidence has not changed since this version was built, so nothing was rewritten.'
                    : `Version ${trajectory.version} superseded version ${trajectory.version - 1}.`}
                  {trajectory.twinSnapshotVersion
                    ? ` Anchored to verified twin snapshot v${trajectory.twinSnapshotVersion} of this scope.`
                    : ' No verified twin snapshot exists for this scope yet.'}
                </p>

                <button
                  type="button"
                  className="mt-4 flex min-h-[44px] w-full items-center justify-between rounded-lg border border-border bg-background px-4 text-left text-sm font-medium text-foreground"
                  aria-expanded={stagesOpen}
                  onClick={() => setStagesOpen(o => !o)}
                >
                  Evidence stages ({grouped.proposedCount} proposed steps)
                  <ChevronDown className={stagesOpen ? 'h-4 w-4' : 'h-4 w-4 rotate-180'} aria-hidden />
                </button>

                {stagesOpen && (
                  <ol className="mt-4 space-y-4">
                    {detail.stages.map(stageDef => {
                      const steps = grouped.byStage.get(stageDef.stage) ?? []
                      return (
                        <li key={stageDef.stage} className="rounded-lg border border-border bg-background p-4" data-testid={`futurepath-stage-${stageDef.stage}`}>
                          <h3 className="text-sm font-semibold text-foreground">
                            Stage {stageDef.stage} — {stageDef.title}
                          </h3>
                          <p className="mt-1 text-xs text-muted-foreground">{stageDef.description}</p>
                          {steps.length === 0 ? (
                            <p className="mt-2 text-xs text-muted-foreground">No steps in this stage right now.</p>
                          ) : (
                            <ul className="mt-3 space-y-2">
                              {steps.map((step, idx) => (
                                <StepRow
                                  key={step.key}
                                  step={step}
                                  busy={busy}
                                  isActive={isActive}
                                  firstInStage={idx === 0}
                                  lastInStage={idx === steps.length - 1}
                                  onMove={dir => stepControl('MOVE', step, Math.max(1, Math.min(99, (step.learnerOrder ?? idx + 1) + (dir === 'up' ? -1 : 1))))}
                                  onDismiss={() => stepControl('DISMISS', step)}
                                />
                              ))}
                            </ul>
                          )}
                        </li>
                      )
                    })}
                  </ol>
                )}

                {grouped.dismissed.length > 0 && (
                  <div className="mt-4">
                    <button
                      type="button"
                      className="flex min-h-[44px] w-full items-center justify-between rounded-lg border border-border bg-background px-4 text-left text-sm font-medium text-muted-foreground"
                      aria-expanded={dismissedOpen}
                      onClick={() => setDismissedOpen(o => !o)}
                    >
                      Dismissed steps ({grouped.dismissed.length})
                      <ChevronDown className={dismissedOpen ? 'h-4 w-4' : 'h-4 w-4 rotate-180'} aria-hidden />
                    </button>
                    {dismissedOpen && (
                      <ul className="mt-3 space-y-2">
                        {grouped.dismissed.map(step => (
                          <li key={step.key} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-border bg-background px-4 py-3">
                            <div className="min-w-0">
                              <span className="text-sm text-muted-foreground line-through">{step.label}</span>
                              <p className="text-xs text-muted-foreground">{step.reason}</p>
                            </div>
                            {isActive && (
                              <Button variant="outline" size="sm" className="min-h-[44px]" onClick={() => stepControl('RESTORE', step)} disabled={busy}>
                                <Eye className="mr-1 h-4 w-4" aria-hidden /> Restore
                              </Button>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}

                {trajectory.changeSummary && (
                  <details className="mt-4 rounded-lg border border-border bg-background px-4 py-3">
                    <summary className="cursor-pointer text-sm font-medium text-foreground">What changed in version {trajectory.version}</summary>
                    <ChangeSummary summary={trajectory.changeSummary} />
                  </details>
                )}
              </>
            )}
          </section>

          {/* Twin anchor + history */}
          <section aria-label="Verification and history" className="mt-6 rounded-xl border border-border bg-card p-5 sm:p-6">
            <h2 className="font-display text-lg font-semibold text-foreground">Verification and history</h2>
            <p className="mt-2 text-xs text-muted-foreground">
              {detail.twinAnchor
                ? `The latest trajectory was computed against verified twin snapshot v${detail.twinAnchor.version} for this scope (fingerprint ${detail.twinAnchor.stateFingerprint.slice(0, 12)}…).`
                : 'No verified twin snapshot exists for this scope yet — open the Learning intelligence hub to build one.'}
            </p>
            <button
              type="button"
              className="mt-3 flex min-h-[44px] w-full items-center justify-between rounded-lg border border-border bg-background px-4 text-left text-sm font-medium text-foreground"
              aria-expanded={eventsOpen}
              onClick={() => setEventsOpen(o => !o)}
            >
              Goal history ({detail.events.length} recorded changes)
              <ChevronDown className={eventsOpen ? 'h-4 w-4' : 'h-4 w-4 rotate-180'} aria-hidden />
            </button>
            {eventsOpen && (
              <ul className="mt-3 space-y-2">
                {detail.events.length === 0 && <li className="text-xs text-muted-foreground">No changes recorded yet.</li>}
                {detail.events.map(e => (
                  <EventRow key={e.id} event={e} />
                ))}
              </ul>
            )}
            <details className="mt-4 rounded-lg border border-border bg-background px-4 py-3">
              <summary className="cursor-pointer text-sm font-medium text-foreground">How FuturePath works</summary>
              <div className="mt-2 space-y-1.5 text-xs text-muted-foreground">
                {Object.values(detail.semantics).map((note, i) => (
                  <p key={i}>{note}</p>
                ))}
              </div>
            </details>
          </section>
        </>
      )}

      {/* Edit stated details */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto bg-card" data-testid="futurepath-edit-dialog">
          <DialogHeader>
            <DialogTitle>Edit your stated details</DialogTitle>
            <DialogDescription>Everything here stays your own statement — nothing is inferred.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-2">
            <div className="grid gap-2">
              <Label htmlFor="fp-edit-title">Target</Label>
              <Input id="fp-edit-title" value={editTitle} onChange={e => setEditTitle(e.target.value)} maxLength={140} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="fp-edit-motivation">Why this goal matters to you (optional)</Label>
              <Textarea id="fp-edit-motivation" value={editMotivation} onChange={e => setEditMotivation(e.target.value)} maxLength={600} rows={2} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="fp-edit-outcome">What done looks like (optional)</Label>
              <Textarea id="fp-edit-outcome" value={editOutcome} onChange={e => setEditOutcome(e.target.value)} maxLength={600} rows={2} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="fp-edit-deadline">Deadline (optional — shown as days remaining only)</Label>
              <Input id="fp-edit-deadline" type="date" value={editDeadline} onChange={e => setEditDeadline(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" className="min-h-[44px]" onClick={() => setEditOpen(false)}>
              Cancel
            </Button>
            <Button className="min-h-[44px] bg-gold text-black hover:bg-gold/90" onClick={saveEdit} disabled={busy || editTitle.trim().length < 3}>
              Save changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AddRequirementDialog
        open={addReqOpen}
        onOpenChange={setAddReqOpen}
        goalId={goalId}
        domain={(goal.domain as 'EXAM' | 'ACADEMIC') ?? 'EXAM'}
        scopeKey={goal.scopeKey ?? ''}
        onAdded={() =>
          withBusy(async () => {
            setAddReqOpen(false)
            await load()
          })
        }
      />
    </div>
  )
}

function StepRow({
  step,
  busy,
  isActive,
  firstInStage,
  lastInStage,
  onMove,
  onDismiss,
}: {
  step: FuturePathStepDTO
  busy: boolean
  isActive: boolean
  firstInStage: boolean
  lastInStage: boolean
  onMove: (dir: 'up' | 'down') => void
  onDismiss: () => void
}) {
  return (
    <li className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-border bg-card px-4 py-3" data-testid="futurepath-step-row">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-foreground">{step.label}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">{step.reason}</p>
      </div>
      {isActive && (
        <div className="flex shrink-0 items-center gap-1">
          {step.href && (
            <Button
              variant="outline"
              size="sm"
              className="min-h-[44px] border-gold/40 text-gold hover:bg-gold/10"
              onClick={() => {
                window.location.hash = step.href as string
              }}
              data-testid="futurepath-step-begin"
            >
              Begin
            </Button>
          )}
          <Button variant="ghost" size="sm" className="min-h-[44px] px-2" aria-label="Move step up" onClick={() => onMove('up')} disabled={busy || firstInStage}>
            <ArrowUp className="h-4 w-4" aria-hidden />
          </Button>
          <Button variant="ghost" size="sm" className="min-h-[44px] px-2" aria-label="Move step down" onClick={() => onMove('down')} disabled={busy || lastInStage}>
            <ArrowDown className="h-4 w-4" aria-hidden />
          </Button>
          <Button variant="ghost" size="sm" className="min-h-[44px] px-2 text-muted-foreground" aria-label={`Dismiss step: ${step.label}`} onClick={onDismiss} disabled={busy}>
            <EyeOff className="h-4 w-4" aria-hidden />
          </Button>
        </div>
      )}
    </li>
  )
}

function ChangeSummary({ summary }: { summary: NonNullable<FuturePathTrajectoryDTO['changeSummary']> }) {
  const parts: string[] = []
  for (const a of summary.requirementsAdded) parts.push(`Requirement added: ${a.label ?? a.nodeId}`)
  for (const r of summary.requirementsRemoved) parts.push(`Requirement removed: ${r.label ?? r.nodeId}`)
  for (const c of summary.stateChanges) parts.push(`Evidence changed: ${c.nodeId} — ${c.from} → ${c.to}`)
  for (const s of summary.stepsAdded) parts.push(`Step added: ${s.key}`)
  for (const s of summary.stepsRemoved) parts.push(`Step removed: ${s.key}`)
  for (const d of summary.dismissedByLearner) parts.push(`You dismissed a step (${d})`)
  for (const r of summary.restoredByLearner) parts.push(`You restored a step (${r})`)
  for (const r of summary.reorderedByLearner) parts.push(`You reordered a step (${r})`)
  if (summary.algorithmVersionFrom !== null && summary.algorithmVersionFrom !== summary.algorithmVersionTo) {
    parts.push(`Trajectory algorithm upgraded (v${summary.algorithmVersionFrom} → v${summary.algorithmVersionTo})`)
  }
  if (summary.truncated) parts.push('…and more changes (list truncated)')
  return (
    <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
      {parts.length === 0 && <li>No factual changes were recorded for this version.</li>}
      {parts.slice(0, 20).map((p, i) => (
        <li key={i}>{p}</li>
      ))}
      {parts.length > 20 && <li>…{parts.length - 20} more recorded changes.</li>}
    </ul>
  )
}

function EventRow({ event }: { event: FuturePathGoalEventDTO }) {
  const label = EVENT_LABELS[event.kind] ?? event.kind
  const detailBits: string[] = []
  const d = event.detail
  if (d) {
    if (typeof d.title === 'string') detailBits.push(`“${d.title}”`)
    if (typeof d.label === 'string') detailBits.push(String(d.label))
    if (typeof d.from === 'string' && typeof d.to === 'string') detailBits.push(`${d.from} → ${d.to}`)
    if (d.hasDeadline === true) detailBits.push('with a deadline')
  }
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background px-4 py-2">
      <span className="text-xs text-foreground">
        {label}
        {detailBits.length > 0 ? ` — ${detailBits.join(' · ')}` : ''}
      </span>
      <span className="text-xs text-muted-foreground">{new Date(event.createdAt).toLocaleString()}</span>
    </li>
  )
}

// Requirement picker over the REAL catalogue trees (no free-text concepts, no
// invented equivalences). The graph endpoint serves the tree for the goal's own
// scope; the learner picks topic rows only.
function AddRequirementDialog({
  open,
  onOpenChange,
  goalId,
  domain,
  scopeKey,
  onAdded,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  goalId: string
  domain: 'EXAM' | 'ACADEMIC'
  scopeKey: string
  onAdded: () => Promise<void>
}) {
  const guestId = useAppStore(s => s.guestId)
  const [search, setSearch] = useState('')
  const [topics, setTopics] = useState<Array<{ nodeId: string; label: string; unit: string }>>([])
  const [loadingTree, setLoadingTree] = useState(false)
  const [treeError, setTreeError] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    if (!open || !guestId || !scopeKey) return
    let cancelled = false
    setLoadingTree(true)
    setTreeError(null)
    api
      .learningGraph(guestId, domain === 'EXAM' ? { domain, examSlug: scopeKey, tz: learnerTimezone() } : { domain, courseSlug: scopeKey, tz: learnerTimezone() })
      .then(res => {
        if (cancelled) return
        const map = res.map
        const rows: Array<{ nodeId: string; label: string; unit: string }> = []
        const walk = (node: { kind?: string; nodeId?: string; label?: string; children?: unknown[] }) => {
          if ((node.kind === 'TOPIC' || node.kind === 'ACADEMIC_TOPIC') && node.nodeId && node.label) {
            rows.push({ nodeId: node.nodeId, label: node.label, unit: '' })
          }
          if (Array.isArray(node.children)) for (const child of node.children) walk(child as { kind?: string; nodeId?: string; label?: string; children?: unknown[] })
        }
        if (map.tree) walk(map.tree as unknown as { kind?: string; nodeId?: string; label?: string; children?: unknown[] })
        setTopics(rows)
      })
      .catch(() => {
        if (!cancelled) setTreeError('The curriculum tree could not be loaded. Try again.')
      })
      .finally(() => {
        if (!cancelled) setLoadingTree(false)
      })
    return () => {
      cancelled = true
    }
  }, [open, guestId, domain, scopeKey])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return topics.slice(0, 60)
    return topics.filter(t => t.label.toLowerCase().includes(q)).slice(0, 60)
  }, [topics, search])

  const add = async (nodeId: string) => {
    if (!guestId) return
    setAdding(true)
    setNotice(null)
    try {
      await api.futurePathAddRequirement(guestId, goalId, nodeId, learnerTimezone())
      await onAdded()
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'That did not work — please try again.')
    } finally {
      setAdding(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90vh] max-w-lg flex-col overflow-hidden bg-card" data-testid="futurepath-add-requirement-dialog">
        <DialogHeader>
          <DialogTitle>Add a requirement</DialogTitle>
          <DialogDescription>
            Pick a topic from the real {domain === 'EXAM' ? 'exam' : 'academic'} catalogue for this goal&apos;s scope. Requirements are your own statement — BEAN never
            invents them.
          </DialogDescription>
        </DialogHeader>
        <Input aria-label="Search topics in this scope" placeholder="Search topics…" value={search} onChange={e => setSearch(e.target.value)} className="mt-2" />
        {notice && (
          <p className="text-xs text-destructive" role="alert">
            {notice}
          </p>
        )}
        <div className="mt-2 min-h-0 flex-1 overflow-y-auto rounded-lg border border-border" style={{ maxHeight: '46vh' }}>
          {loadingTree && (
            <div className="p-4" role="status" aria-label="Loading topics">
              <Skeleton className="h-6 w-full" />
              <Skeleton className="mt-2 h-6 w-4/5" />
              <Skeleton className="mt-2 h-6 w-3/5" />
            </div>
          )}
          {treeError && (
            <p className="p-4 text-xs text-destructive" role="alert">
              {treeError}
            </p>
          )}
          {!loadingTree && !treeError && filtered.length === 0 && <p className="p-4 text-xs text-muted-foreground">No topics match this search.</p>}
          <ul className="divide-y divide-border">
            {filtered.map(t => (
              <li key={t.nodeId} className="flex items-center justify-between gap-2 px-4 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-sm text-foreground">{t.label}</p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="min-h-[44px] shrink-0 border-gold/40 text-gold hover:bg-gold/10"
                  onClick={() => void add(t.nodeId)}
                  disabled={adding}
                  aria-label={`Add requirement ${t.label}`}
                >
                  <Plus className="mr-1 h-4 w-4" aria-hidden /> Add
                </Button>
              </li>
            ))}
          </ul>
        </div>
        <p className="mt-2 flex items-center gap-1 text-xs text-muted-foreground">
          <Compass className="h-3.5 w-3.5" aria-hidden /> Requirements can also be reviewed on the knowledge map at any time.
        </p>
      </DialogContent>
    </Dialog>
  )
}
