/**
 * Single source of truth for "is this device online right now?".
 *
 * The backend reports connectivity through `status` / `connection_status` /
 * `connectivity_status` (e.g. "ONLINE" / "OFFLINE") and the `online` / `is_online`
 * booleans. `is_active` is NOT a connectivity signal (it means the device record is
 * enabled), so it is never used to mark a device online — that previously made
 * offline devices show as "Online" on the dashboard.
 *
 * Precedence: explicit status strings first, then the online booleans. Unknown → offline.
 */
const OFFLINE_STATES = new Set([
  'offline', 'disconnected', 'inactive', 'not_active', 'not active', 'lost', 'unreachable', 'down',
])
const ONLINE_STATES = new Set(['online', 'connected', 'active', 'up'])

export function isDeviceOnline(device: unknown): boolean {
  if (typeof device !== 'object' || device === null) return false
  const record = device as Record<string, unknown>

  for (const key of ['status', 'connection_status', 'connectivity_status']) {
    const value = String(record[key] ?? '').trim().toLowerCase()
    if (!value) continue
    if (OFFLINE_STATES.has(value)) return false
    if (ONLINE_STATES.has(value)) return true
  }

  for (const key of ['online', 'is_online']) {
    if (typeof record[key] === 'boolean') return record[key] as boolean
  }

  return false
}
