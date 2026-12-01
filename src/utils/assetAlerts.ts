/**
 * Journey asset status alerts raised by the backend route monitor.
 * Display names are the operator-facing alert messages.
 */
export const ASSET_ALERT_TITLES: Record<string, string> = {
  ASSET_AT_ORIGIN: 'Asset at Origin',
  ASSET_LEFT_ORIGIN: 'Asset Left Origin',
  ASSET_IN_TRANSIT: 'Asset in Transit',
  ASSET_REACHED_DESTINATION: 'Asset Reached Destination',
  ASSET_AT_DESTINATION: 'Asset at Destination',
  ASSET_LEFT_DESTINATION: 'Asset Left Destination',
  ROUTE_DEVIATION_ALERT: 'Asset Deviated from Assigned Path',
  ROUTE_DEVIATION: 'Asset Deviated from Assigned Path',
  ASSET_STOPPED: 'Asset Stopped for 120 Seconds',
}

/** Informational asset events: logged and notified, never left open as alarms. */
const ASSET_INFO_TYPES = new Set([
  'ASSET_AT_ORIGIN',
  'ASSET_LEFT_ORIGIN',
  'ASSET_IN_TRANSIT',
  'ASSET_REACHED_DESTINATION',
  'ASSET_AT_DESTINATION',
  'ASSET_LEFT_DESTINATION',
])

type AlertLike = Record<string, unknown> | { [key: string]: unknown }

function field(record: AlertLike, key: string): string {
  const value = (record as Record<string, unknown>)[key]
  return typeof value === 'string' ? value.trim().toUpperCase() : ''
}

/** The asset alert type of a record (alert_type / type / event_type / raw_event_code), or ''. */
export function assetAlertType(record: AlertLike): string {
  for (const key of ['alert_type', 'event_type', 'type', 'raw_event_code']) {
    const value = field(record, key)
    if (value && ASSET_ALERT_TITLES[value]) return value
    if (value.startsWith('ROUTE_DEVIATION')) return 'ROUTE_DEVIATION_ALERT'
  }
  return ''
}

/** Operator-facing name for an asset alert type, or null when it is not one. */
export function assetAlertTitle(type: string | null | undefined): string | null {
  const key = String(type ?? '').trim().toUpperCase()
  if (ASSET_ALERT_TITLES[key]) return ASSET_ALERT_TITLES[key]
  return key.startsWith('ROUTE_DEVIATION') ? ASSET_ALERT_TITLES.ROUTE_DEVIATION_ALERT : null
}

export function isAssetInfoType(type: string | null | undefined): boolean {
  return ASSET_INFO_TYPES.has(String(type ?? '').trim().toUpperCase())
}

/** An informational event the backend stored pre-resolved (shown as "Logged", not "Resolved"). */
export function isLoggedAssetEvent(record: AlertLike): boolean {
  return isAssetInfoType(assetAlertType(record)) &&
    (field(record, 'resolved_by') === 'SYSTEM_EVENT_LOG' || field(record, 'status') === 'RESOLVED')
}
