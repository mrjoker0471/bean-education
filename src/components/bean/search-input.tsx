'use client'

import * as React from 'react'
import { Search, X } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

/**
 * Shared accessible search-input shell (LIST-FILTER-EXPERIENCE-1, audit §4).
 *
 * Presentation-level ONLY. This component owns no state, no debounce, no
 * matching predicate, no persistence and no domain semantics — the caller
 * keeps 100% ownership of value/onChange wiring, when searches apply
 * (per-keystroke / debounced / submit-only), what fields are matched, and
 * every domain-specific input class. Per docs/LIST-FILTER-EXPERIENCE-1-AUDIT.md
 * the per-domain mechanics deliberately stay per-domain; this extracts only the
 * wrapper + icon + padded-input shell that is byte-identical across the audited
 * surfaces.
 *
 * Class props use REPLACEMENT semantics (not merging): the value passed is the
 * exact class string rendered, so each surface can reproduce its current
 * markup byte-for-byte (verified by tests/unit/list-filter-search-input.test.tsx).
 * The defaults reproduce the dominant "standard" variant measured in the audit
 * (career/classes/teacher-review/trust): wrapper `relative`, icon
 * `absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground`,
 * input padding `pl-9`.
 *
 * `className` is the INPUT's class (React-idiomatic); the wrapper and icon use
 * their own explicit props.
 * When `onClear` is provided, the clear button renders the byte-identical
 * in-input ghost-X pattern measured on the catalogue and topics surfaces
 * (variant="ghost", size="icon", absolute right-2, aria-label — default
 * "Clear search", overridable via `clearLabel`). Callers whose clear
 * semantics differ (e.g. a combined "search & filters" reset) keep their
 * own control and simply do not pass `onClear`.
 */

const DEFAULT_WRAPPER_CLASS = 'relative'
const DEFAULT_ICON_CLASS = 'absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground'
const DEFAULT_INPUT_CLASS = 'pl-9'
const DEFAULT_CLEAR_CLASS = 'absolute right-2 top-1/2 h-8 w-8 -translate-y-1/2 text-muted-foreground'
const DEFAULT_CLEAR_LABEL = 'Clear search'

export interface SearchInputProps extends Omit<React.ComponentProps<'input'>, 'className'> {
  /** Replaces the wrapper class entirely (default 'relative'). */
  wrapperClassName?: string
  /** Replaces the icon class entirely (default: standard left-3 muted Search icon). */
  iconClassName?: string
  /** The input's class — replaces the default 'pl-9' (React-idiomatic `className`). */
  className?: string
  /** When provided, renders the shared in-input clear button (ghost X, right-2). */
  onClear?: () => void
  /** Accessible name for the clear button (default 'Clear search'). */
  clearLabel?: string
  /** Replaces the clear-button class entirely (default: absolute right-2 ghost pattern). */
  clearClassName?: string
}

export function SearchInput({
  wrapperClassName,
  iconClassName,
  className,
  onClear,
  clearLabel,
  clearClassName,
  ...inputProps
}: SearchInputProps) {
  return (
    <div className={wrapperClassName ?? DEFAULT_WRAPPER_CLASS}>
      <Search className={iconClassName ?? DEFAULT_ICON_CLASS} aria-hidden />
      <Input className={className ?? DEFAULT_INPUT_CLASS} {...inputProps} />
      {onClear ? (
        <Button
          variant="ghost"
          size="icon"
          className={clearClassName ?? DEFAULT_CLEAR_CLASS}
          onClick={onClear}
          aria-label={clearLabel ?? DEFAULT_CLEAR_LABEL}
        >
          <X className="h-4 w-4" />
        </Button>
      ) : null}
    </div>
  )
}
