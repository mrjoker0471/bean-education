'use client'

// ─── TIS-1 — learner-side consent card for class evidence contribution ───────
// Shown to a signed-in student who holds a seat in a class. The learner alone
// decides whether their learning evidence contributes to the class's aggregate
// insights. No consent ⇒ zero contribution (honest absence — nothing is
// inferred about them). Withdrawal stops future aggregation immediately.
// The card never shows any other learner's data — it is a personal consent
// control with the plain-language disclosure.

import { useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Loader2, ShieldCheck, ShieldOff } from 'lucide-react'

const DISCLOSURE =
  'If you enable this, your learning evidence on BEAN (practice bands, evidence counts and scenario outcomes) contributes to AGGREGATE class insights for classes you attend. Your teacher sees counts and distributions for the whole class — never your individual record, identity or per-topic state. You can turn this off at any time; turning it off stops future aggregation immediately.'

export function ClassEvidenceConsentCard() {
  const [state, setState] = useState<{ granted: boolean; requiresSignIn: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    api
      .tisConsentState()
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
      const next = await api.tisSetConsent(!state.granted)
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
      data-testid="tis-consent-card"
      aria-label="Class evidence contribution consent"
    >
      <p className="flex items-center gap-1.5 text-xs font-medium text-foreground">
        {state.granted ? (
          <>
            <ShieldCheck className="h-3.5 w-3.5 text-success" aria-hidden /> Evidence contribution is ON
          </>
        ) : (
          <>
            <ShieldOff className="h-3.5 w-3.5 text-muted-foreground" aria-hidden /> Evidence contribution is OFF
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
        data-testid="tis-consent-toggle"
        aria-pressed={state.granted}
        onClick={() => void toggle()}
      >
        {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : null}
        {state.granted ? 'Stop contributing my evidence' : 'Contribute my evidence to class insights'}
      </Button>
    </div>
  )
}
