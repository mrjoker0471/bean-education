'use client'

// ─── Learning Digital Twin (LEARNING-DIGITAL-TWIN-1) ──────────────────────────
// The verified, versioned picture of what the learner's evidence actually
// shows — one connected section of the existing #/learning hub, right below
// the Knowledge Map. Every number comes from the twin API (real records via
// the existing deterministic engines); thin data shows honest empty states.
//
// Honesty doctrine (same as the rest of the learning hub):
//   • Five categories, text always (never colour alone), no invented progress.
//   • Reproducibility is stated plainly: an identical recomputation says
//     "reproduced from the same source evidence"; a changed source records one
//     new version with a factual diff.
//   • Missing evidence is never zero mastery; unassessable topics are said so.
//   • No internal infrastructure, availability or fallback-mode language
//     anywhere in the UI copy.

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { EmptyState } from '@/components/bean/empty-state'
import { Compass, FileText, Fingerprint, Layers, RotateCcw } from 'lucide-react'
import { api, learnerTimezone } from '@/lib/api'
import { TWIN_SEMANTICS, type LearningTwinResponseDTO, type TwinDomain, type TwinTopicCategory, type TwinTopicNodeDTO } from '@/lib/learning/twin-dto'

const LEARNER_TZ = learnerTimezone()

// Twin category presentation metadata — text always, never colour alone.
const TWIN_CATEGORY_META: Record<TwinTopicCategory, { label: string; className: string; explanation: string }> = {
  DEMONSTRATED: {
    label: 'Demonstrated',
    className: 'border-success/40 text-success bg-success/10',
    explanation: 'Banded mastery backed by enough distinct answered questions.',
  },
  REGRESSED: {
    label: 'Regressed',
    className: 'border-destructive bg-destructive/20 text-destructive',
    explanation: 'Previously in a band; the most recent attempt fell below the developing threshold.',
  },
  INSUFFICIENT_EVIDENCE: {
    label: 'Thin evidence',
    className: 'border-border text-muted-foreground bg-muted',
    explanation: 'Some answers exist, but fewer than the 5 distinct questions a band requires — never treated as zero mastery.',
  },
  NOT_ASSESSED: {
    label: 'Not assessed',
    className: 'border-border text-muted-foreground bg-muted',
    explanation: 'No evidence gathered yet — nothing is claimed about this topic.',
  },
  NOT_ASSESSABLE: {
    label: 'Not assessable',
    className: 'border-border text-muted-foreground bg-muted',
    explanation: 'No verified questions exist for this topic, so no instrument can assess it today.',
  },
}

const CATEGORY_ORDER: TwinTopicCategory[] = [
  'DEMONSTRATED',
  'REGRESSED',
  'INSUFFICIENT_EVIDENCE',
  'NOT_ASSESSED',
  'NOT_ASSESSABLE',
]

type CategoryFilter = 'ALL' | TwinTopicCategory

function shortFingerprint(fp: string): string {
  return fp.slice(0, 12)
}

function provenanceLine(topic: TwinTopicNodeDTO): string | null {
  const p = topic.provenance
  if (!p) return null
  const parts: string[] = [`${p.distinctEvidence} distinct question${p.distinctEvidence === 1 ? '' : 's'} answered`]
  if (p.accuracyPct !== null) parts.push(`${p.accuracyPct}% accuracy`)
  parts.push(`${p.attemptCount} attempt${p.attemptCount === 1 ? '' : 's'}`)
  if (p.lastActivityAt) parts.push(`last activity ${new Date(p.lastActivityAt).toLocaleDateString('en-IN', { year: 'numeric', month: 'short', day: 'numeric' })}`)
  return parts.join(' · ')
}

function TwinTopicRow({ topic }: { topic: TwinTopicNodeDTO }) {
  const meta = TWIN_CATEGORY_META[topic.category]
  const line = provenanceLine(topic)
  return (
    <li className="rounded-lg border border-border bg-elevated px-3 py-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="min-w-0 truncate text-sm font-medium text-foreground">{topic.label}</span>
        <Badge variant="outline" className={meta.className}>
          {meta.label}
        </Badge>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        {line ?? meta.explanation}
        {!topic.assessable && topic.category !== 'NOT_ASSESSABLE' && (
          <> · No verified questions exist for this topic right now.</>
        )}
      </p>
      {topic.provenance?.statusReason && (
        <p className="mt-1 text-xs italic text-muted-foreground/80">{topic.provenance.statusReason}</p>
      )}
    </li>
  )
}

export function TwinSection({ guestId }: { guestId: string }) {
  const [domain, setDomain] = useState<TwinDomain>('EXAM')
  const [data, setData] = useState<LearningTwinResponseDTO | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [filter, setFilter] = useState<CategoryFilter>('ALL')

  const loadTwin = useCallback(
    async (nextDomain: TwinDomain, scope?: string) => {
      setLoading(true)
      setLoadError(null)
      try {
        const opts: { domain: TwinDomain; examSlug?: string; courseSlug?: string; tz?: string } = { domain: nextDomain, tz: LEARNER_TZ }
        if (scope) {
          if (nextDomain === 'EXAM') opts.examSlug = scope
          else opts.courseSlug = scope
        }
        const r = await api.learningTwin(guestId, opts)
        setData(r)
      } catch (e) {
        setLoadError(e instanceof Error ? e.message : 'The learning twin could not be computed. Try again.')
      } finally {
        setLoading(false)
      }
    },
    [guestId],
  )

  useEffect(() => {
    void loadTwin('EXAM')
  }, [loadTwin])

  const switchDomain = (next: TwinDomain) => {
    if (next === domain) return
    setDomain(next)
    setFilter('ALL')
    void loadTwin(next)
  }

  const selectScope = (slug: string) => {
    void loadTwin(domain, slug)
  }

  const twin = data?.twin ?? null
  const state = twin?.state ?? null

  const visibleTopics = useMemo(() => {
    if (!state) return []
    return filter === 'ALL' ? state.topics : state.topics.filter(t => t.category === filter)
  }, [state, filter])

  const scopeOptions =
    domain === 'EXAM'
      ? (data?.exams ?? []).map(e => ({ value: e.slug, label: e.name }))
      : (data?.courses ?? []).map(c => ({ value: c.slug, label: c.title }))

  const selectedScopeKey = state?.scopeKey ?? ''
  const hasScopes = scopeOptions.length > 0
  const hasTopics = state !== null && state.topics.length > 0
  const changes = twin?.changes ?? null
  const changeCount =
    changes !== null
      ? changes.topicChanges.length + changes.catalogue.addedNodes.length + changes.catalogue.removedNodes.length + changes.catalogue.renamedNodes.length
      : 0

  const reproductionLabel = twin
    ? twin.version === 1
      ? 'First verified version'
      : twin.reproduced
        ? 'Reproduced from the same source evidence'
        : 'Source evidence changed — a new verified version was recorded'
    : ''

  return (
    <section aria-label="Learning Digital Twin" className="mt-6 rounded-xl border border-border bg-card p-5 sm:p-6">
      <div aria-live="polite" role="status" className="sr-only">
        {twin && !loading
          ? `Learning digital twin for ${state?.scopeLabel ?? 'the selected scope'}: version ${twin.version}, ${reproductionLabel}. ${state?.countsByCategory.DEMONSTRATED ?? 0} topics demonstrated, ${state?.countsByCategory.INSUFFICIENT_EVIDENCE ?? 0} with thin evidence, ${state?.countsByCategory.NOT_ASSESSED ?? 0} not assessed, ${state?.countsByCategory.NOT_ASSESSABLE ?? 0} not assessable.`
          : loading
            ? 'Loading the learning digital twin'
            : ''}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-foreground">
            <Fingerprint className="h-4 w-4 text-gold" aria-hidden /> Learning Digital Twin
          </h2>
          <p className="mt-1 max-w-2xl text-xs text-muted-foreground">
            A reproducible, versioned picture of what your evidence actually shows — recomputed from your real records, never claimed.
          </p>
        </div>
        <div role="group" aria-label="Twin curriculum domain" className="flex items-center gap-2">
          <Button variant={domain === 'EXAM' ? 'default' : 'ghost'} size="sm" aria-pressed={domain === 'EXAM'} onClick={() => switchDomain('EXAM')}>
            <Compass className="mr-1 h-3.5 w-3.5" aria-hidden /> Exam preparation
          </Button>
          <Button variant={domain === 'ACADEMIC' ? 'default' : 'ghost'} size="sm" aria-pressed={domain === 'ACADEMIC'} onClick={() => switchDomain('ACADEMIC')}>
            <FileText className="mr-1 h-3.5 w-3.5" aria-hidden /> Academic learning
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="mt-4 space-y-3" role="status" aria-label="Loading the learning digital twin">
          <Skeleton className="h-9 w-full max-w-sm" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-48 w-full" />
        </div>
      ) : loadError ? (
        <div className="mt-4">
          <EmptyState
            icon={RotateCcw}
            title="The learning twin could not be computed"
            description={loadError}
            actionLabel="Try again"
            onAction={() => void loadTwin(domain, selectedScopeKey || undefined)}
          />
        </div>
      ) : !twin || !state ? (
        <div className="mt-4">
          <EmptyState
            icon={Fingerprint}
            title="No twin scope available"
            description="A twin is computed for a published exam or an academic course. None is available right now."
          />
        </div>
      ) : (
        <div className="mt-4 space-y-4">
          {/* Scope selector */}
          {hasScopes && (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <label className="sr-only" htmlFor="learning-twin-scope">
                {domain === 'EXAM' ? 'Choose an exam for the twin' : 'Choose an academic course for the twin'}
              </label>
              <select
                id="learning-twin-scope"
                className="h-10 min-w-0 rounded-lg border border-border bg-elevated px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:max-w-xs"
                value={selectedScopeKey}
                onChange={e => selectScope(e.target.value)}
              >
                {scopeOptions.map(o => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
              {state.scopeTrust && (
                <Badge variant="outline" className="border-border bg-elevated text-muted-foreground">
                  {state.scopeTrust}
                </Badge>
              )}
            </div>
          )}

          {/* Version + reproducibility strip */}
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-hairline bg-elevated px-3 py-2.5 text-xs text-muted-foreground">
            <Badge variant="outline" className="border-gold/40 bg-gold/10 text-gold">
              Version {twin.version}
            </Badge>
            <span
              className="font-mono"
              title={`Full state fingerprint: ${twin.fingerprint}`}
              aria-label={`State fingerprint ${twin.fingerprint}`}
            >
              fp {shortFingerprint(twin.fingerprint)}…
            </span>
            <span className="inline-flex items-center gap-1.5" aria-hidden>
              <Layers className="h-3 w-3" />
              twin schema v{state.twinSchemaVersion} · algorithm v{state.twinAlgorithmVersion}
            </span>
            <span>{reproductionLabel}.</span>
            <span>
              {twin.reproduced
                ? `Re-verified against source evidence.`
                : `Recorded.`}
            </span>
          </div>

          {/* Category summary — counts by category, text always */}
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Twin category summary">
            {CATEGORY_ORDER.map(cat => (
              <Badge key={cat} variant="outline" className={TWIN_CATEGORY_META[cat].className}>
                <span className="font-semibold">{state.countsByCategory[cat]}</span>
                <span className="sr-only"> topics — </span>
                {TWIN_CATEGORY_META[cat].label}
              </Badge>
            ))}
            {state.coverage && (
              <Badge variant="outline" className="border-gold/40 bg-gold/10 text-gold">
                {state.coverage.weightedAccuracyPct !== null
                  ? `${state.coverage.weightedAccuracyPct}% evidence-weighted accuracy`
                  : 'No evidence-weighted accuracy yet'}
                <span className="sr-only"> — total correct over total distinct answered questions across demonstrated topics, not an average of topic percentages</span>
              </Badge>
            )}
            {state.unresolvedEvidenceCount > 0 && (
              <Badge variant="outline" className="border-destructive/40 bg-destructive/10 text-destructive">
                {state.unresolvedEvidenceCount} evidence record{state.unresolvedEvidenceCount === 1 ? '' : 's'} outside the current catalogue
                <span className="sr-only"> — preserved untouched; it simply has nowhere to appear</span>
              </Badge>
            )}
          </div>

          {/* Changes since the previous verified version */}
          {changes && (
            <details className="rounded-lg border border-border bg-elevated px-3 py-2.5">
              <summary className="cursor-pointer text-sm font-medium text-foreground">
                Changes since version {changes.fromVersion} ({changeCount} recorded)
              </summary>
              <div className="mt-2 space-y-2 text-xs text-muted-foreground">
                {changes.algorithmChanged && (
                  <p>The computation algorithm changed between these versions — differences may come from the upgrade rather than your evidence.</p>
                )}
                {changes.schemaChanged && <p>The twin state schema changed between these versions.</p>}
                {changes.catalogue.addedNodes.length > 0 && (
                  <p>
                    Curriculum: {changes.catalogue.addedNodes.length} node{changes.catalogue.addedNodes.length === 1 ? '' : 's'} added
                    {changes.catalogue.removedNodes.length > 0 && `, ${changes.catalogue.removedNodes.length} removed`}
                    {changes.catalogue.renamedNodes.length > 0 && `, ${changes.catalogue.renamedNodes.length} renamed`}
                    . Curriculum edits are recorded as catalogue changes, never as learner progress.
                  </p>
                )}
                {changes.catalogue.addedNodes.length === 0 && changes.catalogue.removedNodes.length === 0 && changes.catalogue.renamedNodes.length === 0 && (
                  <p>Curriculum inventory unchanged.</p>
                )}
                {changes.topicChanges.length === 0 && !changes.topicChangesTruncated && <p>No topic states changed.</p>}
                <ul className="space-y-1.5">
                  {changes.topicChanges.slice(0, 20).map(tc => (
                    <li key={tc.nodeId} className="rounded border border-border bg-card px-2.5 py-2">
                      <span className="font-medium text-foreground">{tc.label}</span>
                      <span className="ml-2 text-muted-foreground">
                        {TWIN_CATEGORY_META[tc.from.category].label} → {TWIN_CATEGORY_META[tc.to.category].label}
                      </span>
                      <span className="block">
                        {tc.from.distinctEvidence} → {tc.to.distinctEvidence} distinct answers
                        {tc.from.accuracyPct !== null && tc.to.accuracyPct !== null && `, ${tc.from.accuracyPct}% → ${tc.to.accuracyPct}% accuracy`}
                      </span>
                    </li>
                  ))}
                </ul>
                {changes.topicChangesTruncated && (
                  <p>Only the first {changes.topicChanges.length} topic changes are shown (bounded); the fingerprint covers the complete state.</p>
                )}
              </div>
            </details>
          )}

          {/* Topic explorer with category filter */}
          {hasTopics ? (
            <div>
              <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter twin topics by category">
                {(['ALL', ...CATEGORY_ORDER] as CategoryFilter[]).map(f => (
                  <Button
                    key={f}
                    variant={filter === f ? 'default' : 'ghost'}
                    size="sm"
                    aria-pressed={filter === f}
                    onClick={() => setFilter(f)}
                    className="min-h-[44px]"
                  >
                    {f === 'ALL' ? 'All topics' : TWIN_CATEGORY_META[f].label}
                  </Button>
                ))}
              </div>
              {visibleTopics.length === 0 ? (
                <p role="status" className="mt-3 rounded-lg border border-border bg-elevated px-3 py-3 text-sm text-muted-foreground">
                  No topics in this category for {state.scopeLabel}.
                </p>
              ) : (
                <ul className="mt-3 max-h-96 space-y-2 overflow-y-auto pr-1 [scrollbar-width:thin]">
                  {visibleTopics.map(t => (
                    <TwinTopicRow key={t.nodeId} topic={t} />
                  ))}
                </ul>
              )}
              {state.truncated && (
                <p role="status" className="mt-2 text-xs text-muted-foreground">
                  This scope is very large; the twin covers its first {state.topics.length} topics and says so honestly rather than truncating silently.
                </p>
              )}
            </div>
          ) : (
            <p role="status" className="rounded-lg border border-border bg-elevated px-3 py-3 text-sm text-muted-foreground">
              {state.scopeLabel} has no published topics yet — there is nothing to twin honestly.
            </p>
          )}

          {/* How this twin is computed */}
          <details className="rounded-lg border border-border bg-elevated px-3 py-2.5">
            <summary className="cursor-pointer text-sm font-medium text-foreground">How this twin is computed</summary>
            <div className="mt-2 space-y-2 text-xs text-muted-foreground">
              <p>{TWIN_SEMANTICS.source}</p>
              <p>{TWIN_SEMANTICS.categories}</p>
              <p>{TWIN_SEMANTICS.evidence}</p>
              <p>{TWIN_SEMANTICS.fingerprint}</p>
              <p>{TWIN_SEMANTICS.changes}</p>
            </div>
          </details>
        </div>
      )}
    </section>
  )
}
