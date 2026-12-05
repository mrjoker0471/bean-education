'use client'

// ─── Proofs of mastery (PROOF-OF-MASTERY-AND-ABILITY-1) ───────────────────────
// One connected section of the existing #/learning hub, right below the
// Learning Digital Twin. It answers three honest questions:
//   • What can I prove right now? (deterministic eligibility over the existing
//     mastery engines — the same rule embedded in every claim)
//   • What am I working toward? (specific, factual missing requirements)
//   • What have I issued? (private-by-default proof records with explicit
//     consent-gated sharing, revocation and a portable artifact)
//
// Honesty doctrine (same as the rest of the learning hub):
//   • A proof states exactly what was demonstrated against the documented
//     rule — nothing more. No predictions, no invented credentials.
//   • Proof statements and verification links never expose attempts, answers
//     or the internal learner identity.
//   • Missing evidence is stated specifically, never as discouragement.
//   • No internal infrastructure, availability or fallback-mode language.

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { EmptyState } from '@/components/bean/empty-state'
import { Award, Ban, Download, Link2, Link2Off, RotateCcw, ShieldCheck } from 'lucide-react'
import { api, learnerTimezone } from '@/lib/api'
import {
  PROOF_SEMANTICS,
  type LearningProofsResponseDTO,
  type ProofEligibilityDTO,
  type ProofRecordDTO,
  type ProofStatus,
} from '@/lib/learning/proof-dto'

const LEARNER_TZ = learnerTimezone()

const STATUS_META: Record<ProofStatus, { label: string; className: string }> = {
  ACTIVE: { label: 'Active', className: 'border-success/40 text-success bg-success/10' },
  REVOKED: { label: 'Revoked', className: 'border-destructive bg-destructive/20 text-destructive' },
  SUPERSEDED: { label: 'Superseded', className: 'border-border text-muted-foreground bg-muted' },
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-IN', { year: 'numeric', month: 'short', day: 'numeric' })
}

function evidenceLine(e: ProofRecordDTO['claim']['evidence']): string {
  return `${e.evidenceQuestions} distinct question${e.evidenceQuestions === 1 ? '' : 's'} answered · ${e.accuracyPct}% accuracy · ${e.correctDistinct} correct (distinct) · ${e.attemptCount} attempt${e.attemptCount === 1 ? '' : 's'}`
}

function missingLine(el: ProofEligibilityDTO): string {
  if (!el.assessable) return 'No verified questions exist for this topic, so no instrument can assess it today.'
  return el.missingRequirements.join(' ') || 'The documented rule is not met yet.'
}

function ProofRow({
  proof,
  busy,
  confirmingRevoke,
  onIssueNotice,
  onShare,
  onRevoke,
  onRequestRevoke,
  onDownload,
}: {
  proof: ProofRecordDTO
  busy: string | null
  confirmingRevoke: boolean
  onIssueNotice: (msg: string) => void
  onShare: (proof: ProofRecordDTO, enable: boolean) => void
  onRevoke: (proof: ProofRecordDTO) => void
  onRequestRevoke: (proofId: string | null) => void
  onDownload: (proof: ProofRecordDTO) => void
}) {
  const meta = STATUS_META[proof.status]
  const isActive = proof.status === 'ACTIVE'
  return (
    <li className="rounded-lg border border-border bg-elevated px-3 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="min-w-0 text-sm font-medium text-foreground">
          <ShieldCheck className="mr-1.5 inline h-3.5 w-3.5 align-[-2px] text-success" aria-hidden />
          {proof.claim.nodeLabel}
        </span>
        <Badge variant="outline" className={meta.className}>
          {meta.label}
        </Badge>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        Demonstrated strong command · {evidenceLine(proof.claim.evidence)} · issued {formatDate(proof.issuedAt)}
      </p>
      <p className="mt-0.5 text-xs text-muted-foreground/80">
        Content fingerprint {proof.contentHash.slice(0, 16)}… · {proof.sharedAt ? 'verification link enabled' : 'private — no verification link'}
        {proof.status === 'SUPERSEDED' && proof.supersededByProofId ? ' · superseded by a newer proof of the same topic' : ''}
        {proof.status === 'REVOKED' && proof.revokedAt ? ` · revoked ${formatDate(proof.revokedAt)}` : ''}
      </p>
      {isActive && (
        <div className="mt-2 flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            className="min-h-[44px]"
            disabled={busy !== null}
            onClick={() => onShare(proof, !proof.sharedAt)}
          >
            {busy === `share:${proof.proofId}` ? (
              <RotateCcw className="mr-1 h-3.5 w-3.5 animate-spin" aria-hidden />
            ) : proof.sharedAt ? (
              <Link2Off className="mr-1 h-3.5 w-3.5" aria-hidden />
            ) : (
              <Link2 className="mr-1 h-3.5 w-3.5" aria-hidden />
            )}
            {proof.sharedAt ? 'Disable verification link' : 'Enable verification link'}
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="min-h-[44px]"
            disabled={busy !== null}
            onClick={() => onDownload(proof)}
          >
            <Download className="mr-1 h-3.5 w-3.5" aria-hidden />
            Download proof file
          </Button>
          {confirmingRevoke ? (
            <Button
              variant="destructive"
              size="sm"
              className="min-h-[44px]"
              disabled={busy !== null}
              onClick={() => onRevoke(proof)}
            >
              <Ban className="mr-1 h-3.5 w-3.5" aria-hidden />
              Confirm revoke
            </Button>
          ) : (
            <Button
              variant="ghost"
              size="sm"
              className="min-h-[44px] text-muted-foreground hover:text-destructive"
              disabled={busy !== null}
              onClick={() => onRequestRevoke(proof.proofId)}
            >
              Revoke
            </Button>
          )}
        </div>
      )}
    </li>
  )
}

export function ProofsSection({ guestId }: { guestId: string }) {
  const [domain, setDomain] = useState<'EXAM' | 'ACADEMIC'>('EXAM')
  const [data, setData] = useState<LearningProofsResponseDTO | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [sharedLink, setSharedLink] = useState<string | null>(null)
  const [confirmingRevokeId, setConfirmingRevokeId] = useState<string | null>(null)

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
        const r = await api.learningProofs(guestId, opts)
        setData(r)
      } catch (e) {
        setLoadError(e instanceof Error ? e.message : 'The proof records could not be loaded. Try again.')
      } finally {
        setLoading(false)
      }
    },
    [guestId],
  )

  useEffect(() => {
    void load('EXAM')
  }, [load])

  const switchDomain = (next: 'EXAM' | 'ACADEMIC') => {
    if (next === domain) return
    setDomain(next)
    setSharedLink(null)
    setConfirmingRevokeId(null)
    void load(next)
  }

  const selectScope = (slug: string) => {
    void load(domain, slug)
  }

  const runAction = useCallback(
    async (key: string, fn: () => Promise<void>) => {
      setBusy(key)
      setNotice(null)
      try {
        await fn()
      } catch (e) {
        setNotice(e instanceof Error ? e.message : 'The action could not be completed. Try again.')
      } finally {
        setBusy(null)
      }
    },
    [],
  )

  const issue = (el: ProofEligibilityDTO) =>
    runAction(`issue:${el.nodeId}`, async () => {
      const r = await api.issueLearningProof(guestId, { domain, nodeId: el.nodeId, kind: 'TOPIC_MASTERY_STRONG' })
      setNotice(`Proof recorded for ${r.proof.claim.nodeLabel}. It is private until you explicitly enable a verification link.`)
      await load(domain, data?.scopeKey)
    })

  const share = (proof: ProofRecordDTO, enable: boolean) =>
    runAction(`share:${proof.proofId}`, async () => {
      const r = await api.shareLearningProof(guestId, proof.proofId, enable)
      if (enable && r.verificationUrl) {
        setSharedLink(r.verificationUrl)
        setNotice('Verification link enabled. The link is shown once below — anyone holding it can verify this proof\u2019s facts, never your attempts or answers.')
      } else if (!enable) {
        setSharedLink(null)
        setNotice('Verification link disabled. The previous link stops working immediately.')
      }
      await load(domain, data?.scopeKey)
    })

  const revoke = (proof: ProofRecordDTO) =>
    runAction(`revoke:${proof.proofId}`, async () => {
      await api.revokeLearningProof(guestId, proof.proofId)
      setConfirmingRevokeId(null)
      setNotice(`Proof for ${proof.claim.nodeLabel} revoked. Verification links for it now report the revoked state.`)
      await load(domain, data?.scopeKey)
    })

  const download = (proof: ProofRecordDTO) =>
    runAction(`artifact:${proof.proofId}`, async () => {
      const artifact = await api.learningProofArtifact(guestId, proof.proofId)
      const blob = new Blob([JSON.stringify(artifact, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = 'bean-proof.json'
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
      setNotice(`Proof file downloaded for ${proof.claim.nodeLabel}. It contains the claim, its integrity hash and the offline verification recipe — never attempts or answers.`)
    })

  const scopeOptions =
    domain === 'EXAM'
      ? (data?.exams ?? []).map((e) => ({ value: e.slug, label: e.name }))
      : (data?.courses ?? []).map((c) => ({ value: c.slug, label: c.title }))

  const eligible = useMemo(() => (data?.eligibility ?? []).filter((e) => e.eligible), [data])
  const working = useMemo(() => {
    const items = (data?.eligibility ?? []).filter((e) => !e.eligible && e.assessable && e.provenance)
    return items.slice(0, 8)
  }, [data])
  const workingTotal = useMemo(
    () => (data?.eligibility ?? []).filter((e) => !e.eligible && e.assessable && e.provenance).length,
    [data],
  )
  const proofs = data?.proofs ?? []
  const activeCount = proofs.filter((p) => p.status === 'ACTIVE').length

  return (
    <section aria-label="Proofs of mastery" className="mt-8">
      <a id="proofs" aria-hidden="true" />

      {/* polite live region for announcements */}
      <p role="status" aria-live="polite" className="sr-only">
        {notice ?? ''}
      </p>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-foreground">
            <Award className="h-5 w-5 text-primary" aria-hidden />
            Proofs of mastery
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            A proof is a factual, evidence-backed statement of what you have demonstrated against the documented rule —
            private by default, shareable only by your explicit consent, revocable at any time.
          </p>
        </div>
        <div role="group" aria-label="Proof domain" className="flex gap-1.5">
          <Button
            variant={domain === 'EXAM' ? 'default' : 'outline'}
            size="sm"
            className="min-h-[44px]"
            aria-pressed={domain === 'EXAM'}
            onClick={() => switchDomain('EXAM')}
          >
            Exam
          </Button>
          <Button
            variant={domain === 'ACADEMIC' ? 'default' : 'outline'}
            size="sm"
            className="min-h-[44px]"
            aria-pressed={domain === 'ACADEMIC'}
            onClick={() => switchDomain('ACADEMIC')}
          >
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
            title="Proofs could not be loaded"
            description={loadError}
            actionLabel="Retry"
            onAction={() => void load(domain, data?.scopeKey)}
          />
        </div>
      ) : !data || scopeOptions.length === 0 ? (
        <div className="mt-4">
          <EmptyState
            title={domain === 'EXAM' ? 'No exam scopes are available yet' : 'No courses are available yet'}
            description="Proofs attach to real curriculum topics. Once a scope is available you can see exactly what its evidence supports proving."
          />
        </div>
      ) : (
        <>
          {/* scope selector */}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <label htmlFor="learning-proofs-scope" className="sr-only">
              Select {domain === 'EXAM' ? 'an exam' : 'a course'} to view its proofs
            </label>
            <select
              id="learning-proofs-scope"
              className="min-h-[44px] rounded-md border border-border bg-elevated px-3 text-sm text-foreground"
              value={data.scopeKey}
              onChange={(e) => selectScope(e.target.value)}
            >
              {scopeOptions.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
            <span className="text-xs text-muted-foreground">
              {activeCount} active proof{activeCount === 1 ? '' : 's'} in this scope
            </span>
          </div>

          {/* one-time verification link disclosure */}
          {sharedLink && (
            <div className="mt-4 rounded-lg border border-success/40 bg-success/10 px-3 py-3" aria-label="Verification link">
              <p className="text-xs font-medium text-success">Verification link (shown once — store it now)</p>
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
            <p className="mt-4 rounded-lg border border-border bg-muted px-3 py-2 text-xs text-muted-foreground" aria-label="Proof update">
              {notice}
            </p>
          )}

          {/* what you can prove now */}
          <div className="mt-5">
            <h3 className="text-sm font-semibold text-foreground">Can be proven now</h3>
            {eligible.length === 0 ? (
              <p className="mt-2 rounded-lg border border-border bg-elevated px-3 py-3 text-sm text-muted-foreground">
                Nothing meets the documented rule in this scope yet. A proof becomes possible when the existing mastery
                engine holds the strong band for a topic — at least 5 distinct answered questions at 80% accuracy over
                distinct questions, on a topic with verified questions.
              </p>
            ) : (
              <ul className="mt-2 space-y-2">
                {eligible.map((el) => (
                  <li key={el.nodeId} className="rounded-lg border border-border bg-elevated px-3 py-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="min-w-0 truncate text-sm font-medium text-foreground">{el.nodeLabel}</span>
                      {el.activeProof ? (
                        <Badge variant="outline" className={STATUS_META.ACTIVE.className}>
                          Active proof recorded
                        </Badge>
                      ) : (
                        <Button
                          variant="outline"
                          size="sm"
                          className="min-h-[44px]"
                          disabled={busy !== null}
                          onClick={() => void issue(el)}
                        >
                          {busy === `issue:${el.nodeId}` ? (
                            <RotateCcw className="mr-1 h-3.5 w-3.5 animate-spin" aria-hidden />
                          ) : (
                            <ShieldCheck className="mr-1 h-3.5 w-3.5" aria-hidden />
                          )}
                          Record proof
                        </Button>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {el.provenance
                        ? `${el.provenance.distinctEvidence} distinct questions answered · ${el.provenance.accuracyPct ?? 0}% accuracy · ${el.provenance.attemptCount} attempt${el.provenance.attemptCount === 1 ? '' : 's'}`
                        : ''}
                      {el.activeProof ? ' — issuing again is possible only after the evidence genuinely changes.' : ''}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* working toward it — honest missing requirements */}
          {working.length > 0 && (
            <div className="mt-5">
              <h3 className="text-sm font-semibold text-foreground">Working toward it</h3>
              <ul className="mt-2 space-y-2">
                {working.map((el) => (
                  <li key={el.nodeId} className="rounded-lg border border-border bg-elevated px-3 py-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="min-w-0 truncate text-sm font-medium text-foreground">{el.nodeLabel}</span>
                      <Badge variant="outline" className="border-border text-muted-foreground bg-muted">
                        {el.category === 'REGRESSED'
                          ? 'Regressed'
                          : el.category === 'INSUFFICIENT_EVIDENCE'
                            ? 'Thin evidence'
                            : 'Not assessed'}
                      </Badge>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">{missingLine(el)}</p>
                  </li>
                ))}
              </ul>
              {workingTotal > working.length && (
                <p className="mt-1 text-xs text-muted-foreground">
                  Showing the first {working.length} of {workingTotal} topics still working toward the rule.
                </p>
              )}
            </div>
          )}

          {/* issued proofs */}
          <div className="mt-5">
            <h3 className="text-sm font-semibold text-foreground">Issued proofs</h3>
            {proofs.length === 0 ? (
              <p className="mt-2 rounded-lg border border-border bg-elevated px-3 py-3 text-sm text-muted-foreground">
                No proofs recorded in this scope yet. When a topic meets the documented rule, you can record a proof here —
                it stays private until you explicitly enable a verification link.
              </p>
            ) : (
              <ul className="mt-2 max-h-96 space-y-2 overflow-y-auto [scrollbar-width:thin]">
                {proofs.map((p) => (
                  <ProofRow
                    key={p.proofId}
                    proof={p}
                    busy={busy}
                    confirmingRevoke={confirmingRevokeId === p.proofId}
                    onIssueNotice={setNotice}
                    onShare={(proof, enable) => void share(proof, enable)}
                    onRevoke={(proof) => void revoke(proof)}
                    onRequestRevoke={(proofId) => setConfirmingRevokeId(proofId)}
                    onDownload={(proof) => void download(proof)}
                  />
                ))}
              </ul>
            )}
            {data.proofsTruncated && (
              <p className="mt-1 text-xs text-muted-foreground">
                The record list is bounded — older history beyond the first 500 records is not shown here.
              </p>
            )}
          </div>

          {/* honest computation disclosure */}
          <details className="mt-5 rounded-lg border border-border bg-elevated px-3 py-2.5">
            <summary className="cursor-pointer text-sm font-medium text-foreground">How proofs work</summary>
            <div className="mt-2 space-y-2 text-xs text-muted-foreground">
              <p>{PROOF_SEMANTICS.eligibility}</p>
              <p>{PROOF_SEMANTICS.verification}</p>
              <p>{PROOF_SEMANTICS.privacy}</p>
              <p>{PROOF_SEMANTICS.honesty}</p>
            </div>
          </details>
        </>
      )}
    </section>
  )
}
