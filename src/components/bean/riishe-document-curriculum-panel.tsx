'use client'

// ─── Document curriculum panel — RIISHE workspace tab ─────────────────────────
// (RIISHE-PERSONAL-LEARNING-INTELLIGENCE-1)
//
// The "Curriculum" tab of the document workspace (#/riishe/<docId>): every
// mapping of THIS document across both curriculum domains, the deterministic
// suggestion flow over the analysis the pipeline already produced, and the
// status-appropriate actions (confirm / reject / revoke). Remap lives in the
// #/learning hub, where the honest concept picker exists; the panel links
// there for stale mappings.
//
// Honesty: a suggestion is NEVER a verified mapping; suggestion cards always
// carry the unverified provenance; stale mappings say exactly why they went
// stale; nothing here claims or changes mastery.

import { useCallback, useEffect, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useAppStore } from '@/lib/store'
import { api } from '@/lib/api'
import type { DocumentMappingsForDocumentResponseDTO } from '@/lib/learning/document-mapping-dto'
import type { DocumentMappingDTO, DocumentMappingStatus } from '@/lib/learning/document-mapping-dto'
import { DOCUMENT_MAPPING_SEMANTICS } from '@/lib/learning/document-mapping-dto'
import { AlertTriangle, Check, Link2, Loader2, Sparkles, Undo2, X } from 'lucide-react'

const STATUS_META: Record<DocumentMappingStatus, { label: string; className: string }> = {
  SUGGESTED: { label: 'Suggested — unverified', className: 'border-gold/50 bg-gold/10 text-gold' },
  OWNER_CONFIRMED: { label: 'Confirmed by you', className: 'border-success/40 bg-success/10 text-success' },
  CURATOR_VERIFIED: { label: 'Curator verified', className: 'border-primary/40 bg-primary/10 text-primary' },
  REJECTED: { label: 'Rejected', className: 'border-border bg-muted text-muted-foreground' },
  REVOKED: { label: 'Revoked', className: 'border-border bg-muted text-muted-foreground' },
  STALE: { label: 'Stale — needs review', className: 'border-destructive/40 bg-destructive/10 text-destructive' },
}

const STALE_COPY: Record<string, string> = {
  DOCUMENT_DELETED: 'This document was deleted — the mapping survives as history.',
  DOCUMENT_CONTENT_CHANGED: 'The document content changed after the mapping was recorded.',
  TARGET_UNRESOLVED: 'The mapped curriculum concept no longer resolves in the catalogue.',
  TARGET_CHANGED: 'The node now resolves to a different curriculum concept.',
}

function PanelMappingRow({
  guestId,
  mapping,
  busy,
  onAction,
}: {
  guestId: string
  mapping: DocumentMappingDTO
  busy: string | null
  onAction: (key: string, fn: () => Promise<void>) => Promise<void>
}) {
  const [confirmingRevoke, setConfirmingRevoke] = useState(false)
  const meta = STATUS_META[mapping.status]
  const isLive = mapping.status === 'OWNER_CONFIRMED' || mapping.status === 'CURATOR_VERIFIED'

  const evidence = (() => {
    if (mapping.evidence.kind === 'PAGE' && mapping.evidence.pages && mapping.evidence.pages.length > 0) {
      return `pages ${mapping.evidence.pages.slice(0, 6).join(', ')}${mapping.evidence.pages.length > 6 ? '…' : ''}`
    }
    if (mapping.evidence.kind === 'SECTION') return `section ${mapping.evidence.locator ?? ''}`.trim()
    if (mapping.evidence.kind === 'TOPIC_LABEL') return 'document topic label'
    return 'whole document'
  })()

  return (
    <li className="rounded-lg border border-border bg-elevated px-3 py-2.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className={meta.className}>
              {meta.label}
            </Badge>
            <span className="text-xs text-muted-foreground">{mapping.domain === 'EXAM' ? 'Exam curriculum' : 'Academic curriculum'}</span>
          </div>
          <p className="mt-1.5 text-sm font-medium text-foreground">{mapping.targetLabel}</p>
          {mapping.targetChainLabel && <p className="mt-0.5 truncate text-xs text-muted-foreground">{mapping.targetChainLabel}</p>}
          <p className="mt-1 text-xs text-muted-foreground">{evidence}</p>
          {mapping.status === 'SUGGESTED' && mapping.originNote && (
            <p className="mt-1 text-xs italic text-muted-foreground">{mapping.originNote}</p>
          )}
          {mapping.status === 'STALE' && mapping.staleReason && (
            <p className="mt-1.5 flex items-start gap-1.5 text-xs text-destructive">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
              <span>{STALE_COPY[mapping.staleReason] ?? 'This mapping needs review.'}</span>
            </p>
          )}
          {mapping.verifiedAt && (
            <p className="mt-1 text-xs text-muted-foreground">Verified by a BEAN curator · {new Date(mapping.verifiedAt).toLocaleString()}</p>
          )}
        </div>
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
                {busy === `confirm:${mapping.id}` ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" aria-hidden /> : <Check className="mr-1 h-3.5 w-3.5" aria-hidden />}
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
          {isLive && !confirmingRevoke && (
            <Button variant="ghost" size="sm" className="min-h-[44px] text-muted-foreground" disabled={busy !== null} onClick={() => setConfirmingRevoke(true)}>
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
        </div>
      </div>
    </li>
  )
}

export function DocumentCurriculumPanel({
  guestId,
  documentId,
  documentStatus,
}: {
  guestId: string
  documentId: string
  documentStatus: string
}) {
  const navigate = useAppStore(s => s.navigate)
  const [data, setData] = useState<DocumentMappingsForDocumentResponseDTO | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [suggesting, setSuggesting] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const r = await api.documentMappingsForDocument(guestId, documentId)
      setData(r)
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'The curriculum mappings could not be loaded. Try again.')
    } finally {
      setLoading(false)
    }
  }, [guestId, documentId])

  useEffect(() => {
    void load()
  }, [load])

  const runAction = useCallback(
    async (key: string, fn: () => Promise<void>) => {
      setBusy(key)
      setNotice(null)
      try {
        await fn()
        await load()
      } catch (e) {
        setNotice(e instanceof Error ? e.message : 'The action could not be completed. Try again.')
      } finally {
        setBusy(null)
      }
    },
    [load],
  )

  const suggest = () =>
    void runAction('suggest', async () => {
      setSuggesting(true)
      try {
        const r = await api.suggestDocumentMappings(guestId, documentId)
        const created = r.created.length
        setNotice(
          created === 0
            ? r.unmatchedTopics.length > 0
              ? 'No confident curriculum matches were found for this material — nothing was suggested rather than guessing.'
              : 'Every curriculum match already has a mapping here — nothing new was suggested.'
            : `${created} suggestion${created === 1 ? '' : 's'} recorded — each one waits for your explicit confirmation and is never auto-verified.`,
        )
      } finally {
        setSuggesting(false)
      }
    })

  const analysisAvailable = documentStatus === 'READY'
  const mappings = data?.mappings ?? []
  const suggestions = mappings.filter(m => m.status === 'SUGGESTED')
  const stale = mappings.filter(m => m.status === 'STALE')
  const established = mappings.filter(m => m.status === 'OWNER_CONFIRMED' || m.status === 'CURATOR_VERIFIED')
  const history = mappings.filter(m => m.status === 'REJECTED' || m.status === 'REVOKED')

  return (
    <div aria-label="Document curriculum mappings">
      <p role="status" aria-live="polite" className="sr-only">
        {notice ?? ''}
      </p>

      <div className="rounded-lg border border-border bg-elevated px-4 py-3">
        <p className="text-sm font-medium text-foreground">Curriculum links for this material</p>
        <p className="mt-1 text-xs text-muted-foreground">
          Connect this document (or its exact pages) to real curriculum concepts. A link is learning context — reading,
          uploading or mapping this document never changes mastery.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="outline" size="sm" className="min-h-[44px]" disabled={busy !== null || !analysisAvailable || suggesting} onClick={suggest}>
            {suggesting || busy === 'suggest' ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" aria-hidden /> : <Sparkles className="mr-1 h-3.5 w-3.5" aria-hidden />}
            Propose curriculum links
          </Button>
          {!analysisAvailable && (
            <span className="self-center text-xs text-muted-foreground" role="status">
              Suggestions need the analysis to finish first.
            </span>
          )}
        </div>
      </div>

      {notice && (
        <p className="mt-3 rounded-lg border border-border bg-muted px-3 py-2 text-xs text-muted-foreground" aria-label="Mapping update">
          {notice}
        </p>
      )}

      {loading ? (
        <div className="mt-4 space-y-3" aria-hidden="true">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      ) : loadError ? (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <p className="text-sm text-destructive">{loadError}</p>
          <Button variant="outline" size="sm" className="min-h-[44px]" onClick={() => void load()}>
            Retry
          </Button>
        </div>
      ) : mappings.length === 0 ? (
        <div className="mt-4 rounded-lg border border-border bg-elevated px-4 py-4 text-sm text-muted-foreground">
          <p className="font-medium text-foreground">No curriculum links yet</p>
          <p className="mt-1">
            Propose links from this document&apos;s analysis above. Every proposal is recorded as an unverified suggestion —
            you confirm it, or an authorized curator verifies it. Nothing is ever auto-confirmed.
          </p>
        </div>
      ) : (
        <div className="mt-4 space-y-5">
          {suggestions.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold text-foreground">Suggestions awaiting your decision ({suggestions.length})</h3>
              <ul className="mt-2 space-y-2">
                {suggestions.map(m => (
                  <PanelMappingRow key={m.id} guestId={guestId} mapping={m} busy={busy} onAction={runAction} />
                ))}
              </ul>
            </div>
          )}
          {stale.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold text-foreground">Stale — review needed ({stale.length})</h3>
              <p className="mt-1 text-xs text-muted-foreground">Remap these in the Learning hub, where the corrected concept picker lives.</p>
              <ul className="mt-2 space-y-2">
                {stale.map(m => (
                  <PanelMappingRow key={m.id} guestId={guestId} mapping={m} busy={busy} onAction={runAction} />
                ))}
              </ul>
              <Button variant="outline" size="sm" className="mt-2 min-h-[44px]" onClick={() => navigate({ view: 'learning' })}>
                <Link2 className="mr-1 h-3.5 w-3.5" aria-hidden />
                Review in the Learning hub
              </Button>
            </div>
          )}
          {established.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold text-foreground">Recorded mappings ({established.length})</h3>
              <ul className="mt-2 space-y-2">
                {established.map(m => (
                  <PanelMappingRow key={m.id} guestId={guestId} mapping={m} busy={busy} onAction={runAction} />
                ))}
              </ul>
            </div>
          )}
          {history.length > 0 && (
            <details className="rounded-lg border border-border bg-elevated px-4 py-3">
              <summary className="cursor-pointer text-sm font-medium text-foreground">Past decisions ({history.length}) — kept as history</summary>
              <ul className="mt-2 space-y-2">
                {history.map(m => (
                  <PanelMappingRow key={m.id} guestId={guestId} mapping={m} busy={busy} onAction={runAction} />
                ))}
              </ul>
            </details>
          )}
          {data?.mappingsTruncated && (
            <p className="text-xs text-muted-foreground">Showing the {mappings.length} most recent mappings — older history stays recorded.</p>
          )}
          <details className="rounded-lg border border-border bg-elevated px-4 py-3">
            <summary className="cursor-pointer text-sm font-medium text-foreground">How curriculum links work</summary>
            <dl className="mt-3 space-y-2 text-xs text-muted-foreground">
              <div>
                <dt className="font-semibold text-foreground">Suggestions</dt>
                <dd>{DOCUMENT_MAPPING_SEMANTICS.suggestionRule}</dd>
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
        </div>
      )}
    </div>
  )
}
