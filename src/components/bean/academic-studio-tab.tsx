'use client'

// ─── ACADEMIC-CATALOG-1 — PYQ Studio academic extension ──────────────────────
// One workspace, four academic sections (import / review / history /
// coverage) that mirror the government PYQ tab discipline. This is an
// EXTENSION of the existing studio — the government tabs above are untouched.
//
// Server-enforced rules mirrored in the UI:
//   • Academic imports are curator-only and land UNVERIFIED.
//   • Verification requires a written human justification (10–400 chars);
//     no AI path can verify — the review route is the only VERIFIED writer.
//   • Rejection only from UNVERIFIED; rejected rows never reach practice.
//   • Coverage is aggregate-only and never merged with government coverage.

import { useCallback, useEffect, useMemo, useState } from 'react'
import { GraduationCap, Layers, ShieldCheck } from 'lucide-react'
import { api } from '@/lib/api'
import type { AcademicQuestionCardDTO, AcademicCoveragePaperRow, AcademicCoverageTopicRow } from '@/lib/types'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { EmptyState } from '@/components/bean/empty-state'
import { cn } from '@/lib/utils'

type AcademicSection = 'import' | 'review' | 'history' | 'coverage'

export function AcademicStudioTab() {
  const [section, setSection] = useState<AcademicSection>('import')
  const [reloadKey, setReloadKey] = useState(0)

  return (
    <div className="mt-6">
      <Card className="border-gold/30 bg-gold/5">
        <CardContent className="flex flex-wrap items-center gap-3 p-4">
          <GraduationCap className="h-5 w-5 text-gold" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-foreground">Academic course curation</p>
            <p className="text-xs text-muted-foreground">
              Imports land <strong>UNVERIFIED</strong> and stay invisible to practice until a human curator verifies them.
              Rejected rows never return. Verified counts and practice eligibility are reported separately from government-exam coverage.
            </p>
          </div>
        </CardContent>
      </Card>

      <div role="tablist" aria-label="Academic curation sections" className="mt-4 flex flex-wrap gap-2">
        {(['import', 'review', 'history', 'coverage'] as AcademicSection[]).map(s => (
          <button
            key={s}
            type="button"
            role="tab"
            aria-selected={section === s}
            onClick={() => setSection(s)}
            className={cn(
              'rounded-full px-3.5 py-1.5 text-xs font-medium capitalize transition',
              section === s ? 'bg-gold/15 text-gold' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {s === 'history' ? 'Import history' : s === 'coverage' ? 'Coverage' : s}
          </button>
        ))}
      </div>

      <div className="mt-4">
        {section === 'import' && <AcademicImportSection onImported={() => setReloadKey(k => k + 1)} />}
        {section === 'review' && <AcademicReviewSection key={reloadKey} onChanged={() => setReloadKey(k => k + 1)} />}
        {section === 'history' && <AcademicHistorySection key={reloadKey} />}
        {section === 'coverage' && <AcademicCoverageSection />}
      </div>
    </div>
  )
}

// ─── Import ───────────────────────────────────────────────────────────────────

function AcademicImportSection({ onImported }: { onImported: () => void }) {
  const [paperId, setPaperId] = useState('')
  const [fileName, setFileName] = useState('')
  const [sourceCitation, setSourceCitation] = useState('')
  const [itemsText, setItemsText] = useState('')
  const [pending, setPending] = useState(false)
  const [result, setResult] = useState<{ createdCount: number; duplicateCount: number; failedCount: number; totalRows: number; errors: Array<{ row: number; error: string }> } | null>(null)
  const [error, setError] = useState<string | null>(null)

  const parsed = useMemo<{ ok: boolean; count: number; error?: string }>(() => {
    const text = itemsText.trim()
    if (!text) return { ok: false, count: 0, error: 'Paste at least one row of the JSON array.' }
    try {
      const arr = JSON.parse(text)
      if (!Array.isArray(arr)) return { ok: false, count: 0, error: 'The payload must be a JSON array of rows.' }
      if (arr.length === 0) return { ok: false, count: 0, error: 'The array is empty.' }
      if (arr.length > 500) return { ok: false, count: 0, error: 'Capped at 500 rows per import.' }
      return { ok: true, count: arr.length }
    } catch {
      return { ok: false, count: 0, error: 'Invalid JSON.' }
    }
  }, [itemsText])

  const submit = async () => {
    setPending(true)
    setError(null)
    setResult(null)
    try {
      const items = JSON.parse(itemsText.trim()) as Record<string, unknown>[]
      const res = await api.academicImport({
        paperId: paperId.trim(),
        fileName: fileName.trim() || 'pasted-payload.json',
        sourceCitation: sourceCitation.trim() || undefined,
        items,
      })
      setResult(res)
      onImported()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import failed')
    } finally {
      setPending(false)
    }
  }

  return (
    <Card className="border-border bg-card">
      <CardContent className="grid gap-4 p-5">
        <p className="text-sm text-muted-foreground">
          Attach rows to an academic paper by id. Row shape mirrors PYQ imports:
          <code className="mx-1 rounded bg-muted px-1.5 py-0.5 text-xs">{`{ text, options[], correctIndex, explanation?, difficulty?, language?, year?, questionNumber?, sourceRef, unitId?, topicId?, sourceType? }`}</code>
          — IMPORTED rows require a <code className="rounded bg-muted px-1.5 py-0.5 text-xs">sourceRef</code> citation.
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="ac-paper-id">Academic paper ID</Label>
            <Input id="ac-paper-id" value={paperId} onChange={e => setPaperId(e.target.value)} placeholder="AcademicPaper id" maxLength={64} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="ac-file-name">File name (provenance)</Label>
            <Input id="ac-file-name" value={fileName} onChange={e => setFileName(e.target.value)} maxLength={200} />
          </div>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="ac-source-citation">Source citation for the batch (optional)</Label>
          <Input id="ac-source-citation" value={sourceCitation} onChange={e => setSourceCitation(e.target.value)} maxLength={500} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="ac-items">Rows (JSON array)</Label>
          <Textarea id="ac-items" rows={8} value={itemsText} onChange={e => setItemsText(e.target.value)} className="font-mono text-xs" />
          {parsed.error && <p className="text-xs text-destructive">{parsed.error}</p>}
        </div>
        <div>
          <Button
            className="bg-gold text-black hover:bg-gold/90"
            disabled={pending || !parsed.ok || !paperId.trim()}
            onClick={submit}
          >
            {pending ? 'Importing…' : `Import ${parsed.count} row${parsed.count === 1 ? '' : 's'} as UNVERIFIED`}
          </Button>
        </div>
        {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
        {result && (
          <Card className="border-border bg-muted/30">
            <CardContent className="p-4 text-sm">
              <p className="font-medium text-foreground">
                Batch complete: {result.createdCount} created · {result.duplicateCount} duplicates (not re-inserted) · {result.failedCount} failed of {result.totalRows} rows.
              </p>
              {result.errors.length > 0 && (
                <ul className="mt-2 max-h-32 space-y-1 overflow-y-auto text-xs text-muted-foreground">
                  {result.errors.map((e, i) => <li key={i}>Row {e.row}: {e.error}</li>)}
                </ul>
              )}
            </CardContent>
          </Card>
        )}
      </CardContent>
    </Card>
  )
}

// ─── Review queue ─────────────────────────────────────────────────────────────

function AcademicReviewSection({ onChanged }: { onChanged: () => void }) {
  const [questions, setQuestions] = useState<AcademicQuestionCardDTO[] | null>(null)
  const [counts, setCounts] = useState<{ unverified: number; verified: number; rejected: number; total: number } | null>(null)
  const [statusFilter, setStatusFilter] = useState<'UNVERIFIED' | 'VERIFIED' | 'REJECTED' | ''>('UNVERIFIED')
  const [error, setError] = useState<string | null>(null)
  const [noteById, setNoteById] = useState<Record<string, string>>({})
  const [actionError, setActionError] = useState<string | null>(null)
  const [confirmRejectId, setConfirmRejectId] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const load = useCallback(() => {
    setError(null)
    api.academicQuestions(statusFilter ? { status: statusFilter } : {})
      .then(res => { setQuestions(res.questions); setCounts(res.statusCounts) })
      .catch(err => setError(err instanceof Error ? err.message : 'Failed to load the review queue'))
  }, [statusFilter])

  useEffect(() => { load() }, [load])

  const act = async (question: AcademicQuestionCardDTO, action: 'APPROVE' | 'REJECT') => {
    setBusyId(question.id)
    setActionError(null)
    try {
      await api.academicReview({ questionId: question.id, action, note: (noteById[question.id] ?? '').trim() || undefined })
      setConfirmRejectId(null)
      setNoteById(prev => ({ ...prev, [question.id]: '' }))
      load()
      onChanged()
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'The review action failed')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="space-y-4">
      <Card className="border-border bg-card">
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {counts && (
              <>
                <Badge variant="outline" className="border-amber-500/40 text-amber-500">{counts.unverified} unverified</Badge>
                <Badge variant="outline" className="border-emerald-500/40 text-emerald-500">{counts.verified} verified</Badge>
                <Badge variant="outline" className="border-destructive/40 text-destructive">{counts.rejected} rejected</Badge>
              </>
            )}
          </div>
          <div role="tablist" aria-label="Status filter" className="flex gap-2">
            {(['UNVERIFIED', 'VERIFIED', 'REJECTED', ''] as const).map(s => (
              <button
                key={s || 'ALL'}
                type="button"
                role="tab"
                aria-selected={statusFilter === s}
                onClick={() => setStatusFilter(s)}
                className={cn('rounded-full px-3 py-1 text-xs font-medium transition', statusFilter === s ? 'bg-gold/15 text-gold' : 'text-muted-foreground hover:text-foreground')}
              >
                {s || 'ALL'}
              </button>
            ))}
          </div>
        </CardContent>
      </Card>

      {error && <Card className="border-destructive/40"><CardContent className="p-4 text-sm text-destructive">{error}</CardContent></Card>}

      {questions !== null && questions.length === 0 && (
        <EmptyState
          icon={ShieldCheck}
          title="Nothing in this queue"
          description="Academic questions land here after a curator imports them. The queue is empty because nothing matches this filter yet."
        />
      )}

      {questions?.map(q => (
        <Card key={q.id} className="border-border bg-card">
          <CardContent className="p-5">
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <Badge variant="outline" className="border-gold/40 text-gold">{q.courseTitle}</Badge>
              <span>{q.paperTitle}</span>
              {(q.unitTitle || q.topicTitle) && <span>· {[q.unitTitle, q.topicTitle].filter(Boolean).join(' › ')}</span>}
              <Badge variant="outline" className={cn(
                q.verificationStatus === 'VERIFIED' ? 'border-emerald-500/40 text-emerald-500'
                  : q.verificationStatus === 'REJECTED' ? 'border-destructive/40 text-destructive'
                    : 'border-amber-500/40 text-amber-500',
              )}>{q.verificationStatus}</Badge>
              <Badge variant="outline" className="border-border text-muted-foreground">{q.sourceType}</Badge>
              {q.year && <span>· {q.year}</span>}
              {q.questionNumber && <span>· {q.questionNumber}</span>}
            </div>
            <p className="mt-3 text-sm text-foreground">{q.text}</p>
            <ol className="mt-2 grid gap-1 text-sm text-muted-foreground sm:grid-cols-2">
              {q.options.map((opt, i) => (
                <li key={i} className={cn('rounded border border-border px-2.5 py-1.5', i === q.correctIndex && 'border-emerald-500/50 text-emerald-500')}>
                  {String.fromCharCode(65 + i)}. {opt}
                </li>
              ))}
            </ol>
            {q.explanation && <p className="mt-2 text-xs text-muted-foreground">Explanation: {q.explanation}</p>}
            {q.sourceRef && <p className="mt-1 text-xs text-muted-foreground">Source: {q.sourceRef}</p>}
            {q.reviewNote && <p className="mt-1 text-xs text-muted-foreground">Review note: {q.reviewNote}</p>}

            {q.verificationStatus === 'UNVERIFIED' && (
              <div className="mt-4 grid gap-2">
                <Label htmlFor={`note-${q.id}`} className="text-xs">Verification note (10–400 characters, mandatory)</Label>
                <Textarea
                  id={`note-${q.id}`}
                  rows={2}
                  maxLength={400}
                  value={noteById[q.id] ?? ''}
                  onChange={e => setNoteById(prev => ({ ...prev, [q.id]: e.target.value }))}
                  placeholder="Why is this answer key correct? Cite the source you checked."
                />
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    className="bg-gold text-black hover:bg-gold/90"
                    disabled={busyId === q.id || (noteById[q.id] ?? '').trim().length < 10}
                    onClick={() => act(q, 'APPROVE')}
                  >
                    Approve as verified
                  </Button>
                  {confirmRejectId === q.id ? (
                    <>
                      <Button size="sm" variant="destructive" disabled={busyId === q.id} onClick={() => act(q, 'REJECT')}>
                        Confirm reject
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setConfirmRejectId(null)}>Cancel</Button>
                    </>
                  ) : (
                    <Button size="sm" variant="outline" className="border-destructive/40 text-destructive hover:bg-destructive/10" onClick={() => setConfirmRejectId(q.id)}>
                      Reject…
                    </Button>
                  )}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      ))}

      {actionError && <p className="text-sm text-destructive" role="alert">{actionError}</p>}
    </div>
  )
}

// ─── Import history ───────────────────────────────────────────────────────────

function AcademicHistorySection() {
  const [batches, setBatches] = useState<Parameters<typeof BatchRow>[0]['batch'][] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api.academicBatches()
      .then(res => setBatches(res.batches))
      .catch(err => setError(err instanceof Error ? err.message : 'Failed to load history'))
  }, [])

  if (error) return <Card className="border-destructive/40"><CardContent className="p-4 text-sm text-destructive">{error}</CardContent></Card>
  if (batches === null) return <div className="animate-pulse rounded-xl bg-muted h-32" aria-busy="true" />
  if (batches.length === 0) {
    return (
      <EmptyState
        icon={Layers}
        title="No academic imports yet"
        description="Every import creates an auditable batch row — even when every row fails. Batches appear here after the first academic import."
      />
    )
  }
  return (
    <div className="space-y-3">
      {batches.map(batch => <BatchRow key={batch.id} batch={batch} />)}
    </div>
  )
}

function BatchRow({ batch }: { batch: { id: string; paperTitle: string; courseTitle: string; fileName: string; sourceCitation: string | null; importedBy: string; totalRows: number; createdCount: number; duplicateCount: number; failedCount: number; errors: Array<{ row: number; error: string }>; createdAt: string } }) {
  return (
    <Card className="border-border bg-card">
      <CardContent className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-foreground">{batch.paperTitle} <span className="text-muted-foreground">· {batch.courseTitle}</span></p>
            <p className="text-xs text-muted-foreground">{batch.fileName}{batch.sourceCitation ? ` · ${batch.sourceCitation}` : ''} · {new Date(batch.createdAt).toLocaleString()}</p>
          </div>
          <div className="flex gap-2 text-xs">
            <Badge variant="outline" className="border-emerald-500/40 text-emerald-500">{batch.createdCount} created</Badge>
            <Badge variant="outline" className="border-border text-muted-foreground">{batch.duplicateCount} dup</Badge>
            <Badge variant="outline" className={batch.failedCount > 0 ? 'border-destructive/40 text-destructive' : 'border-border text-muted-foreground'}>{batch.failedCount} failed</Badge>
          </div>
        </div>
        {batch.errors.length > 0 && (
          <ul className="mt-2 max-h-24 space-y-1 overflow-y-auto text-xs text-muted-foreground">
            {batch.errors.map((e, i) => <li key={i}>Row {e.row}: {e.error}</li>)}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}

// ─── Coverage (aggregate-only, separate from government coverage) ─────────────

function AcademicCoverageSection() {
  const [rows, setRows] = useState<AcademicCoveragePaperRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api.academicCoverage({})
      .then(res => setRows((res as { papers: AcademicCoveragePaperRow[] }).papers))
      .catch(err => setError(err instanceof Error ? err.message : 'Failed to load coverage'))
  }, [])

  if (error) return <Card className="border-destructive/40"><CardContent className="p-4 text-sm text-destructive">{error}</CardContent></Card>
  if (rows === null) return <div className="animate-pulse rounded-xl bg-muted h-32" aria-busy="true" />
  if (rows.length === 0) {
    return (
      <EmptyState
        icon={Layers}
        title="No academic papers yet"
        description="Academic coverage appears once courses, semesters and papers exist in the academic catalogue. Government-exam coverage is tracked separately in the Coverage tab."
      />
    )
  }
  return (
    <Card className="border-border bg-card">
      <CardContent className="p-0">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <caption className="sr-only">Academic paper coverage — aggregate counts by verification status</caption>
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th scope="col" className="px-4 py-3 font-medium">Course › Paper</th>
                <th scope="col" className="px-4 py-3 font-medium">Sem</th>
                <th scope="col" className="px-4 py-3 font-medium">Original</th>
                <th scope="col" className="px-4 py-3 font-medium">AI-generated</th>
                <th scope="col" className="px-4 py-3 font-medium">Imported</th>
                <th scope="col" className="px-4 py-3 font-medium">Verified</th>
                <th scope="col" className="px-4 py-3 font-medium">Unverified</th>
                <th scope="col" className="px-4 py-3 font-medium">Rejected</th>
                <th scope="col" className="px-4 py-3 font-medium">Practice</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.paperId} className="border-b border-border/60 last:border-0">
                  <td className="px-4 py-3">
                    <span className="block text-foreground">{r.paperTitle}</span>
                    <span className="block text-xs text-muted-foreground">{r.courseTitle}{r.paperCode ? ` · ${r.paperCode}` : ''}</span>
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">{r.semesterNumber}</td>
                  <td className="px-4 py-3 text-muted-foreground">{r.original}</td>
                  <td className="px-4 py-3 text-muted-foreground">{r.aiGenerated}</td>
                  <td className="px-4 py-3 text-muted-foreground">{r.imported}</td>
                  <td className="px-4 py-3 text-emerald-500">{r.verified}</td>
                  <td className="px-4 py-3 text-amber-500">{r.unverified}</td>
                  <td className="px-4 py-3 text-destructive">{r.rejected}</td>
                  <td className="px-4 py-3">
                    {r.practiceEligible
                      ? <Badge variant="outline" className="border-emerald-500/40 text-emerald-500">Ready</Badge>
                      : <Badge variant="outline" className="border-border text-muted-foreground">Needs 4+</Badge>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  )
}

// Keep the topic-row type referenced for the drill-down contract (units →
// topics arrive through the coverage detail endpoint when a paper is opened).
export type { AcademicCoverageTopicRow }
