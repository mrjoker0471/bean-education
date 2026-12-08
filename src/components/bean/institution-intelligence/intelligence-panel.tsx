'use client'

// ─── II-1 — the institution intelligence panel (aggregate-only) ──────────────
// Renders the institution-scoped intelligence payload for OWNER/ADMIN/
// INSTRUCTOR. Every value shown is a count, a distribution, an evidence-weighted
// ratio or a label snapshot — the panel has no way to display a member row
// because the payload structurally cannot carry one. Suppression (counts-only
// mode), exclusions, unknown states and provenance are all disclosed verbatim.

import { useCallback, useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import type { IiBandCounts, IiGroupPayload, IiOrganizationPayload } from '@/lib/institution-intelligence/dto'
import {
  ArrowLeft,
  BarChart3,
  ChevronRight,
  Clock,
  GraduationCap,
  Info,
  Loader2,
  RefreshCw,
  Users,
} from 'lucide-react'

const BAND_META: Array<{ key: keyof IiBandCounts; label: string; className: string }> = [
  { key: 'learning', label: 'Learning', className: 'bg-muted-foreground/60' },
  { key: 'developing', label: 'Developing', className: 'bg-amber-500/70' },
  { key: 'strong', label: 'Strong', className: 'bg-success/80' },
  { key: 'needsRevision', label: 'Needs revision', className: 'bg-destructive/70' },
  { key: 'insufficientEvidence', label: 'Insufficient evidence', className: 'bg-muted-foreground/30' },
]

function BandBars({ bands }: { bands: IiBandCounts }) {
  const total = Object.values(bands).reduce((a, b) => a + b, 0)
  return (
    <div data-testid="ii-band-bars" aria-label="Mastery band distribution for contributing members">
      <div className="flex h-2.5 w-full overflow-hidden rounded-full" role="img" aria-label={BAND_META.map(m => `${m.label}: ${bands[m.key]}`).join(', ')}>
        {BAND_META.map(m =>
          bands[m.key] > 0 ? (
            <div key={m.key} className={m.className} style={{ width: `${(bands[m.key] / total) * 100}%` }} />
          ) : null,
        )}
      </div>
      <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
        {BAND_META.map(m => (
          <span key={m.key}>
            {m.label}: <span className="font-medium text-foreground">{bands[m.key]}</span>
          </span>
        ))}
      </div>
    </div>
  )
}

function Stat({ label, value, testid }: { label: string; value: number | string; testid: string }) {
  return (
    <div className="rounded-lg border border-border bg-elevated p-3" data-testid={testid}>
      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-0.5 text-lg font-semibold text-foreground">{value}</p>
    </div>
  )
}

function SignalChip({ signal }: { signal: IiGroupPayload['attention'][number]['signal'] }) {
  const label =
    signal.direction === 'FEWER_SUPPORT_SIGNALS'
      ? 'Fewer support signals'
      : signal.direction === 'MORE_SUPPORT_SIGNALS'
        ? 'More support signals'
        : signal.direction === 'UNCHANGED'
          ? 'Unchanged'
          : 'Not enough history'
  const tone =
    signal.direction === 'FEWER_SUPPORT_SIGNALS'
      ? 'bg-success/15 text-success'
      : signal.direction === 'MORE_SUPPORT_SIGNALS'
        ? 'bg-destructive/15 text-destructive'
        : 'bg-muted text-muted-foreground'
  const days =
    signal.earliestDayKey && signal.latestDayKey
      ? ` (${signal.earliestDayKey} → ${signal.latestDayKey}: ${signal.earliestSupportSignals} → ${signal.latestSupportSignals})`
      : ''
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${tone}`} title={`Counts only — never a prediction${days}`}>
      {label}
    </span>
  )
}

function CoverageCard({ coverage }: { coverage: NonNullable<IiOrganizationPayload['coverage']> }) {
  return (
    <section className="rounded-lg border border-border bg-elevated p-4" data-testid="ii-coverage" aria-label="Curriculum and evidence coverage">
      <h3 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
        <BarChart3 className="h-4 w-4" aria-hidden /> Coverage and evidence
      </h3>
      <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
        {coverage.topicUniverse === 'ORG_CURRICULUM_PLUS_EVIDENCE'
          ? 'Topic universe: this institution\u2019s own courses + topics contributing members actually have evidence for.'
          : 'Topic universe: topics contributing members actually have evidence for (no institution\u2192exam binding exists).'}
      </p>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
        <Stat label="Topics with evidence" value={coverage.topicsWithEvidence} testid="ii-topics-with-evidence" />
        <Stat label="Unknown (no evidence)" value={coverage.topicsWithoutEvidence} testid="ii-topics-unknown" />
        <Stat label="Insufficient evidence" value={coverage.topicsWithInsufficientEvidence} testid="ii-topics-insufficient" />
        <Stat label="Distinct answers" value={coverage.totalDistinctEvidence} testid="ii-total-evidence" />
        <Stat label="Weighted accuracy" value={coverage.weightedAccuracyPct === null ? '—' : `${coverage.weightedAccuracyPct}%`} testid="ii-weighted-accuracy" />
        <Stat label="Topics in a band" value={coverage.topicsBanded} testid="ii-topics-banded" />
      </div>
      <div className="mt-3">
        <BandBars bands={coverage.bands} />
      </div>
    </section>
  )
}

export function IntelligencePanel({ orgId }: { orgId: string }) {
  const [payload, setPayload] = useState<IiOrganizationPayload | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selectedGroup, setSelectedGroup] = useState<{ id: string; name: string } | null>(null)

  const load = useCallback(() => {
    setLoading(true)
    setError(null)
    api
      .organizationIntelligence(orgId)
      .then(p => setPayload(p))
      .catch(err => setError(err instanceof Error ? err.message : 'Institution intelligence could not be loaded.'))
      .finally(() => setLoading(false))
  }, [orgId])

  useEffect(() => {
    const t = setTimeout(load, 0)
    return () => clearTimeout(t)
  }, [load])

  if (loading) {
    return (
      <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground" data-testid="ii-loading">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Loading institution intelligence…
      </div>
    )
  }
  if (error || !payload) {
    return (
      <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-4 text-sm text-destructive" role="alert" data-testid="ii-error">
        {error ?? 'Institution intelligence could not be loaded.'}
        <Button variant="outline" size="sm" className="mt-3 min-h-[44px]" onClick={load}>
          Try again
        </Button>
      </div>
    )
  }

  return (
    <div className="space-y-4" data-testid="ii-panel">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-foreground">Institution intelligence</h2>
        <Button variant="outline" size="sm" className="min-h-[44px]" onClick={load} data-testid="ii-refresh">
          <RefreshCw className="mr-2 h-3.5 w-3.5" aria-hidden /> Refresh
        </Button>
      </div>
      <p className="text-[11px] leading-relaxed text-muted-foreground">
        Aggregate views only — no individual member record, identity, goal or note is ever included. Computed{' '}
        {new Date(payload.generatedAt).toLocaleString()} · schema v{payload.schemaVersion} · algorithm v{payload.algorithmVersion}.
      </p>

      <div className="grid grid-cols-3 gap-2">
        <Stat label="Active members" value={payload.members.activeMembers} testid="ii-active-members" />
        <Stat label="Consenting contributors" value={payload.members.consentedMembers} testid="ii-consented-members" />
        <Stat label="Contributors with evidence" value={payload.members.membersWithEvidence} testid="ii-members-with-evidence" />
      </div>

      {!payload.detailAllowed ? (
        <section className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-4" data-testid="ii-suppressed" aria-label="Counts-only mode">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
            <Info className="h-4 w-4" aria-hidden /> Counts only — topic detail is suppressed
          </h3>
          <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">
            {payload.exclusions.cohortsBelowMinimum} cohort{payload.exclusions.cohortsBelowMinimum === 1 ? '' : 's'} below the privacy floor of 3
            contributing members with evidence {payload.exclusions.cohortsBelowMinimum === 1 ? 'is' : 'are'} excluded from every figure here, together
            with {payload.exclusions.consentedMembersOutsideQualifyingCohorts} consenting member
            {payload.exclusions.consentedMembersOutsideQualifyingCohorts === 1 ? '' : 's'} outside qualifying cohorts. Institution totals always equal
            exactly the sum of what is shown — nothing can be recovered by subtraction. Detail appears once at least one cohort reaches the floor.
          </p>
        </section>
      ) : null}

      {payload.coverage ? <CoverageCard coverage={payload.coverage} /> : null}

      {payload.attention.length > 0 ? (
        <section className="rounded-lg border border-border bg-elevated p-4" aria-label="Attention areas" data-testid="ii-attention">
          <h3 className="text-sm font-semibold text-foreground">Attention areas (ranked topics, not people)</h3>
          <ul className="mt-2 space-y-3">
            {payload.attention.map(a => (
              <li key={`${a.domain}:${a.refId}`} className="rounded-md border border-border/60 p-3" data-testid="ii-attention-item">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-medium text-foreground">
                    {a.label} <span className="text-[11px] text-muted-foreground">· {a.domain === 'EXAM' ? 'Exam bank' : 'Academic course'}</span>
                  </p>
                  <SignalChip signal={a.signal} />
                </div>
                <ul className="mt-1.5 list-disc pl-4 text-[11px] leading-relaxed text-muted-foreground">
                  {a.reasons.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
                <p className="mt-1.5 text-[11px] text-muted-foreground">
                  {a.learnersWithEvidence} member{a.learnersWithEvidence === 1 ? '' : 's'} · {a.distinctEvidence} distinct answers
                  {a.weightedAccuracyPct !== null ? ` · weighted accuracy ${a.weightedAccuracyPct}%` : ''}
                  {a.verifiedBank !== null ? ` · ${a.verifiedBank} verified bank questions` : ''}
                </p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="rounded-lg border border-border bg-elevated p-4" aria-label="Cohorts" data-testid="ii-cohorts">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
          <GraduationCap className="h-4 w-4" aria-hidden /> Cohorts ({payload.cohorts.qualifyingCount} of{' '}
          {payload.cohorts.activeCount + payload.cohorts.archivedCount} pass the privacy floor)
        </h3>
        {payload.cohorts.summaries.length === 0 ? (
          <p className="mt-2 text-[11px] text-muted-foreground">No cohorts exist yet — create one in “Groups & batches”.</p>
        ) : (
          <ul className="mt-2 space-y-2">
            {payload.cohorts.summaries.map(c => (
              <li key={c.groupId} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border/60 p-3" data-testid="ii-cohort-row">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-foreground">
                    {c.name} {c.status === 'ARCHIVED' ? <Badge variant="outline" className="ml-1 text-[10px]">Archived</Badge> : null}
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    {c.enrolledCount} enrolled · {c.consentedMembers} consenting · {c.membersWithEvidence} with evidence
                    {c.coverage?.weightedAccuracyPct !== undefined && c.coverage?.weightedAccuracyPct !== null
                      ? ` · weighted accuracy ${c.coverage.weightedAccuracyPct}%`
                      : ''}
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="min-h-[44px]"
                  onClick={() => setSelectedGroup({ id: c.groupId, name: c.name })}
                  data-testid={`ii-cohort-open-${c.groupId}`}
                  aria-label={`Open cohort intelligence for ${c.name}`}
                >
                  Cohort view <ChevronRight className="ml-1 h-3.5 w-3.5" aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        )}
        {payload.cohorts.summariesTruncated ? (
          <p className="mt-2 text-[11px] text-muted-foreground">Showing the first 100 cohorts by name — the list is truncated.</p>
        ) : null}
      </section>

      <section className="rounded-lg border border-border bg-elevated p-4" aria-label="Trend from daily snapshots" data-testid="ii-trend">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
          <Clock className="h-4 w-4" aria-hidden /> Progress over time
        </h3>
        {payload.trend.trendAvailable ? (
          <ul className="mt-2 space-y-1.5">
            {payload.trend.points.map(p => (
              <li key={p.dayKey} className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-background/60 px-3 py-2 text-[11px] text-muted-foreground" data-testid="ii-trend-point">
                <span className="font-medium text-foreground">{p.dayKey}</span>
                <span>
                  {p.weightedAccuracyPct === null ? '—' : `${p.weightedAccuracyPct}%`} weighted accuracy · {p.topicsWithEvidence} topics ·{' '}
                  {p.totalDistinctEvidence} answers
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">{payload.trend.note}</p>
        )}
      </section>

      <section className="rounded-lg border border-border bg-elevated p-4" aria-label="Recent activity" data-testid="ii-activity">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
          <Users className="h-4 w-4" aria-hidden /> Activity (last {payload.activity.windowDays} days)
        </h3>
        <div className="mt-3 grid grid-cols-3 gap-2">
          <Stat label="Active contributors in window" value={payload.activity.activeLearnersInWindow} testid="ii-active-window" />
          <Stat label="Submitted attempts in window" value={payload.activity.submittedAttemptsInWindow} testid="ii-attempts-window" />
          <Stat label="Submitted attempts total" value={payload.activity.submittedAttemptsTotal} testid="ii-attempts-total" />
        </div>
      </section>

      <details className="rounded-lg border border-border bg-elevated p-4" data-testid="ii-semantics">
        <summary className="cursor-pointer text-sm font-semibold text-foreground">How these numbers work (provenance & rules)</summary>
        <ul className="mt-2 list-disc space-y-1.5 pl-4 text-[11px] leading-relaxed text-muted-foreground">
          <li>{payload.semantics.rollUpNote}</li>
          <li>{payload.semantics.cohortMinimumNote}</li>
          <li>{payload.semantics.consentNote}</li>
          <li>{payload.semantics.evidenceWeightedNote}</li>
          <li>{payload.semantics.coverageNote}</li>
          <li>{payload.semantics.examUniverseNote}</li>
          <li>{payload.semantics.academicUniverseNote}</li>
          <li>{payload.semantics.attentionNote}</li>
          <li>{payload.semantics.signalNote}</li>
          <li>{payload.semantics.trendNote}</li>
          <li>{payload.semantics.masteryReadOnlyNote}</li>
          <li>{payload.semantics.goalsNote}</li>
          <li>{payload.semantics.simulationsNote}</li>
        </ul>
      </details>

      {selectedGroup ? (
        <GroupIntelligencePanel
          orgId={orgId}
          groupId={selectedGroup.id}
          groupName={selectedGroup.name}
          onBack={() => setSelectedGroup(null)}
        />
      ) : null}
    </div>
  )
}

function GroupIntelligencePanel({
  orgId,
  groupId,
  groupName,
  onBack,
}: {
  orgId: string
  groupId: string
  groupName: string
  onBack: () => void
}) {
  const [payload, setPayload] = useState<IiGroupPayload | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(() => {
    setLoading(true)
    setError(null)
    api
      .organizationCohortIntelligence(orgId, groupId)
      .then(p => setPayload(p))
      .catch(err => setError(err instanceof Error ? err.message : 'Cohort intelligence could not be loaded.'))
      .finally(() => setLoading(false))
  }, [orgId, groupId])

  useEffect(() => {
    const t = setTimeout(load, 0)
    return () => clearTimeout(t)
  }, [load])

  return (
    <section className="rounded-lg border-2 border-border bg-background p-4" data-testid="ii-group-panel" aria-label={`Cohort intelligence for ${groupName}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-foreground">Cohort: {groupName}</h2>
        <Button variant="outline" size="sm" className="min-h-[44px]" onClick={onBack} data-testid="ii-group-back">
          <ArrowLeft className="mr-2 h-3.5 w-3.5" aria-hidden /> Back to institution view
        </Button>
      </div>
      {loading ? (
        <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground" data-testid="ii-group-loading">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Loading cohort intelligence…
        </div>
      ) : error || !payload ? (
        <div className="mt-3 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive" role="alert" data-testid="ii-group-error">
          {error ?? 'Cohort intelligence could not be loaded.'}
          <Button variant="outline" size="sm" className="mt-2 min-h-[44px]" onClick={load}>
            Try again
          </Button>
        </div>
      ) : (
        <div className="mt-3 space-y-4">
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            {payload.group.status === 'ARCHIVED' ? 'Archived cohort · ' : ''}
            {payload.group.academicYear ? `${payload.group.academicYear} · ` : ''}
            {payload.group.programmeLabel ? `${payload.group.programmeLabel} · ` : ''}
            Computed {new Date(payload.generatedAt).toLocaleString()} · schema v{payload.schemaVersion} · algorithm v{payload.algorithmVersion}.
          </p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat label="Enrolled" value={payload.cohort.enrolledCount} testid="ii-group-enrolled" />
            <Stat label="Consenting" value={payload.cohort.consentedMembers} testid="ii-group-consented" />
            <Stat label="With evidence" value={payload.cohort.membersWithEvidence} testid="ii-group-with-evidence" />
            <Stat label="Privacy floor" value={payload.cohort.cohortMinimum} testid="ii-group-floor" />
          </div>
          {!payload.cohort.topicDetailAllowed ? (
            <div className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-3" data-testid="ii-group-suppressed">
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                Counts only — this cohort includes {payload.cohort.membersWithEvidence} contributing member
                {payload.cohort.membersWithEvidence === 1 ? '' : 's'} with evidence, below the privacy floor of {payload.cohort.cohortMinimum}. Topic
                detail appears once the floor is reached. This cohort is excluded from every institution-level figure in the meantime.
              </p>
            </div>
          ) : null}
          {payload.coverage ? <CoverageCard coverage={payload.coverage} /> : null}
          {payload.attention.length > 0 ? (
            <section aria-label="Cohort attention areas" data-testid="ii-group-attention">
              <h3 className="text-sm font-semibold text-foreground">Attention areas (ranked topics, not people)</h3>
              <ul className="mt-2 space-y-3">
                {payload.attention.map(a => (
                  <li key={`${a.domain}:${a.refId}`} className="rounded-md border border-border/60 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-medium text-foreground">{a.label}</p>
                      <SignalChip signal={a.signal} />
                    </div>
                    <ul className="mt-1.5 list-disc pl-4 text-[11px] leading-relaxed text-muted-foreground">
                      {a.reasons.map((r, i) => (
                        <li key={i}>{r}</li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          <section aria-label="Cohort trend" data-testid="ii-group-trend">
            <h3 className="text-sm font-semibold text-foreground">Progress over time</h3>
            {payload.trend.trendAvailable ? (
              <ul className="mt-2 space-y-1.5">
                {payload.trend.points.map(p => (
                  <li key={p.dayKey} className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-elevated px-3 py-2 text-[11px] text-muted-foreground">
                    <span className="font-medium text-foreground">{p.dayKey}</span>
                    <span>
                      {p.weightedAccuracyPct === null ? '—' : `${p.weightedAccuracyPct}%`} weighted accuracy · {p.topicsWithEvidence} topics ·{' '}
                      {p.totalDistinctEvidence} answers
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">{payload.trend.note}</p>
            )}
          </section>
          <details className="rounded-lg border border-border bg-elevated p-4" data-testid="ii-group-semantics">
            <summary className="cursor-pointer text-sm font-semibold text-foreground">How these numbers work (provenance & rules)</summary>
            <ul className="mt-2 list-disc space-y-1.5 pl-4 text-[11px] leading-relaxed text-muted-foreground">
              <li>{payload.semantics.rollUpNote}</li>
              <li>{payload.semantics.cohortMinimumNote}</li>
              <li>{payload.semantics.consentNote}</li>
              <li>{payload.semantics.masteryReadOnlyNote}</li>
              <li>{payload.semantics.goalsNote}</li>
            </ul>
          </details>
        </div>
      )}
    </section>
  )
}
