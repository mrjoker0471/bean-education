'use client'

// ─── Coordinated AI Education Workforce (CAEW-1) — Study Conference section ───
// One connected section of the existing #/learning hub: the learner requests a
// governed study conference over their OWN twin evidence, and sees honest
// recommendations with their cited evidence, provenance and uncertainty.
//
// Honesty doctrine (the same as the rest of the learning hub):
//   • Recommendations are model-generated suggestions over deterministic
//     evidence — never mastery facts, never scores (the verbatim semantics
//     notes render on every state).
//   • INSUFFICIENT_EVIDENCE is an honest terminal state, never an error.
//   • Every recommendation shows the topics it cites and its confidence as
//     evidence-support strength (never learner ability).
//   • No internal infrastructure, model-provider or fallback language.

import { useCallback, useEffect, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { EmptyState } from '@/components/bean/empty-state'
import { AlertTriangle, CheckCircle2, CircleSlash, FileQuestion, Loader2, Users, RefreshCw } from 'lucide-react'
import { api, learnerTimezone } from '@/lib/api'
import type { StudyReviewListDTO, StudyReviewPayloadDTO, StrategyRecommendation } from '@/lib/workforce/contracts'

const LEARNER_TZ = learnerTimezone()

// Recommendation action presentation — text always, never colour alone.
const ACTION_META: Record<StrategyRecommendation['action'], { label: string; hint: string }> = {
  PRACTICE_TOPIC: { label: 'Practise', hint: 'Run practice questions on the cited topic.' },
  STRENGTHEN_EVIDENCE: { label: 'Strengthen evidence', hint: 'Answer more distinct verified questions — the topic is below the evidence floor for any band.' },
  REVIEW_MISTAKES: { label: 'Review mistakes', hint: 'Revisit your recorded mistakes for the topic.' },
  REVISE_TOPIC: { label: 'Revise', hint: 'Follow your existing revision schedule for the topic.' },
  PLAN_SESSION: { label: 'Plan a session', hint: 'Add a focused study session for the topic.' },
  ASK_TEACHER: { label: 'Ask a teacher', hint: 'Bring this topic to a class or teacher.' },
}

const CONFIDENCE_META: Record<StrategyRecommendation['confidence'], string> = {
  LOW: 'Low support from your evidence',
  MEDIUM: 'Moderate support from your evidence',
  HIGH: 'Strong support from your evidence',
}

function statusBadge(status: StudyReviewPayloadDTO['status']) {
  if (status === 'COMPLETED') {
    return <Badge className="border-success/40 bg-success/10 text-success">Review ready</Badge>
  }
  if (status === 'INSUFFICIENT_EVIDENCE') {
    return <Badge className="border-border bg-muted text-muted-foreground">Not enough evidence yet</Badge>
  }
  return <Badge className="border-destructive bg-destructive/20 text-destructive">Review unavailable</Badge>
}

function RecommendationRow({ rec, topicLabels }: { rec: StrategyRecommendation; topicLabels: Map<string, string> }) {
  const meta = ACTION_META[rec.action]
  return (
    <li className="rounded-lg border border-border bg-card/60 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium text-foreground">{meta.label}</span>
        <Badge variant="outline" className="text-xs">{CONFIDENCE_META[rec.confidence]}</Badge>
      </div>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{rec.rationale}</p>
      <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Cited evidence topics">
        {rec.evidenceRefIds.map(id => (
          <li key={id}>
            <Badge variant="outline" className="text-xs">
              {topicLabels.get(id) ?? 'Cited topic'}
            </Badge>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-muted-foreground/80">{meta.hint}</p>
      {rec.limitation ? <p className="mt-1 text-xs italic text-muted-foreground/80">Limitation: {rec.limitation}</p> : null}
    </li>
  )
}

export function WorkforceSection({ guestId }: { guestId: string }) {
  const [list, setList] = useState<StudyReviewListDTO | null>(null)
  const [loading, setLoading] = useState(true)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [review, setReview] = useState<{ reviewId: string; payload: StudyReviewPayloadDTO; reused: boolean } | null>(null)

  const loadHistory = useCallback(async () => {
    try {
      const data = await api.workforceStudyReviewList(guestId)
      setList(data)
    } catch {
      setList({ reviews: [], truncated: false })
    }
  }, [guestId])

  useEffect(() => {
    if (!guestId) return
    void loadHistory()
  }, [guestId, loadHistory])

  const openReview = useCallback(async (reviewId: string) => {
    setError(null)
    setRunning(true)
    try {
      const qs = new URLSearchParams({ guestId, reviewId })
      const payload = await api.get<StudyReviewPayloadDTO>(`/api/learning/workforce/study-review?${qs.toString()}`)
      setReview({ reviewId, payload, reused: false })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open the review.')
    } finally {
      setRunning(false)
    }
  }, [guestId])

  const runReview = useCallback(async () => {
    setError(null)
    setRunning(true)
    try {
      // Default scope: the whole EXAM catalogue (no slug filter) — the same
      // default the twin and knowledge map use when no scope is selected.
      const result = await api.workforceStudyReviewRun({ guestId, domain: 'EXAM', tz: LEARNER_TZ })
      setReview(result)
      void loadHistory()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The study review could not complete right now.')
    } finally {
      setRunning(false)
    }
  }, [guestId, loadHistory])

  const topicLabels = new Map<string, string>()
  if (review) {
    // Labels come from the twin the review cites — resolved from the review's
    // own summary when present (the payload carries no full topic list by
    // design; cited topics render by their nodeId slug tail).
    for (const rec of review.payload.recommendations) {
      for (const id of rec.evidenceRefIds) {
        if (!topicLabels.has(id)) topicLabels.set(id, id.split(':').pop() ?? id)
      }
    }
  }

  return (
    <section aria-labelledby="workforce-heading" className="mt-10">
      <div className="flex items-center gap-2">
        <Users className="h-5 w-5 text-gold" aria-hidden />
        <h2 id="workforce-heading" className="font-display text-xl font-semibold text-foreground">AI study conference</h2>
      </div>
      <p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted-foreground">
        A governed workforce conference: a deterministic evidence specialist assembles what your real attempts show, and
        a bounded advisor proposes study actions citing that evidence. Recommendations are suggestions over deterministic
        evidence — never scores, never changes to your records.
      </p>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button
          onClick={() => void runReview()}
          disabled={running}
          className="min-h-[44px] bg-gold text-primary-foreground hover:bg-gold-hover"
        >
          {running ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : <RefreshCw className="mr-2 h-4 w-4" aria-hidden />}
          {running ? 'Convening the conference…' : 'Request study conference'}
        </Button>
        {/* Honest status badge: rendered ONLY from a real terminal state — an
            open review or the owner's most recent stored review. Never a
            default that could read as a success before anything ran. */}
        {(() => {
          const status = review?.payload.status ?? (list && list.reviews.length > 0 ? list.reviews[0].status : null)
          return status ? statusBadge(status) : null
        })()}
      </div>
      <p aria-live="polite" className="sr-only">{running ? 'The study conference is running.' : error ?? ''}</p>

      {error ? (
        <Card className="mt-4 border-destructive/40">
          <CardContent className="flex items-start gap-2 p-4">
            <AlertTriangle className="mt-0.5 h-4 w-4 text-destructive" aria-hidden />
            <div>
              <p className="text-sm font-medium text-destructive" role="alert">{error}</p>
              <p className="mt-1 text-xs text-muted-foreground">Nothing was changed — you can safely try again.</p>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {running && !review ? (
        <div className="mt-4 space-y-2" aria-hidden>
          <Skeleton className="h-6 w-56" />
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
        </div>
      ) : null}

      {review ? (
        <Card className="mt-4">
          <CardContent className="p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-lg font-semibold text-foreground">{review.payload.request.scopeLabel}</h3>
              {review.reused ? <Badge variant="outline" className="text-xs">Reused your recent review — no new computation</Badge> : null}
            </div>

            {review.payload.status === 'FAILED' ? (
              <div className="mt-4 flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/5 p-4">
                <AlertTriangle className="mt-0.5 h-4 w-4 text-destructive" aria-hidden />
                <div className="text-sm text-muted-foreground">
                  <p className="font-medium text-destructive">The conference could not complete.</p>
                  <p className="mt-1">Reason class: {review.payload.uncertainty.failureReason}. Nothing was changed; try again later.</p>
                </div>
              </div>
            ) : null}

            {review.payload.status === 'INSUFFICIENT_EVIDENCE' ? (
              <div className="mt-4 flex items-start gap-2 rounded-lg border border-border bg-muted/40 p-4">
                <CircleSlash className="mt-0.5 h-4 w-4 text-muted-foreground" aria-hidden />
                <div className="text-sm text-muted-foreground">
                  <p className="font-medium text-foreground">Not enough evidence to convene a useful conference yet.</p>
                  <p className="mt-1">
                    {review.payload.evidenceSummary.topicsInBrief === 0
                      ? 'No topic in this scope has real submitted-attempt evidence yet — answer some verified questions first. Nothing is claimed about your ability.'
                      : `The advisor produced no grounded actions (${review.payload.uncertainty.droppedUnresolved} ungrounded suggestion(s) were dropped honestly). Try again after more practice.`}
                  </p>
                </div>
              </div>
            ) : null}

            {review.payload.status === 'COMPLETED' && review.payload.recommendations.length > 0 ? (
              <ul className="mt-4 space-y-3">
                {review.payload.recommendations.map((rec, i) => (
                  <RecommendationRow key={`${rec.action}-${i}`} rec={rec} topicLabels={topicLabels} />
                ))}
              </ul>
            ) : null}

            {review.payload.uncertainty.unknowns.length > 0 ? (
              <div className="mt-4 rounded-lg border border-border bg-muted/30 p-4">
                <p className="flex items-center gap-2 text-sm font-medium text-foreground">
                  <FileQuestion className="h-4 w-4" aria-hidden /> What the conference could not determine
                </p>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                  {review.payload.uncertainty.unknowns.map((u, i) => <li key={i}>{u}</li>)}
                </ul>
              </div>
            ) : null}

            <div className="mt-4 rounded-lg border border-border bg-muted/30 p-4 text-xs leading-relaxed text-muted-foreground">
              <p className="flex items-center gap-2 font-medium text-foreground"><CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> How this conference works</p>
              <p className="mt-2">{review.payload.semanticsNotes.modelAssistance}</p>
              <p className="mt-1">{review.payload.semanticsNotes.evidenceSource}</p>
              <p className="mt-1">{review.payload.semanticsNotes.humanDecision}</p>
              <p className="mt-1">{review.payload.semanticsNotes.boundedDelegation}</p>
              <p className="mt-2">
                Evidence digest <span className="font-mono">{review.payload.evidenceSummary.evidenceDigest.slice(0, 16)}…</span> · twin
                version {review.payload.twin.version} · algorithm {review.payload.provenance.workforceContractVersion} · model calls
                {' '}<span>{review.payload.provenance.modelCallCount}</span>
              </p>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {list === null && !running ? (
        <div className="mt-4 space-y-2" aria-hidden>
          <Skeleton className="h-6 w-40" />
          <Skeleton className="h-16 w-full" />
        </div>
      ) : null}

      {list && list.reviews.length === 0 && !review ? (
        <div className="mt-4">
          <EmptyState
            icon={Users}
            title="No study conferences yet"
            description="Request your first conference above. It reads only your own evidence, changes nothing, and shows its reasoning honestly."
          />
        </div>
      ) : null}

      {list && list.reviews.length > 0 ? (
        <div className="mt-4">
          <h3 className="text-sm font-medium text-foreground">Recent conferences</h3>
          <ul className="mt-2 max-h-96 space-y-2 overflow-y-auto pr-1 bean-scroll">
            {list.reviews.map(r => (
              <li key={r.id}>
                <button
                  type="button"
                  onClick={() => void openReview(r.id)}
                  className="flex min-h-[44px] w-full flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card/60 px-4 py-2 text-left transition-colors hover:bg-muted/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold"
                >
                  <span className="text-sm font-medium text-foreground">{r.scopeLabel}</span>
                  <span className="flex items-center gap-2 text-xs text-muted-foreground">
                    {r.status === 'COMPLETED' ? 'Ready' : r.status === 'INSUFFICIENT_EVIDENCE' ? 'Thin evidence' : 'Unavailable'}
                    · {new Date(r.createdAt).toLocaleDateString('en-IN', { year: 'numeric', month: 'short', day: 'numeric' })}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {list.truncated ? <p className="mt-1 text-xs text-muted-foreground">Showing the {list.reviews.length} most recent conferences.</p> : null}
        </div>
      ) : null}
    </section>
  )
}
