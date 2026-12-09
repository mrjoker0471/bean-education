'use client'

// ─── ERI-1 — learner-side consent card for governed research contribution ─────
// A personal consent control in Settings → Privacy. Education Research
// Intelligence is AGGREGATE-ONLY research over learners who separately granted
// the RESEARCH_LEARNING_EVIDENCE_SHARE purpose — this consent is never derived
// from the classroom, institution, teacher-evaluation or passport purposes.
// No consent ⇒ zero contribution (honest absence — nothing is inferred).
// Withdrawal excludes the learner from the next eligible computation. The card
// never shows any research data — it is a disclosure and a switch.

import { useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Loader2, ShieldCheck, ShieldOff } from 'lucide-react'

const CONSENT_DISCLOSURE = `If you enable this, your learning evidence on BEAN (topic mastery states and evidence-sufficiency facts from your learning graph) contributes to AGGREGATE research patterns across all learners who separately enabled the same setting. Research outputs are aggregate counts and distributions over curriculum areas — never your individual record, identity, pseudonymous identifier or per-topic state. Conversations, documents, uploads, notes, goals and answers are never part of research. Only BEAN platform administrators can view research outputs in this release, and every view is audited. Contributing is entirely optional and has no effect on any product feature.`

const WITHDRAWAL_DISCLOSURE = `You can turn this off at any time. Turning it off stops your evidence from contributing at the next research computation. Research outputs an administrator has already viewed cannot be unviewed — BEAN does not promise that already-disclosed aggregates can be recalled.`

export function ResearchConsentCard() {
  const [state, setState] = useState<{ granted: boolean; requiresSignIn: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    api
      .researchConsentState()
      .then(s => {
        if (alive) setState(s)
      })
      .catch(() => {
        if (alive) setState({ granted: false, requiresSignIn: true })
      })
    return () => {
      alive = false
    }
  }, [])

  if (!state || state.requiresSignIn) return null

  const toggle = async () => {
    setBusy(true)
    setError(null)
    try {
      const next = await api.researchSetConsent(!state.granted)
      setState({ granted: next.granted, requiresSignIn: false })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Your consent could not be saved.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className="mt-4 rounded-lg border border-border bg-elevated p-3"
      data-testid="research-consent-card"
      aria-label="Research contribution consent"
    >
      <p className="flex items-center gap-1.5 text-xs font-medium text-foreground">
        {state.granted ? (
          <>
            <ShieldCheck className="h-3.5 w-3.5 text-success" aria-hidden /> Research contribution is ON
          </>
        ) : (
          <>
            <ShieldOff className="h-3.5 w-3.5 text-muted-foreground" aria-hidden /> Research contribution is OFF
          </>
        )}
      </p>
      <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">{CONSENT_DISCLOSURE}</p>
      <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">{WITHDRAWAL_DISCLOSURE}</p>
      {error ? (
        <p className="mt-2 text-xs text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      <Button
        variant="outline"
        size="sm"
        className="mt-2 min-h-[44px] w-full"
        disabled={busy}
        data-testid="research-consent-toggle"
        aria-pressed={state.granted}
        onClick={() => void toggle()}
      >
        {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : null}
        {state.granted ? 'Stop contributing my evidence to research' : 'Contribute my evidence to education research'}
      </Button>
    </div>
  )
}
