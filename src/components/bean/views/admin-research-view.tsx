'use client'

// ─── ERI-1 — governed research insights workspace (#/admin/research) ──────────
// An internal, aggregate-first research preview over a SEPARATE purpose-specific
// learner consent (RESEARCH_LEARNING_EVIDENCE_SHARE). The question catalogue is
// FIXED: three reviewed questions with fixed windows and fixed area definitions
// — no filters, no date ranges, no drill-down, no parameters exist. Outputs are
// counts and distributions only; cohorts below the research minimum are
// suppressed and disclosed as counts, never values. Every access is audited
// server-side. This surface never shows a per-learner row — the payload schema
// structurally cannot represent one, and the client trusts the schema gate.

import { useCallback, useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { EmptyState } from '@/components/bean/empty-state'
import { api } from '@/lib/api'
import { useAppStore } from '@/lib/store'
import type { ResearchInsightsPayload, ResearchQuestionCatalogueEntry, ResearchQuestionsPayload } from '@/lib/research-intelligence/dto'
import { Loader2, Microscope, ShieldQuestion } from 'lucide-react'

function Num({ value }: { value: number }) {
  return <span className="tabular-nums">{value.toLocaleString()}</span>
}

function StateCountsRow({
  counts,
}: {
  counts: { learning: number; developing: number; strong: number; needsRevision: number; insufficientEvidence: number }
}) {
  return (
    <div className="grid grid-cols-5 gap-2 text-center text-[11px]" data-testid="research-state-counts">
      {(
        [
          ['Learning', counts.learning],
          ['Developing', counts.developing],
          ['Strong', counts.strong],
          ['Revision', counts.needsRevision],
          ['Insufficient', counts.insufficientEvidence],
        ] as const
      ).map(([label, value]) => (
        <div key={label} className="rounded-md border border-border bg-elevated p-1.5">
          <p className="font-semibold text-foreground">
            <Num value={value} />
          </p>
          <p className="text-muted-foreground">{label}</p>
        </div>
      ))}
    </div>
  )
}

export function AdminResearchView() {
  const authedStudent = useAppStore(s => s.authedStudent)
  const authChecked = useAppStore(s => s.authChecked)
  const isAdmin = authedStudent?.role === 'ADMIN'

  const [catalogue, setCatalogue] = useState<ResearchQuestionsPayload | null>(null)
  const [failedCatalogue, setFailedCatalogue] = useState<string | null>(null)
  const [selected, setSelected] = useState<ResearchQuestionCatalogueEntry | null>(null)
  const [insights, setInsights] = useState<ResearchInsightsPayload | null>(null)
  const [loadingInsights, setLoadingInsights] = useState(false)
  const [insightsError, setInsightsError] = useState<string | null>(null)

  const loadCatalogue = useCallback(() => {
    setCatalogue(null)
    setFailedCatalogue(null)
    api
      .researchQuestions()
      .then(setCatalogue)
      .catch(err => setFailedCatalogue(err instanceof Error ? err.message : 'The research catalogue could not be loaded.'))
  }, [])

  useEffect(() => {
    if (!authChecked || !isAdmin) return
    const t = setTimeout(() => loadCatalogue(), 0)
    return () => clearTimeout(t)
  }, [authChecked, isAdmin, loadCatalogue])

  const openQuestion = (q: ResearchQuestionCatalogueEntry) => {
    setSelected(q)
    setInsights(null)
    setInsightsError(null)
    setLoadingInsights(true)
    api
      .researchInsights(q.id)
      .then(setInsights)
      .catch(err => setInsightsError(err instanceof Error ? err.message : 'The research computation could not complete.'))
      .finally(() => setLoadingInsights(false))
  }

  if (!authChecked) {
    return (
      <div className="flex items-center gap-2 p-8 text-sm text-muted-foreground" aria-label="Education Research Intelligence">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Checking access…
      </div>
    )
  }
  if (!isAdmin) {
    return (
      <div aria-label="Education Research Intelligence">
        <EmptyState
          icon={ShieldQuestion}
          title="Administrators only"
          description="The governed research workspace is restricted to BEAN administrators."
        />
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5 p-4 sm:p-6" aria-label="Education Research Intelligence">
      <header className="space-y-1.5">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-gold">Governed research · aggregate-only</p>
        <h1 className="flex items-center gap-2 text-xl font-semibold text-foreground">
          <Microscope className="h-5 w-5 text-gold" aria-hidden /> Education Research Intelligence
        </h1>
        <p className="text-sm leading-relaxed text-muted-foreground">
          Fixed research questions over learners who separately granted the research purpose — aggregate patterns, never
          individual surveillance. There are no filters, date ranges or drill-downs: the catalogue below is the entire
          surface, every access is audited, and cohorts below the research minimum are suppressed and disclosed only as
          counts.
        </p>
      </header>

      {failedCatalogue ? (
        <p className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive" role="alert">
          {failedCatalogue}
        </p>
      ) : null}

      {!catalogue ? (
        <div className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Loading the fixed research catalogue…
        </div>
      ) : (
        <>
          <section aria-label="Fixed research questions" className="space-y-3">
            {catalogue.questions.map(q => (
              <div
                key={q.id}
                className={`rounded-xl border p-4 ${selected?.id === q.id ? 'border-gold/60 bg-elevated' : 'border-border bg-card'}`}
                data-testid={`research-question-${q.id}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-foreground">{q.title}</p>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{q.question}</p>
                  </div>
                  <Button
                    size="sm"
                    variant={selected?.id === q.id ? 'default' : 'outline'}
                    className="min-h-[44px]"
                    data-testid={`research-open-${q.id}`}
                    aria-expanded={selected?.id === q.id}
                    onClick={() => openQuestion(q)}
                  >
                    {selected?.id === q.id && loadingInsights ? (
                      <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" aria-hidden />
                    ) : null}
                    {selected?.id === q.id ? 'Recompute' : 'View aggregate'}
                  </Button>
                </div>
                <dl className="mt-3 grid gap-1.5 text-[11px] text-muted-foreground sm:grid-cols-2">
                  <div>
                    <dt className="font-medium text-foreground">Population</dt>
                    <dd>{q.populationDefinition}</dd>
                  </div>
                  <div>
                    <dt className="font-medium text-foreground">Observation window</dt>
                    <dd>{q.observationWindow}</dd>
                  </div>
                  <div>
                    <dt className="font-medium text-foreground">Missing evidence</dt>
                    <dd>{q.missingEvidenceTreatment}</dd>
                  </div>
                </dl>
                <details className="mt-2">
                  <summary className="cursor-pointer text-[11px] font-medium text-gold">Limitations</summary>
                  <ul className="mt-1 list-disc pl-4 text-[11px] leading-relaxed text-muted-foreground">
                    {q.limitations.map((l, i) => (
                      <li key={i}>{l}</li>
                    ))}
                  </ul>
                </details>
              </div>
            ))}
          </section>

          <section aria-label="Research output" aria-live="polite" className="space-y-3">
            {selected && loadingInsights ? (
              <div className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Computing the aggregate (read-only, consent re-read live)…
              </div>
            ) : null}
            {selected && insightsError ? (
              <p className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive" role="alert">
                {insightsError}
              </p>
            ) : null}
            {selected && insights && !loadingInsights ? (
              <div className="space-y-4 rounded-xl border border-border bg-card p-4" data-testid="research-insights-output">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-foreground">{insights.question.title}</p>
                  <Badge variant="outline" className="border-border text-muted-foreground">
                    schema v{insights.provenance.schemaVersion} · algorithm v{insights.provenance.algorithmVersion}
                  </Badge>
                </div>

                {/* Population + suppression facts (methodology, not findings) */}
                <div className="grid gap-2 sm:grid-cols-4" data-testid="research-population">
                  <div className="rounded-md border border-border bg-elevated p-2.5 text-center">
                    <p className="text-sm font-semibold text-foreground">
                      <Num value={insights.population.consentQualifiedLearners} />
                    </p>
                    <p className="text-[11px] text-muted-foreground">Consent-qualified learners</p>
                  </div>
                  <div className="rounded-md border border-border bg-elevated p-2.5 text-center">
                    <p className="text-sm font-semibold text-foreground">
                      <Num value={insights.population.learnersWithEvidence} />
                    </p>
                    <p className="text-[11px] text-muted-foreground">With linked evidence</p>
                  </div>
                  <div className="rounded-md border border-border bg-elevated p-2.5 text-center">
                    <p className="text-sm font-semibold text-foreground">
                      <Num value={insights.population.cohortMinimum} />
                    </p>
                    <p className="text-[11px] text-muted-foreground">Research minimum</p>
                  </div>
                  <div className="rounded-md border border-border bg-elevated p-2.5 text-center">
                    {insights.population.published ? (
                      <>
                        <p className="text-sm font-semibold text-success">Published</p>
                        <p className="text-[11px] text-muted-foreground">Cohort meets the minimum</p>
                      </>
                    ) : (
                      <>
                        <p className="text-sm font-semibold text-gold">SUPPRESSED</p>
                        <p className="text-[11px] text-muted-foreground">Below the research minimum — no values disclosed</p>
                      </>
                    )}
                  </div>
                </div>
                <p className="text-[11px] leading-relaxed text-muted-foreground">
                  Suppression: {insights.suppression.suppressedAreaRows} area row(s) below the minimum ·{' '}
                  {insights.suppression.suppressedWeekPoints} week point(s) suppressed ·{' '}
                  {insights.suppression.suppressedDomainRows} domain row(s) suppressed ·{' '}
                  {insights.suppression.areaRowsOmitted} qualifying row(s) beyond the bounded view ·{' '}
                  {insights.suppression.unresolvedEvidenceRows} evidence row(s) whose curriculum reference no longer
                  resolves (counted, never fabricated).
                </p>
                {insights.window ? (
                  <p className="text-[11px] text-muted-foreground">
                    Observation window: {insights.window.start} → {insights.window.end} ({insights.window.weeks} weeks,
                    Asia/Kolkata) — computed {new Date(insights.computedAt).toLocaleString()}
                  </p>
                ) : (
                  <p className="text-[11px] text-muted-foreground">
                    Current-state snapshot — computed {new Date(insights.computedAt).toLocaleString()}
                  </p>
                )}

                {/* RQ1 — area rows */}
                {insights.areaRows.length > 0 ? (
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-foreground">
                      Curriculum areas ({insights.areaRows.length} published ·{' '}
                      {insights.suppression.suppressedAreaRows + insights.suppression.areaRowsOmitted} withheld)
                    </p>
                    <div className="max-h-96 space-y-2 overflow-y-auto pr-1" data-testid="research-area-rows">
                      {insights.areaRows.map(r => (
                        <div key={`${r.domain}:${r.areaRef}`} className="rounded-lg border border-border bg-elevated p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-xs font-medium text-foreground">
                              {r.label} <span className="text-muted-foreground">· {r.groupName}</span>
                            </p>
                            <Badge variant="outline" className="border-border text-muted-foreground">
                              {r.learnersWithEvidence} learner(s) with evidence
                            </Badge>
                          </div>
                          <div className="mt-2">
                            <StateCountsRow counts={r.stateCounts} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}

                {/* RQ2 — domain distributions */}
                {insights.domainDistributions.length > 0 ? (
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-foreground">Mastery-state distribution by domain</p>
                    {insights.domainDistributions.map(d => (
                      <div key={d.domain} className="rounded-lg border border-border bg-elevated p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-xs font-medium text-foreground">
                            {d.domain === 'EXAM' ? 'Exam domain' : 'Academic domain'}
                          </p>
                          {d.published ? (
                            <Badge variant="outline" className="border-border text-muted-foreground">
                              {d.learnersWithEvidence} learner(s) · accuracy {d.weightedAccuracyPct ?? '—'}%
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="border-gold/40 bg-gold/10 text-gold">
                              Suppressed below the minimum
                            </Badge>
                          )}
                        </div>
                        <div className="mt-2">
                          <StateCountsRow counts={d.stateCounts} />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : null}

                {/* RQ3 — weekly activity */}
                {insights.weekPoints.length > 0 ? (
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-foreground">Evidence activity by week</p>
                    <div className="max-h-96 overflow-y-auto rounded-lg border border-border bg-elevated p-3 pr-1" data-testid="research-week-points">
                      <ul className="space-y-1 text-[11px] text-muted-foreground">
                        {insights.weekPoints.map(w => (
                          <li key={w.weekKey} className="flex items-center justify-between gap-2">
                            <span className="tabular-nums">
                              {w.weekStart} → {w.weekEnd}
                            </span>
                            {w.published ? (
                              <span className="text-foreground">
                                <Num value={w.learnersWithActivity} /> learner(s) · <Num value={w.activityRows} /> row(s)
                              </span>
                            ) : (
                              <span className="text-gold">Not disclosed — below the minimum or no activity</span>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                ) : null}

                {/* RQ3 / RQ2 — current coverage */}
                {insights.coverageNow.length > 0 ? (
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-foreground">Current coverage (context for the window)</p>
                    {insights.coverageNow.map(d => (
                      <div key={`cov-${d.domain}`} className="rounded-lg border border-border bg-elevated p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-xs font-medium text-foreground">
                            {d.domain === 'EXAM' ? 'Exam domain' : 'Academic domain'}
                          </p>
                          {d.published ? (
                            <Badge variant="outline" className="border-border text-muted-foreground">
                              {d.learnersWithEvidence} learner(s)
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="border-gold/40 bg-gold/10 text-gold">
                              Suppressed below the minimum
                            </Badge>
                          )}
                        </div>
                        <div className="mt-2">
                          <StateCountsRow counts={d.stateCounts} />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : null}

                {/* Provenance + honesty notes */}
                <details className="rounded-lg border border-border bg-elevated p-3">
                  <summary className="cursor-pointer text-xs font-medium text-gold">
                    Provenance, methodology and limitations
                  </summary>
                  <div className="mt-2 space-y-2 text-[11px] leading-relaxed text-muted-foreground">
                    <p>
                      <span className="font-medium text-foreground">Data sources:</span>{' '}
                      {insights.provenance.dataSources.join(' · ')}
                    </p>
                    <p>
                      <span className="font-medium text-foreground">Mastery semantics (pinned):</span> min evidence{' '}
                      {insights.provenance.masterySemantics.minEvidenceQuestions} distinct questions · STRONG ≥{' '}
                      {insights.provenance.masterySemantics.strongThreshold} · DEVELOPING ≥{' '}
                      {insights.provenance.masterySemantics.developingThreshold}
                    </p>
                    <ul className="list-disc pl-4">
                      {Object.entries(insights.semantics).map(([k, v]) => (
                        <li key={k}>{v}</li>
                      ))}
                    </ul>
                    <ul className="list-disc pl-4">
                      {insights.question.limitations.map((l, i) => (
                        <li key={i}>{l}</li>
                      ))}
                    </ul>
                  </div>
                </details>
              </div>
            ) : null}
          </section>
        </>
      )}
    </div>
  )
}
