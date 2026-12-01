/**
 * Presentation helpers shared by the device, monitoring and people pages.
 * Maps free-form status strings from the API / Firestore to the `.tg-status`
 * badge modifiers defined in src/styles/ui.css. Display only — no business rules.
 */
export type StatusTone = 'online' | 'offline' | 'success' | 'warning' | 'danger' | 'info' | 'neutral'

export function deviceStatusTone(status: string | null | undefined): StatusTone {
  const value = (status || 'offline').toLowerCase().replace(/[_-]/g, ' ').trim()
  if (value === 'online' || value === 'active' || value === 'normal') return 'online'
  if (value === 'offline') return 'offline'
  if (['inactive', 'not active', 'not activated', 'suspended'].includes(value)) return 'warning'
  if (['expired', 'alarm', 'alert', 'sos', 'error', 'blocked'].includes(value)) return 'danger'
  return 'neutral'
}

export function statusLabel(status: string | null | undefined, fallback = 'Offline'): string {
  const value = (status || fallback).replace(/[_-]/g, ' ').trim()
  if (!value) return fallback
  return value.charAt(0).toUpperCase() + value.slice(1).toLowerCase()
}

export function statusClassName(status: string | null | undefined): string {
  return `tg-status tg-status--${deviceStatusTone(status)}`
}

export const monoFont = 'var(--tg-font-mono)'
