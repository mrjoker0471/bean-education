// ─── Coordinated AI Education Workforce (CAEW-1) — digest helpers ─────────────
// Server-side hashing helpers. Same sha256-over-canonical-JSON recipe as the
// twin and proof layers, so digests are comparable across the platform's
// deterministic artifacts. This module is server-only (node:crypto).

import { createHash } from 'node:crypto'
import { canonicalWorkforceJson } from './contracts'
import { WORKFORCE_REPLAY_WINDOW_MINUTES } from './constants'

/** sha256 over the canonical form — the evidence-digest recipe. */
export function digestOf(value: unknown): string {
  return createHash('sha256').update(canonicalWorkforceJson(value)).digest('hex')
}

/**
 * Build the replay key: owner + scope + params + WINDOW SLOT.
 *
 * The slot is `floor(instant / windowMs)` — so the replay window is
 * SLOT-ALIGNED: every run inside the same 30-minute slot shares one key
 * (replayed verbatim, zero model calls); a run in a later slot gets a fresh
 * key and is a GENUINE re-run. This keeps the @@unique(replayKey) constraint
 * meaningful (at most one deduped row per slot per scope — the P2002
 * convergence contract) WITHOUT ever blocking a legitimate later re-run the
 * way a day-granularity key would.
 */
export function buildReplayKey(
  ownerKey: string,
  domain: string,
  scopeKey: string,
  paramsCanonical: string,
  slotKey: string,
): string {
  return createHash('sha256')
    .update(canonicalWorkforceJson({ ownerKey, domain, scopeKey, params: paramsCanonical, slotKey }))
    .digest('hex')
}

/** The window length in ms (one slot per window). */
export function replayWindowMs(): number {
  return WORKFORCE_REPLAY_WINDOW_MINUTES * 60_000
}

/** The slot key for an instant: `slot-<floor(ms / windowMs)>` — deterministic from `now`. */
export function slotKeyFor(now: Date): string {
  return `slot-${Math.floor(now.getTime() / replayWindowMs())}`
}
