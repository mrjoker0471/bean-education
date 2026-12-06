'use client'

// ─── Study material mappings — hub section (RIISHE-PERSONAL-LEARNING-INTELLIGENCE-1) ──
// Connects the learner's actual RIISHE documents to actual curriculum concepts
// through explicit, recorded human confirmation. Mounted in the #/learning hub
// directly below the Proofs section — one connected product, not a dashboard.
//
// Honesty rules rendered here (pinned by the a11y suite):
//   • A suggestion is NEVER a verified mapping — status text always names the
//     truth state, and suggestion cards carry the unverified provenance note.
//   • Owner confirmation and curator verification are named as the separate
//     acts they are.
//   • Stale mappings keep their history and say exactly WHY they went stale.
//   • Mappings are learning context only — never mastery evidence.

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { EmptyState } from '@/components/bean/empty-state'
import { useAppStore } from '@/lib/store'
import { api, learnerTimezone } from '@/lib/api'
import type {
  DocumentMappingDTO,
  DocumentMappingStatus,
  DocumentMappingsResponseDTO,
} from '@/lib/learning/document-mapping-dto'
import { DOCUMENT_MAPPING_SEMANTICS } from '@/lib/learning/document-mapping-dto'
import { Link2, Loader2, BookOpen, AlertTriangle, Check, X, RotateCcw, Undo2, Search, MapPin } from 'lucide-react'

const LEARNER_TZ = learnerTimezone()

const STATUS_META: Record<DocumentMappingStatus, { label: string; className: string; explanation: string }> = {
  SUGGESTED: {
    label: 'Suggested — unverified',
    className: 'border-gold/50 bg-gold/10 text-gold',
    explanation: 'Proposed for your material. It becomes a mapping only after you confirm it or a curator verifies it.',
  },
  OWNER_CONFIRMED: {
    label: 'Confirmed by you',
    className: 'border-success/40 bg-success/10 text-success',
    explanation: 'Your own recorded assertion. A confirmation is not a curator verification.',
  },
  CURATOR_VERIFIED: {
    label: 'Curator verified',
    className: 'border-primary/40 bg-primary/10 text-primary',
    explanation: 'An authorized BEAN curator verified this relationship and recorded their own name and time.',
  },
  REJECTED: {
    label: 'Rejected',
    className: 'border-border bg-muted text-muted-foreground',
    explanation: 'You declined this suggestion. Its history is kept; nothing is silently re-suggested.',
  },
  REVOKED: {
    label: 'Revoked',
    className: 'border-border bg-muted text-muted-foreground',
    explanation: 'This mapping was withdrawn. Its history is preserved.',
  },
  STALE: {
    label: 'Stale — needs review',
    className: 'border-destructive/40 bg-destructive/10 text-destructive',
    explanation: 'The document or the curriculum changed after the mapping was recorded. Remap it with fresh evidence or revoke it.',
  },
}

const STALE_COPY: Record<string, string> = {
  DOCUMENT_DELETED: 'The source document was deleted.',
  DOCUMENT_CONTENT_CHANGED: 'The source document changed after the mapping was recorded.',
  TARGET_UNRESOLVED: 'The mapped curriculum concept no longer resolves in the catalogue.',
  TARGET_CHANGED: 'The node now resolves to a different curriculum concept.',
}

const FILTERS: Array<{ key: 'ALL' | DocumentMappingStatus; label: string }> = [
  { key: 'ALL', label: 'All' },
  { key: 'SUGGESTED', label: 'Suggested' },
  { key: 'OWNER_CONFIRMED', label: 'Confirmed' },
  { key: 'CURATOR_VERIFIED', label: 'Curator verified' },
  { key: 'STALE', label: 'Stale' },
  { key: 'REJECTED', label: 'Rejected' },
  { key: 'REVOKED', label: 'Revoked' },
]

interface MaterialOption {
  id: string
  title: string
  status: string
}

function StatusBadge({ status }: { status: DocumentMappingStatus }) {
  const meta = STATUS_META[status]
  return (
    <Badge variant="outline" className={meta.className}>
      {meta.label}
    </Badge>
  )
}

function MappingRow({
  guestId,
  mapping,
  navigate,
  busy,
  onAction,
}: {
  guestId: string
  mapping: DocumentMappingDTO
  navigate: (route: { view: 'riishe'; docId?: string }) => void
  busy: string | null
  onAction: (key: string, fn: () => Promise<void>) => Promise<void>
}) {
  const [confirmingRevoke, setConfirmingRevoke] = useState(false)
  const [remapping, setRemapping] = useState(false)
  const meta = STATUS_META[mapping.status]
  const isLive = mapping.status === 'SUGGESTED' || mapping.status === 'OWNER_CONFIRMED' || mapping.status === 'CURATOR_VERIFIED'
  const rowKey = `mapping:${mapping.id}`

  const evidenceLine = (() => {
    const parts: string[] = []
    if (mapping.evidence.kind === 'PAGE' && mapping.evidence.pages && mapping.evidence.pages.length > 0) {
      parts.push(`pages ${mapping.evidence.pages.slice(0, 6).join(', ')}${mapping.evidence.pages.length > 6 ? '…' : ''}`)
    } else if (mapping.evidence.kind === 'SECTION') {
      parts.push(`section ${mapping.evidence.locator ?? ''}`.trim())
    } else if (mapping.evidence.kind === 'TOPIC_LABEL') {
      parts.push('document topic label')
    } else {
      parts.push('whole document')
    }
    return parts.join(' · ')
  })()

  return (
    <li className="rounded-lg border border-border bg-elevated px-3 py-3 sm:px-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={mapping.status} />
            <span className="text-xs text-muted-foreground">{mapping.domain === 'EXAM' ? 'Exam curriculum' : 'Academic curriculum'}</span>
          </div>
          <p className="mt-1.5 text-sm font-medium text-foreground">
            <button
              type="button"
              className="text-left underline decoration-border underline-offset-2 hover:decoration-foreground"
              onClick={() => navigate({ view: 'riishe', docId: mapping.documentId })}
            >
              {mapping.documentTitle}
            </button>
            <span className="mx-1.5 text-muted-foreground" aria-hidden="true">
              ↔
            </span>
            <span className="font-semibold">{mapping.targetLabel}</span>
          </p>
          {mapping.targetChainLabel && (
            <p className="mt-0.5 truncate text-xs text-muted-foreground" title={mapping.targetChainLabel}>
              {mapping.targetChainLabel}
            </p>
          )}
          <p className="mt-1 text-xs text-muted-foreground">
            {evidenceLine}
            {mapping.documentContentMatches === false && ' · document content changed'}
            {mapping.documentContentMatches === null && mapping.status !== 'STALE' && ' · source document deleted'}
          </p>
          {mapping.originNote && mapping.status === 'SUGGESTED' && (
            <p className="mt-1 text-xs italic text-muted-foreground">{mapping.originNote}</p>
          )}
          {mapping.status === 'STALE' && mapping.staleReason && (
            <p className="mt-1.5 flex items-start gap-1.5 text-xs text-destructive">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
              <span>
                {STALE_COPY[mapping.staleReason] ?? 'This mapping needs review.'}
                {mapping.staleFormerStatus ? ` It was ${STATUS_META[mapping.staleFormerStatus].label.toLowerCase()} before.` : ''}
              </span>
            </p>
          )}
          {mapping.verifiedAt && (
            <p className="mt-1 text-xs text-muted-foreground">
              Verified by a BEAN curator · {new Date(mapping.verifiedAt).toLocaleString()}
            </p>
          )}
          {mapping.confirmedAt && mapping.status !== 'SUGGESTED' && (
            <p className="mt-1 text-xs text-muted-foreground">
              Confirmed by you · {new Date(mapping.confirmedAt).toLocaleString()}
            </p>
          )}
        </div>

        {/* Actions — status-appropriate, always ≥44px touch targets */}
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {mapping.status === 'SUGGESTED' && (
            <>
              <Button
                variant="outline"
                size="sm"
                className="min-h-[44px]"
                disabled={busy !== null}
                onClick={() =>
                  void onAction(`confirm:${mapping.id}`, async () => {
                    await api.confirmDocumentMapping(guestId, mapping.id)
                  })
                }
              >
                {busy === `confirm:${mapping.id}` ? (
                  <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" aria-hidden />
                ) : (
                  <Check className="mr-1 h-3.5 w-3.5" aria-hidden />
                )}
                Confirm
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="min-h-[44px] text-muted-foreground"
                disabled={busy !== null}
                onClick={() =>
                  void onAction(`reject:${mapping.id}`, async () => {
                    await api.rejectDocumentMapping(guestId, mapping.id)
                  })
                }
              >
                <X className="mr-1 h-3.5 w-3.5" aria-hidden />
                Reject
              </Button>
            </>
          )}
          {isLive && mapping.status !== 'SUGGESTED' && !confirmingRevoke && (
            <Button
              variant="ghost"
              size="sm"
              className="min-h-[44px] text-muted-foreground"
              disabled={busy !== null}
              onClick={() => setConfirmingRevoke(true)}
            >
              <Undo2 className="mr-1 h-3.5 w-3.5" aria-hidden />
              Revoke
            </Button>
          )}
          {confirmingRevoke && (
            <>
              <Button
                variant="destructive"
                size="sm"
                className="min-h-[44px]"
                disabled={busy !== null}
                onClick={() =>
                  void onAction(`revoke:${mapping.id}`, async () => {
                    await api.revokeDocumentMapping(guestId, mapping.id)
                    setConfirmingRevoke(false)
                  })
                }
              >
                Confirm revoke
              </Button>
              <Button variant="ghost" size="sm" className="min-h-[44px] text-muted-foreground" onClick={() => setConfirmingRevoke(false)}>
                Keep it
              </Button>
            </>
          )}
          {mapping.status === 'STALE' && (
            <Button
              variant="outline"
              size="sm"
              className="min-h-[44px]"
              disabled={busy !== null}
              onClick={() => setRemapping(v => !v)}
              aria-expanded={remapping}
            >
              <RotateCcw className="mr-1 h-3.5 w-3.5" aria-hidden />
              Remap
            </Button>
          )}
        </div>
      </div>

      {remapping && mapping.status === 'STALE' && (
        <RemapForm
          guestId={guestId}
          mapping={mapping}
          busy={busy}
          rowKey={rowKey}
          onAction={onAction}
          onDone={() => setRemapping(false)}
        />
      )}
    </li>
  )
}

/** Remap form: pick the corrected concept from the honest unmapped-concepts list. */
function RemapForm({
  guestId,
  mapping,
  busy,
  rowKey,
  onAction,
  onDone,
}: {
  guestId: string
  mapping: DocumentMappingDTO
  busy: string | null
  rowKey: string
  onAction: (key: string, fn: () => Promise<void>) => Promise<void>
  onDone: () => void
}) {
  const [scopeData, setScopeData] = useState<DocumentMappingsResponseDTO | null>(null)
  const [selected, setSelected] = useState('')
  const [loadErr, setLoadErr] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    const opts: { domain: 'EXAM' | 'ACADEMIC'; examSlug?: string; courseSlug?: string; tz?: string } = { domain: mapping.domain, tz: LEARNER_TZ }
    if (mapping.domain === 'EXAM') opts.examSlug = mapping.scopeKey
    else opts.courseSlug = mapping.scopeKey
    api
      .documentMappings(guestId, opts)
      .then(r => {
        if (alive) setScopeData(r)
      })
      .catch((e: unknown) => {
        if (alive) setLoadErr(e instanceof Error ? e.message : 'Concept options could not be loaded.')
      })
    return () => {
      alive = false
    }
  }, [guestId, mapping.domain, mapping.scopeKey])

  const concepts = (scopeData?.unmappedConcepts ?? []).filter(c => c.nodeId !== mapping.nodeId)

  return (
    <div className="mt-3 rounded-md border border-border bg-card px-3 py-3">
      <p className="text-xs font-medium text-foreground">Remap this material to the corrected concept</p>
      {loadErr ? (
        <p className="mt-2 text-xs text-destructive">{loadErr}</p>
      ) : !scopeData ? (
        <p className="mt-2 text-xs text-muted-foreground" role="status">
          Loading concept options…
        </p>
      ) : concepts.length === 0 ? (
        <p className="mt-2 text-xs text-muted-foreground">
          No alternative curriculum concepts in this scope are waiting for material right now. Revoke this mapping, or add
          new study material first.
        </p>
      ) : (
        <>
          <label htmlFor={`remap-select-${mapping.id}`} className="sr-only">
            Choose the corrected curriculum concept for {mapping.documentTitle}
          </label>
          <select
            id={`remap-select-${mapping.id}`}
            className="mt-2 min-h-[44px] w-full rounded-md border border-border bg-elevated px-3 text-sm text-foreground"
            value={selected}
            onChange={e => setSelected(e.target.value)}
          >
            <option value="">Choose a concept…</option>
            {concepts.map(c => (
              <option key={c.nodeId} value={c.nodeId}>
                {c.chainLabel}
              </option>
            ))}
          </select>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              className="min-h-[44px]"
              disabled={busy !== null || !selected}
              onClick={() =>
                void onAction(`${rowKey}:remap`, async () => {
                  await api.remapDocumentMapping(guestId, mapping.id, {
                    nodeId: selected,
                    evidenceKind: mapping.evidence.kind,
                    pages: mapping.evidence.pages ?? undefined,
                    locator: mapping.evidence.locator ?? undefined,
                    note: 'Remapped after the previous mapping went stale.',
                  })
                  onDone()
                })
              }
            >
              {busy === `${rowKey}:remap` ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" aria-hidden /> : <RotateCcw className="mr-1 h-3.5 w-3.5" aria-hidden />}
              Remap to this concept
            </Button>
            <Button variant="ghost" size="sm" className="min-h-[44px] text-muted-foreground" onClick={onDone}>
              Cancel
            </Button>
          </div>
        </>
      )}
    </div>
  )
}

export function DocumentMappingsSection({ guestId }: { guestId: string }) {
  const navigate = useAppStore(s => s.navigate)
  const [domain, setDomain] = useState<'EXAM' | 'ACADEMIC'>('EXAM')
  const [data, setData] = useState<DocumentMappingsResponseDTO | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [filter, setFilter] = useState<'ALL' | DocumentMappingStatus>('ALL')
  const [query, setQuery] = useState('')
  const [materials, setMaterials] = useState<MaterialOption[] | null>(null)
  const [addFor, setAddFor] = useState<string | null>(null)
  const [addDocId, setAddDocId] = useState('')

  const load = useCallback(
    async (nextDomain: 'EXAM' | 'ACADEMIC', scope?: string) => {
      setLoading(true)
      setLoadError(null)
      try {
        const opts: { domain: 'EXAM' | 'ACADEMIC'; examSlug?: string; courseSlug?: string; tz?: string } = { domain: nextDomain, tz: LEARNER_TZ }
        if (scope) {
          if (nextDomain === 'EXAM') opts.examSlug = scope
          else opts.courseSlug = scope
        }
        const r = await api.documentMappings(guestId, opts)
        setData(r)
      } catch (e) {
        setLoadError(e instanceof Error ? e.message : 'The document mappings could not be loaded. Try again.')
      } finally {
        setLoading(false)
      }
    },
    [guestId],
  )

  useEffect(() => {
    void load('EXAM')
  }, [load])

  const loadMaterials = useCallback(() => {
    if (materials) return
    api
      .materials(guestId)
      .then(r => setMaterials(r.materials.filter(m => m.status === 'READY').map(m => ({ id: m.id, title: m.title, status: m.status }))))
      .catch(() => setMaterials([]))
  }, [guestId, materials])

  const switchDomain = (next: 'EXAM' | 'ACADEMIC') => {
    if (next === domain) return
    setDomain(next)
    setFilter('ALL')
    setQuery('')
    setAddFor(null)
    void load(next)
  }

  const runAction = useCallback(async (key: string, fn: () => Promise<void>) => {
    setBusy(key)
    setNotice(null)
    try {
      await fn()
      setNotice('Done — the mapping list reflects the change.')
      if (data?.scopeKey) await load(domain, data.scopeKey)
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'The action could not be completed. Try again.')
    } finally {
      setBusy(null)
    }
  }, [data?.scopeKey, domain, load])

  const scopeOptions = useMemo(() => {
    if (!data) return [] as Array<{ value: string; label: string }>
    if (domain === 'EXAM') return (data.exams ?? []).map(e => ({ value: e.slug, label: e.name }))
    return (data.courses ?? []).map(c => ({ value: c.slug, label: c.title }))
  }, [data, domain])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (data?.mappings ?? []).filter(m => {
      if (filter !== 'ALL' && m.status !== filter) return false
      if (q && !m.documentTitle.toLowerCase().includes(q) && !m.targetLabel.toLowerCase().includes(q)) return false
      return true
    })
  }, [data?.mappings, filter, query])

  const review = data?.review
  const hasReview = review && (review.suggestionsAwaiting > 0 || review.staleNeedingReview > 0)

  return (
    <section aria-label="Study material mappings" className="mt-8">
      <a id="document-mappings" aria-hidden="true" />

      <p role="status" aria-live="polite" className="sr-only">
        {notice ?? ''}
      </p>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-foreground">
            <Link2 className="h-5 w-5 text-primary" aria-hidden />
            Study material mappings
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Which of your uploaded materials relate to which curriculum concepts — recorded through explicit confirmation,
            with the supporting pages named. A mapping is learning context, never mastery evidence.
          </p>
        </div>
        <div role="group" aria-label="Mapping curriculum domain" className="flex gap-1.5">
          <Button variant={domain === 'EXAM' ? 'default' : 'outline'} size="sm" className="min-h-[44px]" aria-pressed={domain === 'EXAM'} onClick={() => switchDomain('EXAM')}>
            Exam
          </Button>
          <Button variant={domain === 'ACADEMIC' ? 'default' : 'outline'} size="sm" className="min-h-[44px]" aria-pressed={domain === 'ACADEMIC'} onClick={() => switchDomain('ACADEMIC')}>
            Academic
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="mt-4 space-y-3" aria-hidden="true">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-28 w-full" />
        </div>
      ) : loadError ? (
        <div className="mt-4">
          <EmptyState
            title="Mappings could not be loaded"
            description={loadError}
            actionLabel="Retry"
            onAction={() => void load(domain, data?.scopeKey)}
          />
        </div>
      ) : !data || scopeOptions.length === 0 ? (
        <div className="mt-4">
          <EmptyState
            title={domain === 'EXAM' ? 'No exam scopes are available yet' : 'No courses are available yet'}
            description="Mappings attach your materials to real curriculum topics. Once a scope is available, its concepts appear here."
          />
        </div>
      ) : (
        <>
          {/* scope selector + review strip */}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <label htmlFor="learning-mappings-scope" className="sr-only">
              Select {domain === 'EXAM' ? 'an exam' : 'a course'} to view its document mappings
            </label>
            <select
              id="learning-mappings-scope"
              className="min-h-[44px] rounded-md border border-border bg-elevated px-3 text-sm text-foreground"
              value={data.scopeKey}
              onChange={e => void load(domain, e.target.value)}
            >
              {scopeOptions.map(o => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
            <span className="text-xs text-muted-foreground">
              {data.mappedDocuments} document{data.mappedDocuments === 1 ? '' : 's'} with mappings in this scope
            </span>
          </div>

          {hasReview && (
            <div className="mt-3 rounded-lg border border-gold/40 bg-gold/10 px-3 py-2.5" role="status">
              <p className="text-xs font-medium text-gold">
                Needs your review:{' '}
                {review.suggestionsAwaiting > 0 && `${review.suggestionsAwaiting} suggestion${review.suggestionsAwaiting === 1 ? '' : 's'} awaiting confirmation`}
                {review.suggestionsAwaiting > 0 && review.staleNeedingReview > 0 && ' · '}
                {review.staleNeedingReview > 0 && `${review.staleNeedingReview} stale mapping${review.staleNeedingReview === 1 ? '' : 's'}`}
              </p>
            </div>
          )}

          {/* search + status filters */}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <label htmlFor="learning-mappings-search" className="sr-only">
                Search mappings by document or concept
              </label>
              <input
                id="learning-mappings-search"
                type="search"
                className="min-h-[44px] w-full rounded-md border border-border bg-elevated pl-8 pr-3 text-sm text-foreground placeholder:text-muted-foreground"
                placeholder="Search document or concept"
                value={query}
                onChange={e => setQuery(e.target.value)}
              />
            </div>
            <div role="group" aria-label="Filter mappings by status" className="flex flex-wrap gap-1.5">
              {FILTERS.map(f => (
                <Button
                  key={f.key}
                  variant={filter === f.key ? 'default' : 'outline'}
                  size="sm"
                  className="min-h-[44px]"
                  aria-pressed={filter === f.key}
                  onClick={() => setFilter(f.key)}
                >
                  {f.label}
                </Button>
              ))}
            </div>
          </div>

          {notice && (
            <p className="mt-3 rounded-lg border border-border bg-muted px-3 py-2 text-xs text-muted-foreground" aria-label="Mapping update">
              {notice}
            </p>
          )}

          {/* the mappings */}
          <div className="mt-5">
            <h3 className="text-sm font-semibold text-foreground">Mapped material</h3>
            {filtered.length === 0 ? (
              <div className="mt-2 rounded-lg border border-border bg-elevated px-4 py-4">
                {(data.mappings ?? []).length === 0 ? (
                  <div className="text-sm text-muted-foreground">
                    <p className="font-medium text-foreground">No mappings in this scope yet</p>
                    <p className="mt-1">
                      Open one of your materials in Riishe and choose the Curriculum tab to propose curriculum links from its
                      analysis — or map material to a concept below. A suggestion stays unverified until you confirm it.
                    </p>
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">No mapping matches the current search or filter.</p>
                )}
              </div>
            ) : (
              <ul className="mt-2 space-y-2">
                {filtered.map(m => (
                  <MappingRow key={m.id} guestId={guestId} mapping={m} navigate={navigate} busy={busy} onAction={runAction} />
                ))}
              </ul>
            )}
            {data.mappingsTruncated && (
              <p className="mt-2 text-xs text-muted-foreground">
                Showing the {data.mappings.length} most recent mappings — older history stays recorded.
              </p>
            )}
          </div>

          {/* concepts without mapped material */}
          <div className="mt-6">
            <h3 className="text-sm font-semibold text-foreground">Concepts without mapped study material</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Curriculum topics in this scope with no live mapping from any of your documents ({data.unmappedConceptsTotal}{' '}
              total{data.unmappedConceptsTruncated ? ', showing the first 12' : ''}). The Knowledge Map above carries the
              full curriculum picture.
            </p>
            {data.unmappedConcepts.length === 0 ? (
              <p className="mt-2 rounded-lg border border-border bg-elevated px-4 py-3 text-sm text-muted-foreground">
                Every concept in this scope has mapped study material — or the scope carries no topics yet.
              </p>
            ) : (
              <>
                <ul className="mt-2 max-h-96 space-y-2 overflow-y-auto pr-1 [scrollbar-width:thin]">
                  {data.unmappedConcepts.map(c => (
                    <li key={c.nodeId} className="rounded-lg border border-border bg-elevated px-3 py-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-foreground">{c.label}</p>
                          <p className="mt-0.5 truncate text-xs text-muted-foreground">{c.chainLabel}</p>
                        </div>
                        <Button
                          variant="outline"
                          size="sm"
                          className="min-h-[44px]"
                          disabled={busy !== null}
                          onClick={() => {
                            setAddFor(addFor === c.nodeId ? null : c.nodeId)
                            setAddDocId('')
                            loadMaterials()
                          }}
                          aria-expanded={addFor === c.nodeId}
                        >
                          <MapPin className="mr-1 h-3.5 w-3.5" aria-hidden />
                          Map material
                        </Button>
                      </div>
                      {addFor === c.nodeId && (
                        <div className="mt-2 rounded-md border border-border bg-card px-3 py-3">
                          <label htmlFor={`add-doc-${c.nodeId}`} className="text-xs font-medium text-foreground">
                            Which of your analysed materials covers {c.label}?
                          </label>
                          {!materials ? (
                            <p className="mt-2 text-xs text-muted-foreground" role="status">
                              Loading your materials…
                            </p>
                          ) : materials.length === 0 ? (
                            <p className="mt-2 text-xs text-muted-foreground">
                              No analysed materials yet — upload and analyse a document in Riishe first.
                            </p>
                          ) : (
                            <>
                              <select
                                id={`add-doc-${c.nodeId}`}
                                className="mt-2 min-h-[44px] w-full rounded-md border border-border bg-elevated px-3 text-sm text-foreground"
                                value={addDocId}
                                onChange={e => setAddDocId(e.target.value)}
                              >
                                <option value="">Choose a material…</option>
                                {materials.map(m => (
                                  <option key={m.id} value={m.id}>
                                    {m.title}
                                  </option>
                                ))}
                              </select>
                              <div className="mt-2 flex flex-wrap gap-2">
                                <Button
                                  variant="outline"
                                  size="sm"
                                  className="min-h-[44px]"
                                  disabled={busy !== null || !addDocId}
                                  onClick={() =>
                                    void runAction(`add:${c.nodeId}`, async () => {
                                      await api.createDocumentMapping(guestId, {
                                        documentId: addDocId,
                                        nodeId: c.nodeId,
                                        evidenceKind: 'DOCUMENT',
                                      })
                                      setAddFor(null)
                                    })
                                  }
                                >
                                  {busy === `add:${c.nodeId}` ? (
                                    <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" aria-hidden />
                                  ) : (
                                    <BookOpen className="mr-1 h-3.5 w-3.5" aria-hidden />
                                  )}
                                  Record my mapping
                                </Button>
                                <Button variant="ghost" size="sm" className="min-h-[44px] text-muted-foreground" onClick={() => setAddFor(null)}>
                                  Cancel
                                </Button>
                              </div>
                              <p className="mt-2 text-xs text-muted-foreground">
                                Recording asserts the relationship yourself — it is kept as your confirmation, never as a
                                curator verification, and never as mastery evidence.
                              </p>
                            </>
                          )}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
                {data.unmappedConceptsTruncated && (
                  <p className="mt-2 text-xs text-muted-foreground">The list is bounded — the count above is the honest total.</p>
                )}
              </>
            )}
          </div>

          {/* semantics disclosure */}
          <details className="mt-6 rounded-lg border border-border bg-elevated px-4 py-3">
            <summary className="cursor-pointer text-sm font-medium text-foreground">How document mappings work</summary>
            <dl className="mt-3 space-y-2 text-xs text-muted-foreground">
              <div>
                <dt className="font-semibold text-foreground">Where mappings come from</dt>
                <dd>{DOCUMENT_MAPPING_SEMANTICS.source}</dd>
              </div>
              <div>
                <dt className="font-semibold text-foreground">The truth states</dt>
                <dd>{DOCUMENT_MAPPING_SEMANTICS.states}</dd>
              </div>
              <div>
                <dt className="font-semibold text-foreground">Suggestions</dt>
                <dd>{DOCUMENT_MAPPING_SEMANTICS.suggestionRule}</dd>
              </div>
              <div>
                <dt className="font-semibold text-foreground">Confirmation vs verification</dt>
                <dd>{DOCUMENT_MAPPING_SEMANTICS.verificationRule}</dd>
              </div>
              <div>
                <dt className="font-semibold text-foreground">Staleness</dt>
                <dd>{DOCUMENT_MAPPING_SEMANTICS.stalenessRule}</dd>
              </div>
              <div>
                <dt className="font-semibold text-foreground">Mastery is untouched</dt>
                <dd>{DOCUMENT_MAPPING_SEMANTICS.masteryRule}</dd>
              </div>
              <div>
                <dt className="font-semibold text-foreground">Privacy</dt>
                <dd>{DOCUMENT_MAPPING_SEMANTICS.privacyRule}</dd>
              </div>
            </dl>
          </details>
        </>
      )}
    </section>
  )
}
