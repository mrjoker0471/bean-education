'use client'

// ─── II-1 — learner-side consent card for institution evidence contribution ──
// Shown to a signed-in member inside their institution workspace. The member
// alone decides whether their learning evidence contributes to the
// institution's AGGREGATE intelligence views. No consent ⇒ zero contribution
// (honest absence — nothing is inferred about them). Withdrawal stops future
// aggregation immediately. The card is a personal consent control with the
// plain-language disclosure; it never shows any other member's data.

import { useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Loader2, ShieldCheck, ShieldOff } from 'lucide-react'

const DISCLOSURE =
  'If you enable this, your learning evidence on BEAN (per-topic practice bands and evidence counts) contributes to AGGREGATE institution intelligence for institutions you belong to. Institution staff see counts, distributions and topic-level summaries across cohorts — never your individual record, your identity, your goals or your notes. Small cohorts are hidden from detail until they include at least 3 contributing members with evidence. You can turn this off at any time; turning it off stops future aggregation immediately.'

export function InstitutionEvidenceConsentCard() {
  const [state, setState] = useState<{ granted: boolean; requiresSignIn: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    api
      .iiConsentState()
      .then(s => {
        if (alive) setState({ granted: s.granted, requiresSignIn: Boolean(s.requiresSignIn) })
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
      const next = await api.iiSetConsent(!state.granted)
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
      data-testid="ii-consent-card"
      aria-label="Institution evidence contribution consent"
    >
      <p className="flex items-center gap-1.5 text-xs font-medium text-foreground">
        {state.granted ? (
          <>
            <ShieldCheck className="h-3.5 w-3.5 text-success" aria-hidden /> Institution evidence contribution is ON
          </>
        ) : (
          <>
            <ShieldOff className="h-3.5 w-3.5 text-muted-foreground" aria-hidden /> Institution evidence contribution is OFF
          </>
        )}
      </p>
      <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">{DISCLOSURE}</p>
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
        data-testid="ii-consent-toggle"
        aria-pressed={state.granted}
        onClick={() => void toggle()}
      >
        {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : null}
        {state.granted ? 'Stop contributing my evidence' : 'Contribute my evidence to institution insights'}
      </Button>
    </div>
  )
}
