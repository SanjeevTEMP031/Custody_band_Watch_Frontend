/** Shared presentation helpers for alert-style tables (alerts, notifications, statistics). */

export type StatusTone = 'danger' | 'warning' | 'info' | 'success' | 'neutral'

/** critical/high -> danger, medium -> warning, low/info/other -> info. */
export function severityTone(severity?: string | null): StatusTone {
  const sev = (severity || '').toLowerCase()
  if (sev === 'critical' || sev === 'high') return 'danger'
  if (sev === 'medium' || sev === 'warning') return 'warning'
  return 'info'
}

/** new/open/active -> danger, acknowledged -> warning, resolved/closed -> success. */
export function alertStatusTone(status?: string | null): StatusTone {
  const value = (status || '').toLowerCase()
  if (value === 'resolved' || value === 'closed') return 'success'
  if (value === 'acknowledged' || value === 'in_progress' || value === 'in progress') return 'warning'
  if (value === 'new' || value === 'open' || value === 'active' || value === 'triggered') return 'danger'
  return 'neutral'
}

/** Turns API casing such as "LOW_BATTERY" or "acknowledged" into "Low battery" / "Acknowledged". */
export function humanize(value?: string | null): string {
  if (!value) return ''
  const text = value.replace(/[_-]+/g, ' ').trim().toLowerCase()
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** Monospace styling for IMEIs, coordinates and other identifiers. */
export const monoSx = {
  fontFamily: 'var(--tg-font-mono)',
  fontSize: 12.5,
  letterSpacing: '-0.01em',
} as const

/** Segmented control look for MUI ToggleButtonGroup (status filters, view switches). */
export const segmentedSx = {
  flexWrap: 'wrap',
  bgcolor: 'var(--tg-surface-sunken)',
  p: 0.375,
  borderRadius: '9px',
  border: '1px solid var(--tg-border)',
  '& .MuiToggleButton-root': {
    border: 0,
    borderRadius: '6px !important',
    px: 1.5,
    py: 0.5,
    textTransform: 'none',
    fontSize: 13,
    fontWeight: 500,
    color: 'var(--tg-text-muted)',
  },
  '& .MuiToggleButton-root.Mui-selected, & .MuiToggleButton-root.Mui-selected:hover': {
    bgcolor: 'var(--tg-surface)',
    color: 'var(--tg-text)',
    fontWeight: 600,
    boxShadow: 'var(--tg-shadow-sm)',
  },
} as const

/** Filter toolbar grid: fields flow into evenly sized columns and wrap on small screens. */
export const filterGridSx = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 180px), 1fr))',
  gap: 1.5,
  alignItems: 'end',
} as const

/** Small uppercase-free field label used above filter inputs. */
export const fieldLabelSx = {
  display: 'block',
  mb: 0.75,
  fontSize: 12,
  fontWeight: 600,
  color: 'var(--tg-text-secondary)',
} as const
