'use client'

// ─── Portable Learning Passport (PORTABLE-LEARNING-PASSPORT-1) ─────────────────
// One connected section of the existing #/learning hub, right below the proofs
// of mastery. It answers the honest questions:
//   • What qualifies for my passport right now? (only records that genuinely
//     qualify — nothing revoked, superseded, expired, pending or offline)
//   • What was left out, and why? (the excluded records are named and counted)
//   • How do I take it with me? (download the versioned bean-passport-v1
//     artifact — a historical snapshot with a documented integrity recipe)
//   • How does verification work? (integrity offline; authenticity and current
//     truth only through BEAN, while I keep sharing enabled)
//   • Who sees what when I share? (private by default; one consent-gated,
//     revocable verification code; BEAN cannot recall a copied file)
//
// Honesty doctrine (same as the rest of the learning hub):
//   • The passport never contains identity, attempts, answers or account-export
//     content — it is a deliberately curated learning record.
//   • A hash proves the file is unaltered, not that anyone issued it.
//   • A downloaded passport is a snapshot; only live verification reports truth.
//   • No internal infrastructure, availability or fallback-mode language.

import { useCallback, useEffect, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { EmptyState } from '@/components/bean/empty-state'
import { Download, Globe, IdCard, Link2, Link2Off, ScrollText } from 'lucide-react'
import { api, learnerTimezone } from '@/lib/api'
import { PASSPORT_SEMANTICS, type PassportOwnerViewDTO } from '@/lib/learning/passport-dto'

const LEARNER_TZ = learnerTimezone()

const CLAIM_STATE_META: Record<string, { label: string; className: string }> = {
  DEMONSTRATED: { label: 'Currently demonstrated', className: 'border-success/40 text-success bg-success/10' },
  REGRESSED: { label: 'Currently regressed', className: 'border-destructive bg-destructive/20 text-destructive' },
  INSUFFICIENT_EVIDENCE: { label: 'Evidence moved on', className: 'border-border text-muted-foreground bg-muted' },
  NOT_ASSESSED: { label: 'No longer assessed', className: 'border-border text-muted-foreground bg-muted' },
  NOT_ASSESSABLE: { label: 'No instrument today', className: 'border-border text-muted-foreground bg-muted' },
  UNRESOLVED: { label: 'Topic unresolved', className: 'border-border text-muted-foreground bg-muted' },
}

const EXCLUDED_PROOF_LABEL: Record<string, string> = {
  REVOKED_OR_SUPERSEDED: 'Revoked or superseded',
  INTEGRITY_FAILED: 'Integrity could not be verified',
  NODE_UNRESOLVED: 'Topic no longer in the catalogue',
  CURRENT_STATE_NOT_STRONG: 'Current mastery no longer holds the demonstrated band',
  CURRENT_EVIDENCE_INSUFFICIENT: 'Current evidence no longer meets the rule',
}

const EXCLUDED_CREDENTIAL_LABEL: Record<string, string> = {
  REVOKED: 'Revoked by the issuer',
  EXPIRED: 'Past its expiry date',
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-IN', { year: 'numeric', month: 'short', day: 'numeric' })
}

export function PassportSection({ guestId }: { guestId: string }) {
  const [data, setData] = useState<PassportOwnerViewDTO | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [busy, setBusy] = useState<'download' | 'share' | 'unshare' | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [sharedLink, setSharedLink] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const r = await api.learningPassport(guestId)
      setData(r)
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'The passport could not be loaded. Try again.')
    } finally {
      setLoading(false)
    }
  }, [guestId])

  useEffect(() => {
    void load()
  }, [load])

  const download = () => {
    if (busy) return
    setBusy('download')
    setNotice(null)
    void (async () => {
      try {
        const artifact = await api.learningPassportArtifact(guestId)
        const blob = new Blob([JSON.stringify(artifact, null, 2)], { type: 'application/json' })
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = 'bean-passport-v1.json'
        document.body.appendChild(a)
        a.click()
        a.remove()
        URL.revokeObjectURL(url)
        setNotice(
          `Passport downloaded — ${artifact.body.summary.proofCount} proof claim${artifact.body.summary.proofCount === 1 ? '' : 's'} and ${artifact.body.summary.credentialCount} credential${artifact.body.summary.credentialCount === 1 ? '' : 's'}, with the integrity hash and the offline recipe. It is a snapshot: it does not update by itself, and downloading it does not share anything.`,
        )
      } catch (e) {
        setNotice(e instanceof Error ? e.message : 'The passport could not be downloaded. Try again.')
      } finally {
        setBusy(null)
      }
    })()
  }

  const share = (enable: boolean) => {
    if (busy) return
    setBusy(enable ? 'share' : 'unshare')
    setNotice(null)
    void (async () => {
      try {
        const r = await api.shareLearningPassport(guestId, enable)
        if (enable && r.verificationUrl) {
          setSharedLink(r.verificationUrl)
          setNotice(
            'Passport verification enabled. The code is shown once below — anyone holding it can check the CURRENT facts of the records in your passport against BEAN, never your attempts, answers or identity. Disabling sharing stops it immediately.',
          )
        } else if (!enable) {
          setSharedLink(null)
          setNotice('Passport verification disabled. The previous code stops working immediately. Files already downloaded by others cannot be recalled — BEAN can only stop answering about them.')
        }
        await load()
      } catch (e) {
        setNotice(e instanceof Error ? e.message : 'The sharing state could not be updated. Try again.')
      } finally {
        setBusy(null)
      }
    })()
  }

  const artifact = data?.artifact ?? null
  const summary = artifact?.body.summary ?? null
  const proofs = artifact?.body.proofs ?? []
  const credentials = artifact?.body.credentials ?? []

  return (
    <section aria-label="Portable learning passport" className="mt-8">
      <a id="passport" aria-hidden="true" />

      {/* polite live region for announcements */}
      <p role="status" aria-live="polite" className="sr-only">
        {notice ?? ''}
      </p>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-foreground">
            <IdCard className="h-5 w-5 text-primary" aria-hidden />
            Portable learning passport
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Your learning record you can carry beyond BEAN: only records that genuinely qualify, with integrity
            information and honest lifecycle status. Private by default — you decide what is exported and who can verify it.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" className="min-h-[44px]" disabled={loading || busy !== null} onClick={download}>
            {busy === 'download' ? (
              <ScrollText className="mr-1 h-3.5 w-3.5 animate-spin" aria-hidden />
            ) : (
              <Download className="mr-1 h-3.5 w-3.5" aria-hidden />
            )}
            Download passport
          </Button>
          {data?.shareState.shared ? (
            <Button variant="outline" size="sm" className="min-h-[44px]" disabled={busy !== null} onClick={() => share(false)}>
              {busy === 'unshare' ? (
                <Link2Off className="mr-1 h-3.5 w-3.5 animate-spin" aria-hidden />
              ) : (
                <Link2Off className="mr-1 h-3.5 w-3.5" aria-hidden />
              )}
              Disable verification
            </Button>
          ) : (
            <Button variant="outline" size="sm" className="min-h-[44px]" disabled={loading || busy !== null} onClick={() => share(true)}>
              {busy === 'share' ? (
                <Link2 className="mr-1 h-3.5 w-3.5 animate-spin" aria-hidden />
              ) : (
                <Link2 className="mr-1 h-3.5 w-3.5" aria-hidden />
              )}
              Enable verification
            </Button>
          )}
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
          <EmptyState title="Passport could not be loaded" description={loadError} actionLabel="Retry" onAction={() => void load()} />
        </div>
      ) : !data || !artifact || !summary ? (
        <div className="mt-4">
          <EmptyState
            title="No passport records yet"
            description="The passport collects records that already qualify — proofs of mastery you have issued and credentials your institution has issued. Neither exists yet."
          />
        </div>
      ) : (
        <>
          {/* one-time verification code disclosure */}
          {sharedLink && (
            <div className="mt-4 rounded-lg border border-success/40 bg-success/10 px-3 py-3" aria-label="Verification code">
              <p className="text-xs font-medium text-success">Verification code (shown once — store it now)</p>
              <p className="mt-1 break-all font-mono text-xs text-foreground">{sharedLink}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="min-h-[44px]"
                  onClick={() => {
                    void navigator.clipboard?.writeText(sharedLink).then(() => setNotice('Verification link copied to the clipboard.'))
                  }}
                >
                  Copy link
                </Button>
                <Button variant="ghost" size="sm" className="min-h-[44px] text-muted-foreground" onClick={() => setSharedLink(null)}>
                  Dismiss
                </Button>
              </div>
            </div>
          )}

          {/* explicit notice */}
          {notice && !sharedLink && (
            <p className="mt-4 rounded-lg border border-border bg-muted px-3 py-2 text-xs text-muted-foreground" aria-label="Passport update">
              {notice}
            </p>
          )}

          {/* summary */}
          <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <Badge variant="outline" className="border-border text-muted-foreground bg-muted">
              {summary.proofCount} proof claim{summary.proofCount === 1 ? '' : 's'}
            </Badge>
            <Badge variant="outline" className="border-border text-muted-foreground bg-muted">
              {summary.credentialCount} credential{summary.credentialCount === 1 ? '' : 's'}
            </Badge>
            <span className="font-mono">integrity {artifact.integrity.passportHash.slice(0, 16)}…</span>
            {data.shareState.shared ? (
              <Badge variant="outline" className="border-success/40 text-success bg-success/10">
                Verification enabled
              </Badge>
            ) : (
              <span>Private — no verification code exists</span>
            )}
          </div>
          {!data.credentialsAvailable && (
            <p className="mt-2 text-xs text-muted-foreground">
              Institution credentials require a BEAN account — as a guest learner your passport carries your proofs of
              mastery only.
            </p>
          )}

          {/* included records */}
          {proofs.length === 0 && credentials.length === 0 ? (
            <p className="mt-4 rounded-lg border border-border bg-elevated px-3 py-3 text-sm text-muted-foreground">
              Nothing qualifies for the passport yet. A proof of mastery you issued enters the passport while the mastery
              engine still holds the demonstrated band for its topic; an institution credential enters while it is valid
              (not revoked, not past its expiry date).
            </p>
          ) : (
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              {proofs.length > 0 && (
                <div>
                  <h3 className="text-sm font-semibold text-foreground">Proof claims (from your proofs of mastery)</h3>
                  <ul className="mt-2 max-h-96 space-y-2 overflow-y-auto [scrollbar-width:thin]">
                    {proofs.map((p) => {
                      const live = data.includedProofs.find((ip) => ip.contentHash === p.contentHash)
                      const meta = CLAIM_STATE_META[live?.claimState ?? 'DEMONSTRATED'] ?? CLAIM_STATE_META.DEMONSTRATED
                      return (
                        <li key={p.contentHash} className="rounded-lg border border-border bg-elevated px-3 py-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="min-w-0 text-sm font-medium text-foreground">
                              <ScrollText className="mr-1.5 inline h-3.5 w-3.5 align-[-2px] text-success" aria-hidden />
                              {p.claim.nodeLabel}
                            </span>
                            <Badge variant="outline" className={meta.className}>
                              {meta.label}
                            </Badge>
                          </div>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {p.claim.scopeLabel} · strong command demonstrated · issued {formatDate(p.issuedAt)}
                          </p>
                          <p className="mt-0.5 text-xs text-muted-foreground/80">
                            {p.claim.evidence.evidenceQuestions} distinct question{p.claim.evidence.evidenceQuestions === 1 ? '' : 's'} answered ·{' '}
                            {p.claim.evidence.accuracyPct}% accuracy · content fingerprint {p.contentHash.slice(0, 16)}…
                            {live?.reviewRecommended ? ' · review recommended by the documented cadence' : ''}
                          </p>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              )}
              {credentials.length > 0 && (
                <div>
                  <h3 className="text-sm font-semibold text-foreground">Institution credentials (currently valid)</h3>
                  <ul className="mt-2 max-h-96 space-y-2 overflow-y-auto [scrollbar-width:thin]">
                    {credentials.map((c) => (
                      <li key={c.credentialFingerprint} className="rounded-lg border border-border bg-elevated px-3 py-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="min-w-0 text-sm font-medium text-foreground">
                            <Globe className="mr-1.5 inline h-3.5 w-3.5 align-[-2px] text-primary" aria-hidden />
                            {c.credentialName}
                          </span>
                          <Badge variant="outline" className="border-success/40 text-success bg-success/10">
                            Valid now
                          </Badge>
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground">
                          Issued by {c.issuer.name} · BEAN-verified organization ({c.issuer.beanVerificationStatus}) · issued{' '}
                          {formatDate(c.issuedDate)}
                          {c.expiryDate ? ` · expires ${formatDate(c.expiryDate)}` : ' · no expiry date'}
                        </p>
                        {c.credentialDescription && (
                          <p className="mt-0.5 text-xs text-muted-foreground/80">{c.credentialDescription}</p>
                        )}
                        {c.credentialReference && (
                          <p className="mt-0.5 font-mono text-xs text-muted-foreground/80">reference {c.credentialReference}</p>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* excluded records — named and counted, never silently dropped */}
          {(data.excludedProofs.length > 0 || data.excludedCredentials.length > 0) && (
            <details className="mt-5 rounded-lg border border-border bg-elevated px-3 py-2.5">
              <summary className="cursor-pointer text-sm font-medium text-foreground">
                Not in the passport ({data.excludedProofs.length + data.excludedCredentials.length} record
                {data.excludedProofs.length + data.excludedCredentials.length === 1 ? '' : 's'} left out)
              </summary>
              <ul className="mt-2 max-h-96 space-y-2 overflow-y-auto [scrollbar-width:thin]">
                {data.excludedProofs.map((e, i) => (
                  <li key={`ep-${i}`} className="rounded-lg border border-border bg-muted px-3 py-2">
                    <p className="text-xs font-medium text-foreground">
                      {e.nodeLabel} — {EXCLUDED_PROOF_LABEL[e.reason] ?? e.reason}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">{e.detail}</p>
                  </li>
                ))}
                {data.excludedCredentials.map((e, i) => (
                  <li key={`ec-${i}`} className="rounded-lg border border-border bg-muted px-3 py-2">
                    <p className="text-xs font-medium text-foreground">
                      {e.credentialName} — {EXCLUDED_CREDENTIAL_LABEL[e.reason] ?? e.reason}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">{e.detail}</p>
                  </li>
                ))}
              </ul>
            </details>
          )}

          {/* honest computation + verification disclosure */}
          <details className="mt-5 rounded-lg border border-border bg-elevated px-3 py-2.5">
            <summary className="cursor-pointer text-sm font-medium text-foreground">How the passport works</summary>
            <div className="mt-2 space-y-2 text-xs text-muted-foreground">
              <p>{PASSPORT_SEMANTICS.included}</p>
              <p>{PASSPORT_SEMANTICS.notIncluded}</p>
              <p>{PASSPORT_SEMANTICS.verification}</p>
              <p>{PASSPORT_SEMANTICS.issuer}</p>
              <p>{PASSPORT_SEMANTICS.snapshotVsLive}</p>
              <p>{PASSPORT_SEMANTICS.sharing}</p>
            </div>
          </details>
        </>
      )}
    </section>
  )
}
