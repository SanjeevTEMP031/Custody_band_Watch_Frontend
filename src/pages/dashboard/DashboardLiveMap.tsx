/**
 * DashboardLiveMap.tsx
 * ─────────────────────────────────────────────────────────────────────────────
 * Live GPS tracking map for the TrackGuard 360 / Custody Watch platform.
 *
 * Features:
 *  • Blue circular marker at current device position (with pulse ring)
 *  • Current verified positions and clearly labeled last-reported positions
 *  • Current GPS is polled every five seconds without overlapping requests
 *  • Stale GPS shown with grey marker + yellow warning badge — never hidden
 *  • Marker updates only to actual reported coordinates
 *  • No hardcoded coordinates or auto-pan after first fit
 *
 * C05 GPS fix validity rules (MNYD protocol):
 * Accept: status is not 'V', valid coordinates, gps_fix = true
 *  Reject : status = 'V', lat = 0 / lon = 0, gps_fix = false
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { Maximize2, Minimize2, Compass, LocateFixed, Route, Smartphone, ChevronDown } from 'lucide-react'
import {
  getGpsHistory,
  getLatestGpsSnapshot,
  type Device,
  type GpsLocation,
} from '../../services/api'
import {
  GPS_FRESHNESS_MS,
  isNewerGpsTimestamp,
  isFreshGpsTimestamp,
  normalizeVerifiedHistoryGpsLocation,
  normalizeVerifiedGpsFix,
  selectPreferredLastReportedGpsLocation,
  type LastReportedGpsLocation,
  type VerifiedGpsFix,
  type VerifiedHistoryGpsLocation,
} from '../../services/gpsNormalization'
import {
  isValidGpsCoord,
  subscribeToFirestoreLocationHistory,
  type TripPoint,
} from '../../lib/firebase'
import {
  DEFAULT_GPS_JOURNEY_INACTIVITY_MS,
  appendGpsTrailPoint,
  DEFAULT_GPS_TRAIL_FILTERS,
  groupGpsPointsByInactivity,
  type GpsTrailPoint,
  type GpsTrailState,
} from '../../services/gpsTrail'
import { Link } from 'react-router-dom'
import { isDeviceOnline } from '../../utils/deviceOnline'
// Close, street-level view used when the dashboard opens on a device and its trail.
const DEVICE_FOCUS_ZOOM = 18
const TRAIL_FIT_MAX_ZOOM = 19

/**
 * Centre the map on a trail at a close street-level zoom. A short trail is framed fully
 * (up to TRAIL_FIT_MAX_ZOOM); a longer one stays at DEVICE_FOCUS_ZOOM and may run past the edges.
 */
function focusTrail(map: L.Map | null, points: [number, number][]) {
  if (!map || points.length === 0) return
  if (points.length === 1) {
    map.setView(points[0], DEVICE_FOCUS_ZOOM)
    return
  }
  const bounds = L.latLngBounds(points)
  const fitZoom = map.getBoundsZoom(bounds, false, L.point(60, 60))
  map.setView(bounds.getCenter(), Math.min(TRAIL_FIT_MAX_ZOOM, Math.max(DEVICE_FOCUS_ZOOM, fitZoom)))
}

// ─── Types ───────────────────────────────────────────────────────────────────

interface DashboardLiveMapProps {
  devices: Device[]
  onSelectDevice?: (device: Device) => void
  selectedDeviceId?: number | string | null
  /** Floating content in the map's top-left corner (e.g. fleet KPI tiles). */
  overlayTopLeft?: ReactNode
  /** Floating panel docked to the map's right edge (e.g. recent alerts). */
  sidePanel?: ReactNode
  /** When true the side panel is shown as a small tab and the map uses the freed width. */
  sidePanelCollapsed?: boolean
  /** Extra toolbar items (search, page links) shown between the wearer picker and the map buttons. */
  toolbarExtra?: ReactNode
}

/**
 * Per-device state kept in a ref (not React state) to avoid re-renders
 * on every GPS poll while still mutating Leaflet objects in-place.
 */
interface MarkerEntry {
  device: Device
  /** The blue location marker */
  marker: L.Marker
  /** Current confirmed position */
  currentLat: number
  currentLng: number
  latestFixAt: number | null
}

interface LastReportedMarkerEntry {
  device: Device
  marker: L.CircleMarker
  location: DashboardKnownLocation
}

type DashboardKnownLocation = LastReportedGpsLocation | VerifiedHistoryGpsLocation

type DashboardTrailPoint = GpsTrailPoint

interface DashboardTrailState {
  deviceKey: string | null
  lastObservedAt: number | null
  route: GpsTrailState<DashboardTrailPoint>
}

const markerAnimationFrames = new WeakMap<L.Marker | L.CircleMarker, number>()

// ─── Constants ────────────────────────────────────────────────────────────────

/** Poll the backend for the latest GPS fix every five seconds. */
const POLL_INTERVAL_MS = 5_000
const MAX_LIVE_TRAIL_POINTS = 500
const LIVE_TRAIL_HISTORY_LIMIT = 500

// ─── Helpers ─────────────────────────────────────────────────────────────────

function createTrailState(): GpsTrailState<DashboardTrailPoint> {
  return {
    segments: [],
    keys: new Set(),
    latest: null,
    lastMovementPoint: null,
  }
}

function trimTrailState(route: GpsTrailState<DashboardTrailPoint>) {
  const recentPoints = route.segments.flat().slice(-MAX_LIVE_TRAIL_POINTS)
  const trimmed = createTrailState()
  recentPoints.forEach((point) => appendGpsTrailPoint(trimmed, point, DEFAULT_GPS_TRAIL_FILTERS))
  return trimmed
}

function toDashboardTrailPoint(location: GpsLocation | TripPoint): DashboardTrailPoint | null {
  const fix = normalizeVerifiedHistoryGpsLocation(location)
  if (!fix) return null
  const accuracy = Number(location.accuracy_m)
  return {
    latitude: fix.latitude,
    longitude: fix.longitude,
    timestamp: fix.timestamp,
    accuracy: Number.isFinite(accuracy) && accuracy > 0 ? accuracy : null,
    key: `${fix.timestamp}|${fix.latitude}|${fix.longitude}`,
    gps_fix: true,
    gps_valid: true,
  }
}

/**
 * Returns true when the GPS coordinates represent a real, valid fix.
 * Rejects: (0,0), NaN, Infinity, and coordinates identical to the
 * device-not-found sentinel (0.000000 N / 0.000000 E).
 */
function isAcceptableFix(lat: number, lng: number): boolean {
  return isValidGpsCoord(lat, lng) && !(lat === 0 && lng === 0)
}

function timestampMillis(timestamp: unknown): number | null {
  if (timestamp == null || timestamp === '') return null
  if (typeof timestamp === 'object') {
    const timestampValue = timestamp as { seconds?: unknown; toDate?: () => Date }
    if (typeof timestampValue.toDate === 'function') {
      const value = timestampValue.toDate().getTime()
      return Number.isFinite(value) ? value : null
    }
    if (typeof timestampValue.seconds === 'number') return timestampValue.seconds * 1000
  }
  const numericTimestamp = Number(timestamp)
  if (Number.isFinite(numericTimestamp) && numericTimestamp > 0) {
    return numericTimestamp < 1_000_000_000_000 ? numericTimestamp * 1000 : numericTimestamp
  }
  const text = String(timestamp).trim()
  const withTimezone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(text) ? text : `${text}Z`
  const parsed = Date.parse(withTimezone)
  return Number.isFinite(parsed) ? parsed : null
}

function isStaleGps(timestamp: number | null, now = Date.now()): boolean {
  return timestamp !== null && now - timestamp > GPS_FRESHNESS_MS
}

function toVerifiedHistoryLocation(fix: VerifiedGpsFix): VerifiedHistoryGpsLocation {
  return {
    latitude: fix.latitude,
    longitude: fix.longitude,
    timestamp: fix.timestamp,
    recordedAt: fix.recordedAt,
    source: fix.source,
    gpsStatus: fix.status,
    isStale: !isFreshGpsTimestamp(fix.timestamp),
    verified: true,
    locationType: 'last_verified_history',
  }
}

function stopMarkerAnimation(marker: L.Marker | L.CircleMarker): void {
  const frame = markerAnimationFrames.get(marker)
  if (frame !== undefined) window.cancelAnimationFrame(frame)
  markerAnimationFrames.delete(marker)
}

function animateMarkerTo(
  marker: L.Marker | L.CircleMarker,
  target: L.LatLngExpression
): void {
  stopMarkerAnimation(marker)
  const start = marker.getLatLng()
  const end = L.latLng(target)
  if (start.distanceTo(end) < 0.5) {
    marker.setLatLng(end)
    return
  }

  const startedAt = performance.now()
  const durationMs = 600
  const animate = (now: number) => {
    const progress = Math.min(1, (now - startedAt) / durationMs)
    const eased = 1 - Math.pow(1 - progress, 3)
    marker.setLatLng([
      start.lat + (end.lat - start.lat) * eased,
      start.lng + (end.lng - start.lng) * eased,
    ])
    if (progress < 1) {
      markerAnimationFrames.set(marker, window.requestAnimationFrame(animate))
    } else {
      markerAnimationFrames.delete(marker)
    }
  }
  markerAnimationFrames.set(marker, window.requestAnimationFrame(animate))
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]!)
}

function popupValue(value: unknown): string | null {
  if (value == null || value === '') return null
  const text = typeof value === 'object' ? JSON.stringify(value) : String(value)
  return text ? escapeHtml(text) : null
}

// ─── Icon factory ─────────────────────────────────────────────────────────────

/**
 * Creates a custom GPS marker icon.
 *
 * Live / selected  → blue circle with pulse ring
 * Online (not sel) → green circle
 * Stale GPS        → grey circle + ⚠ badge in name pill
 */
function createDeviceIcon(options: {
  isOnline: boolean
  isSelected: boolean
  isStale: boolean
  heading?: number | null
  deviceName?: string | null
}): L.DivIcon {
  const { isOnline, isSelected, isStale, heading, deviceName } = options

  const coreColor = isStale
    ? '#94a3b8'
    : isSelected
      ? '#2563eb'
      : isOnline
        ? '#10b981'
        : '#64748b'
  const ringColor = isStale
    ? '#64748b'
    : isSelected
      ? '#1d4ed8'
      : isOnline
        ? '#059669'
        : '#475569'
  const scale = isSelected ? 'scale(1.18)' : 'scale(1)'

  const hasHeading = heading != null && Number.isFinite(heading) && heading >= 0
  const rotation = hasHeading ? heading : 0

  const innerGraphic = hasHeading
    ? `<div style="transform:rotate(${rotation}deg);font-size:11px;line-height:1;font-weight:900;color:#ffffff;">▲</div>`
    : `<div style="width:8px;height:8px;border-radius:50%;background:#ffffff;box-shadow:0 0 3px rgba(0,0,0,0.4);"></div>`

  const staleBadge = isStale
    ? ` <span style="color:#fbbf24;">⚠ Last Known</span>`
    : ''

  const namePill = deviceName
    ? `<div class="marker-name-pill" style="
        position:absolute;top:-24px;left:50%;transform:translateX(-50%);
        background:rgba(15,23,42,0.90);color:#ffffff;
        font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;
        font-size:10px;font-weight:700;padding:2px 7px;border-radius:10px;
        white-space:nowrap;pointer-events:none;
        box-shadow:0 2px 6px rgba(0,0,0,0.3);border:1px solid rgba(255,255,255,0.22);
      ">${deviceName}${staleBadge}</div>`
    : ''

  // Pulse ring — only shown for live, selected device
  const pulseRing =
    isSelected && !isStale
      ? `<div style="
          position:absolute;inset:-8px;border-radius:50%;
          border:2px solid ${ringColor};opacity:0.4;
          animation:gpsPulse 2s ease-out infinite;
        "></div>`
      : ''

  return L.divIcon({
    className: 'custom-gps-pin',
    iconSize: [36, 36],
    iconAnchor: [18, 18],
    popupAnchor: [0, -22],
    html: `
      <div class="pin-wrapper" style="
        position:relative;width:36px;height:36px;
        display:flex;align-items:center;justify-content:center;
        transform:${scale};
      ">
        ${namePill}
        ${pulseRing}
        <div style="
          width:24px;height:24px;border-radius:50%;
          background:${coreColor};border:2.5px solid #ffffff;
          box-shadow:0 4px 14px rgba(0,0,0,0.35),0 0 0 2px ${ringColor};
          display:flex;align-items:center;justify-content:center;
          position:relative;z-index:2;
        ">${innerGraphic}</div>
      </div>
    `,
  })
}

function createTrailEndpointIcon(label: string, color: string): L.DivIcon {
  return L.divIcon({
    className: 'live-trail-endpoint',
    html: `<span style="
      display:inline-block;
      padding:3px 8px;
      border:2px solid #ffffff;
      border-radius:12px;
      background:${color};
      color:#ffffff;
      font:700 10px/1.2 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;
      white-space:nowrap;
      box-shadow:0 2px 6px rgba(0,0,0,.35);
    ">${label}</span>`,
    iconSize: [78, 24],
    iconAnchor: [39, 26],
  })
}

// ─── Popup factory ────────────────────────────────────────────────────────────

/**
 * Builds the HTML string for the Leaflet popup.
 * Accepts an optional override for speed/battery/heading from the latest GPS poll.
 */
function createPopupHtml(
  device: Device,
  lat: number,
  lng: number,
  overrides?: Partial<GpsLocation>
): string {
  const d = device as any
  const isOnline = isDeviceOnline(d)

  const recordedAt =
    overrides?.recorded_at ??
    device.gps_update_time ??
    null
  const fixTimestamp = timestampMillis(recordedAt)
  const isStale = isStaleGps(fixTimestamp)
  const lastCommunicationTimestamp = timestampMillis(device.last_seen)

  const speed = overrides?.speed_kmh ?? d.speed_kmh ?? d.speed ?? null
  const heading = overrides?.heading ?? d.heading ?? null
  const battery =
    overrides?.battery_pct ??
    device.battery_pct ??
    d.battery_percent ??
    d.battery ??
    null
  const gpsTimeStr = fixTimestamp !== null ? new Date(fixTimestamp).toLocaleString() : '—'
  const lastCommunicationStr = lastCommunicationTimestamp !== null
    ? new Date(lastCommunicationTimestamp).toLocaleString()
    : '—'

  const rawName = device.device_name || d.wearer_name || device.serial_number || `Watch #${device.id}`
  const wearer = String(rawName).toLowerCase().includes('demo') ? `Watch #${device.id}` : rawName
  const bloodPressure = device.blood_pressure ??
    (device.systolic != null && device.diastolic != null
      ? `${device.systolic}/${device.diastolic}`
      : null)
  const telemetryRows: Array<[string, unknown]> = [
    ['Heart rate', device.heart_rate_bpm ?? device.heart_rate],
    ['Blood pressure', bloodPressure],
    ['Temperature', device.temperature],
    ['Blood oxygen', device.blood_oxygen],
    ['Blood glucose', device.blood_glucose],
    ['HRV', device.hrv],
    ['Steps', device.steps ?? device.step_counter],
    ['Sleep', device.sleep],
    ['Signal', device.signal_percent ?? device.gsm_signal],
    ['Satellites', device.satellites],
    ['Altitude', device.altitude_m],
    ['Charging', device.is_charging ?? device.charging],
    ['Alarms', device.alarms],
  ]
  const telemetryHtml = telemetryRows
    .map(([label, value]) => {
      const formatted = popupValue(value)
      return formatted
        ? `<div style="color:#475569;font-size:11px;margin-bottom:3px;"><strong>${label}:</strong> ${formatted}</div>`
        : ''
    })
    .join('')
  const safeWearer = escapeHtml(String(wearer))
  const safeImei = escapeHtml(String(device.imei || device.serial_number || 'N/A'))

  return `
    <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;font-size:13px;line-height:1.4;min-width:230px;padding:4px;">
      ${isStale ? `<div style="background:#fef9c3;border:1px solid #fbbf24;border-radius:6px;padding:5px 8px;margin-bottom:7px;font-size:10px;color:#92400e;font-weight:600;">
        ⚠ Stale GPS — the last valid fix is older than fifteen minutes.
      </div>` : ''}
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;border-bottom:1px solid #e2e8f0;padding-bottom:5px;">
        <strong style="color:#0f172a;font-size:14px;">${safeWearer}</strong>
        <span style="font-size:10px;font-weight:700;padding:2px 7px;border-radius:9999px;background:${isOnline ? '#dcfce7' : '#f1f5f9'};color:${isOnline ? '#15803d' : '#64748b'};">
          ${isOnline ? 'ONLINE' : 'OFFLINE'}
        </span>
      </div>
      <div style="color:#475569;font-size:11px;margin-bottom:3px;"><strong>IMEI:</strong> ${safeImei}</div>
      <div style="color:#475569;font-size:11px;margin-bottom:3px;"><strong>Battery:</strong> <span style="font-weight:600;color:${battery != null && battery <= 20 ? '#dc2626' : '#16a34a'};">${battery != null ? `${battery}%` : 'N/A'}</span></div>
      ${speed != null && speed > 0 ? `<div style="color:#475569;font-size:11px;margin-bottom:3px;"><strong>Speed:</strong> ${Number(speed).toFixed(1)} km/h</div>` : ''}
      ${heading != null && heading >= 0 ? `<div style="color:#475569;font-size:11px;margin-bottom:3px;"><strong>Heading:</strong> ${Math.round(Number(heading))}°</div>` : ''}
      ${telemetryHtml}
      <div style="color:#475569;font-size:11px;margin-bottom:3px;"><strong>GPS Status:</strong> <span style="font-weight:600;color:${isStale ? '#d97706' : '#16a34a'};">${isStale ? '🟡 Last Known Location' : fixTimestamp !== null ? '🟢 Live GPS Fix' : '⚪ No Verified GPS Location'}</span></div>
      <div style="color:#475569;font-size:11px;margin-bottom:3px;"><strong>Location:</strong> ${isStale ? 'Last Known Location' : 'Live GPS Fix'}</div>
      <div style="color:#64748b;font-size:10px;margin-bottom:3px;"><strong>Coordinates:</strong> ${lat.toFixed(5)}, ${lng.toFixed(5)}</div>
      <div style="color:#64748b;font-size:10px;margin-bottom:3px;"><strong>GPS fix time:</strong> ${gpsTimeStr}</div>
      <div style="color:#64748b;font-size:10px;margin-bottom:8px;"><strong>Last communication:</strong> ${lastCommunicationStr}</div>
      <a href="/admin/journeys?device=${device.id}" style="display:block;text-align:center;background:#2563eb;color:#ffffff;text-decoration:none;padding:6px 12px;border-radius:6px;font-size:11px;font-weight:700;margin-bottom:4px;">
        View Route History &amp; Playback →
      </a>
      <a href="/admin/monitoring-center?device=${device.id}" style="display:block;text-align:center;background:#f1f5f9;color:#334155;text-decoration:none;padding:4px 10px;border-radius:6px;font-size:10px;font-weight:600;">
        Open Monitoring Center →
      </a>
    </div>
  `
}

function createLastReportedPopup(device: Device, location: DashboardKnownLocation): HTMLElement {
  const popup = document.createElement('div')
  popup.style.cssText = 'font-family:Arial,sans-serif;font-size:12px;line-height:1.5;min-width:210px;'
  const title = document.createElement('strong')
  title.textContent = location.verified
    ? `Last Verified GPS Location${location.isStale ? ' (Stale)' : ''}`
    : `Last Reported Location — Unverified${location.isStale ? ' (Stale)' : ''}`
  title.style.color = location.verified ? '#334155' : '#92400e'
  popup.append(title)

  const rows: Array<[string, string]> = [
    ['Device ID', String(device.device_id || device.imei || device.serial_number || device.id)],
    ['Latitude', location.latitude.toFixed(6)],
    ['Longitude', location.longitude.toFixed(6)],
    ['Location timestamp', location.recordedAt
      ? new Date(location.recordedAt).toLocaleString()
      : 'Timestamp unavailable'],
    ['GPS status', String(location.gpsStatus || device.gps_status || 'No Fix')],
    ['Location type', location.verified ? 'Verified GPS history' : 'Historical / Unverified'],
  ]
  if (location.source) rows.push(['Reported source', location.source])

  rows.forEach(([label, value]) => {
    const row = document.createElement('div')
    const name = document.createElement('strong')
    name.textContent = `${label}: `
    const text = document.createElement('span')
    text.textContent = value
    row.append(name, text)
    popup.append(row)
  })
  return popup
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function DashboardLiveMap({
  devices,
  onSelectDevice,
  selectedDeviceId,
  overlayTopLeft,
  sidePanel,
  sidePanelCollapsed = false,
  toolbarExtra,
}: DashboardLiveMapProps) {
  const mapContainerRef = useRef<HTMLDivElement>(null)
  const mapInstanceRef = useRef<L.Map | null>(null)
  const markerGroupRef = useRef<L.LayerGroup | null>(null)
  const liveTrailDotsRef = useRef<L.LayerGroup | null>(null)
  const liveTrailEndpointsRef = useRef<L.LayerGroup | null>(null)
  const liveTrailLineRef = useRef<L.Polyline | null>(null)
  const tileLayerRef = useRef<L.TileLayer | null>(null)
  const markersMapRef = useRef<Map<string, MarkerEntry>>(new Map())
  const lastReportedMarkersRef = useRef<Map<string, LastReportedMarkerEntry>>(new Map())
  const lastCenteredSelectionRef = useRef<string | null>(null)
  const hasInitialFittedRef = useRef<boolean>(false)
  const liveTrailRef = useRef<DashboardTrailState>({
    deviceKey: null,
    lastObservedAt: null,
    route: createTrailState(),
  })
  const wrapperRef = useRef<HTMLDivElement>(null)
  const devicesRef = useRef(devices)
  const onSelectDeviceRef = useRef(onSelectDevice)

  // The dashboard always uses the standard OpenStreetMap street tiles.
  const mapStyle = 'standard' as const
  const [isFullscreen, setIsFullscreen] = useState(false)
  // Device card stays hidden until opened from the toolbar.
  const [deviceCardCollapsed, setDeviceCardCollapsed] = useState(true)
  const [mapForTracking, setMapForTracking] = useState<L.Map | null>(null)
  const [apiVerifiedMarkerIds, setApiVerifiedMarkerIds] = useState<Set<string>>(() => new Set())
  const [apiLastReportedLocations, setApiLastReportedLocations] = useState<
    Map<string, LastReportedGpsLocation>
  >(() => new Map())
  const [apiVerifiedHistoryLocations, setApiVerifiedHistoryLocations] = useState<
    Map<string, VerifiedHistoryGpsLocation>
  >(() => new Map())
  const [lastVerifiedGpsLocations, setLastVerifiedGpsLocations] = useState<
    Map<string, VerifiedHistoryGpsLocation>
  >(() => new Map())
  const lastVerifiedGpsLocationsRef = useRef(lastVerifiedGpsLocations)
  const [gpsHistoryLoadedDeviceIds, setGpsHistoryLoadedDeviceIds] = useState<Set<string>>(
    () => new Set()
  )
  const [apiCurrentGpsDeviceIds, setApiCurrentGpsDeviceIds] = useState<Set<string>>(
    () => new Set()
  )
  const historyFallbackFetchedAtRef = useRef<Map<string, number>>(new Map())
  const [liveTrailPointCountState, setLiveTrailPointCount] = useState<{
    deviceKey: string | null
    count: number
  }>({ deviceKey: null, count: 0 })
  // Map tile providers
  const mapTileProviders = {
    standard: {
      url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    },
    humanitarian: {
      url: 'https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png',
      attribution: '&copy; OpenStreetMap contributors, HOT',
    },
    voyager: {
      url: 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',
      attribution: '&copy; OpenStreetMap contributors &copy; CARTO',
    },
  }

  const deviceIdsKey = devices.map((device) => device.id).join(',')
  const lastReportedLocations = useMemo((): Array<{
    device: Device
    location: DashboardKnownLocation
  }> => {
    const locations: Array<{ device: Device; location: DashboardKnownLocation }> = []
    for (const device of devices) {
      const key = String(device.id)
      if (apiCurrentGpsDeviceIds.has(key)) continue
      const verifiedFix = normalizeVerifiedGpsFix(device)
      if (verifiedFix && isFreshGpsTimestamp(verifiedFix.timestamp)) continue

      const verifiedHistoryLocation = [
        lastVerifiedGpsLocations.get(key) ?? null,
        apiVerifiedHistoryLocations.get(key) ?? null,
        normalizeVerifiedHistoryGpsLocation(device),
      ]
        .filter((location): location is VerifiedHistoryGpsLocation => location !== null)
        .sort((first, second) => second.timestamp - first.timestamp)[0]

      if (verifiedHistoryLocation) {
        locations.push({ device, location: verifiedHistoryLocation })
        continue
      }

      if (!gpsHistoryLoadedDeviceIds.has(key)) continue

      const location = selectPreferredLastReportedGpsLocation(
        apiLastReportedLocations.get(key) ?? null,
        [device.gps_last_fix, device.gps_last_known_location]
      )
      if (location) {
        locations.push({ device, location })
        continue
      }
    }
    return locations
  }, [
    devices,
    apiCurrentGpsDeviceIds,
    apiLastReportedLocations,
    apiVerifiedHistoryLocations,
    lastVerifiedGpsLocations,
    gpsHistoryLoadedDeviceIds,
  ])
  const lastReportedMarkerCount = lastReportedLocations.length
  const locatedDevices = useMemo(() => devices.filter((device) => {
    const fix = normalizeVerifiedGpsFix(device)
    if (!fix) return false
    const lastVerified = lastVerifiedGpsLocations.get(String(device.id))
    return isFreshGpsTimestamp(fix.timestamp) &&
      (!lastVerified ||
        fix.timestamp > lastVerified.timestamp ||
        (
          fix.timestamp === lastVerified.timestamp &&
          fix.latitude === lastVerified.latitude &&
          fix.longitude === lastVerified.longitude
        ))
  }), [devices, lastVerifiedGpsLocations])
  const apiOnlyVerifiedMarkerCount = [...apiVerifiedMarkerIds].filter((id) =>
    !locatedDevices.some((device) => String(device.id) === id)
  ).length
  const verifiedMarkerCount = locatedDevices.length + apiOnlyVerifiedMarkerCount

  const selectedDevice = devices.find(
    (device) =>
      String(device.id) === String(selectedDeviceId) ||
      String(device.device_id) === String(selectedDeviceId)
  )
  const selectedMarkerKey = String(selectedDevice?.id ?? selectedDeviceId ?? '')
  const selectedHistoryDeviceId = selectedDevice?.imei || selectedDevice?.device_id || ''
  const selectedApiHistoryId = selectedDevice?.device_id ?? selectedDevice?.id
  const liveTrailPointCount = liveTrailPointCountState.deviceKey === selectedMarkerKey
    ? liveTrailPointCountState.count
    : 0
  const previousSelectedMarkerKeyRef = useRef<string | null>(null)
  const selectedVerifiedFix = normalizeVerifiedGpsFix(selectedDevice)
  const selectedHasFreshGps = Boolean(
    (selectedVerifiedFix && isFreshGpsTimestamp(selectedVerifiedFix.timestamp)) ||
    apiCurrentGpsDeviceIds.has(selectedMarkerKey)
  )
  // Position shown for the selected device: its fresh fix, else its last known / reported point.
  const selectedKnownLocation: { latitude: number; longitude: number; timestamp: number | null } | null =
    selectedVerifiedFix && isFreshGpsTimestamp(selectedVerifiedFix.timestamp)
      ? selectedVerifiedFix
      : lastReportedLocations.find(({ device }) => String(device.id) === selectedMarkerKey)?.location ??
        selectedVerifiedFix ??
        null

  const rememberVerifiedGpsLocation = useCallback((
    deviceKey: string,
    location: VerifiedHistoryGpsLocation
  ) => {
    const previous = lastVerifiedGpsLocationsRef.current.get(deviceKey)
    if (!isNewerGpsTimestamp(location.timestamp, previous?.timestamp ?? null)) return

    const next = new Map(lastVerifiedGpsLocationsRef.current)
    next.set(deviceKey, location)
    lastVerifiedGpsLocationsRef.current = next
    setLastVerifiedGpsLocations(next)
  }, [])

  const syncLiveTrailLayers = useCallback((
    trail: DashboardTrailState,
    rebuildDots: boolean,
    appendedPoint?: DashboardTrailPoint
  ) => {
    const points = trail.route.segments.flat()
    const dots = liveTrailDotsRef.current
    if (rebuildDots && dots) {
      dots.clearLayers()
      points.forEach((point) => {
        L.circleMarker([point.latitude, point.longitude], {
          radius: 3.5,
          color: '#ffffff',
          weight: 1.5,
          fillColor: '#1d4ed8',
          fillOpacity: 1,
        }).addTo(dots)
      })
    } else if (appendedPoint && dots) {
      L.circleMarker([appendedPoint.latitude, appendedPoint.longitude], {
        radius: 3.5,
        color: '#ffffff',
        weight: 1.5,
        fillColor: '#1d4ed8',
        fillOpacity: 1,
      }).addTo(dots)
    }

    liveTrailLineRef.current?.setLatLngs(
      trail.route.segments.map((segment) =>
        segment.map((point): [number, number] => [point.latitude, point.longitude])
      )
    )

    const endpoints = liveTrailEndpointsRef.current
    endpoints?.clearLayers()
    const first = points[0]
    const last = trail.route.latest ?? points[points.length - 1]
    if (first && endpoints) {
      L.marker([first.latitude, first.longitude], {
        icon: createTrailEndpointIcon('START', '#16a34a'),
        zIndexOffset: 1300,
      }).addTo(endpoints)
    }
    if (last && last.key !== first?.key && endpoints) {
      L.marker([last.latitude, last.longitude], {
        icon: createTrailEndpointIcon(
          isFreshGpsTimestamp(last.timestamp) ? 'END · LIVE' : 'END · LAST FIX',
          isFreshGpsTimestamp(last.timestamp) ? '#dc2626' : '#d97706'
        ),
        zIndexOffset: 1300,
      }).addTo(endpoints)
    }
    setLiveTrailPointCount({ deviceKey: trail.deviceKey, count: points.length })
  }, [])

  const recordSelectedTrailPoint = useCallback((
    device: Device,
    latitude: number,
    longitude: number,
    timestamp: number
  ) => {
    const isSelected =
      String(device.id) === String(selectedDeviceId) ||
      String(device.device_id) === String(selectedDeviceId)
    if (!isSelected || !isAcceptableFix(latitude, longitude) || !Number.isFinite(timestamp)) return

    const deviceKey = String(device.id)
    let trail = liveTrailRef.current
    if (trail.deviceKey !== deviceKey) {
      trail = {
        deviceKey,
        lastObservedAt: null,
        route: createTrailState(),
      }
      liveTrailRef.current = trail
      liveTrailDotsRef.current?.clearLayers()
      liveTrailEndpointsRef.current?.clearLayers()
      liveTrailLineRef.current?.setLatLngs([])
      setLiveTrailPointCount({ deviceKey, count: 0 })
    }
    if (trail.lastObservedAt !== null && timestamp <= trail.lastObservedAt) return
    if (
      trail.lastObservedAt !== null &&
      timestamp - trail.lastObservedAt > DEFAULT_GPS_JOURNEY_INACTIVITY_MS
    ) {
      trail.route = createTrailState()
      liveTrailDotsRef.current?.clearLayers()
      liveTrailEndpointsRef.current?.clearLayers()
      liveTrailLineRef.current?.setLatLngs([])
    }
    trail.lastObservedAt = timestamp

    const point: DashboardTrailPoint = {
      latitude,
      longitude,
      timestamp,
      accuracy: null,
      key: `${timestamp}|${latitude}|${longitude}`,
    }
    const accepted = appendGpsTrailPoint(trail.route, point, DEFAULT_GPS_TRAIL_FILTERS)
    const isLatestVerifiedFix = trail.route.latest?.key === point.key
    if (accepted || isLatestVerifiedFix) {
      const pointCount = trail.route.segments.reduce((count, segment) => count + segment.length, 0)
      let rebuildDots = false
      if (pointCount > MAX_LIVE_TRAIL_POINTS) {
        trail.route = trimTrailState(trail.route)
        rebuildDots = true
      }
      syncLiveTrailLayers(
        trail,
        rebuildDots,
        accepted && !rebuildDots ? point : undefined
      )
    }

    mapInstanceRef.current?.panTo([latitude, longitude], {
      animate: true,
      duration: 0.6,
    })
  }, [selectedDeviceId, syncLiveTrailLayers])

  const applyGpsFix = useCallback((device: Device, fix: GpsLocation) => {
    const verifiedFix = normalizeVerifiedGpsFix(fix)
    if (!verifiedFix) return
    const { latitude, longitude, timestamp } = verifiedFix
    if (!isAcceptableFix(latitude, longitude)) return

    const markerKey = String(device.id)
    let entry = markersMapRef.current.get(markerKey)
    const cachedFix = lastVerifiedGpsLocationsRef.current.get(markerKey)
    if (
      (cachedFix && timestamp < cachedFix.timestamp) ||
      (
        cachedFix &&
        timestamp === cachedFix.timestamp &&
        (latitude !== cachedFix.latitude || longitude !== cachedFix.longitude)
      ) ||
      (entry?.latestFixAt !== null &&
        entry?.latestFixAt !== undefined &&
        timestamp <= entry.latestFixAt)
    ) return
    if (!entry) {
      const markerGroup = markerGroupRef.current
      if (!markerGroup) return
      const markerDevice: Device = {
        ...device,
        last_latitude: latitude,
        last_longitude: longitude,
        gps_update_time: verifiedFix.recordedAt,
        gps_fix_source: verifiedFix.source,
        has_gps_fix: true,
        gps_fix: true,
      }
      const rawName = markerDevice.device_name || markerDevice.wearer_name || `Watch #${markerDevice.id}`
      const deviceName = String(rawName).toLowerCase().includes('demo')
        ? `Watch #${markerDevice.id}`
        : rawName
      const marker = L.marker([latitude, longitude], {
        icon: createDeviceIcon({
          isOnline: isDeviceOnline(markerDevice),
          isSelected: false,
          isStale: isStaleGps(timestamp),
          heading: fix.heading ?? markerDevice.heading,
          deviceName,
        }),
        zIndexOffset: 1000,
      })
      marker.bindPopup(createPopupHtml(markerDevice, latitude, longitude, fix), { maxWidth: 280 })
      marker.on('click', () => onSelectDeviceRef.current?.(device))
      marker.addTo(markerGroup)
      entry = {
        device: markerDevice,
        marker,
        currentLat: latitude,
        currentLng: longitude,
        latestFixAt: null,
      }
      markersMapRef.current.set(markerKey, entry)
    }
    const speed = fix.speed_kmh == null ? null : Number(fix.speed_kmh)

    entry.latestFixAt = timestamp
    entry.currentLat = latitude
    entry.currentLng = longitude
    animateMarkerTo(entry.marker, [latitude, longitude])
    entry.device = {
      ...entry.device,
      last_latitude: latitude,
      last_longitude: longitude,
      gps_update_time: new Date(timestamp).toISOString(),
      has_gps_fix: true,
      gps_fix: true,
      gps_fix_source: verifiedFix.source,
      ...(fix.speed_kmh != null ? { speed_kmh: speed } : {}),
      ...(fix.heading != null ? { heading: Number(fix.heading) } : {}),
      ...(fix.battery_pct != null ? { battery_pct: Number(fix.battery_pct) } : {}),
    }

    const rawName = entry.device.device_name || entry.device.wearer_name || `Watch #${entry.device.id}`
    const deviceName = String(rawName).toLowerCase().includes('demo')
      ? `Watch #${entry.device.id}`
      : rawName
    entry.marker.setIcon(
      createDeviceIcon({
        isOnline: isDeviceOnline(entry.device),
        isSelected: String(selectedDeviceId) === String(entry.device.id) ||
          String(selectedDeviceId) === String(entry.device.device_id),
        isStale: isStaleGps(entry.latestFixAt),
        heading: fix.heading ?? entry.device.heading,
        deviceName,
      })
    )
    entry.marker.setPopupContent(createPopupHtml(entry.device, latitude, longitude, fix))
    rememberVerifiedGpsLocation(markerKey, toVerifiedHistoryLocation(verifiedFix))
    setApiVerifiedMarkerIds((current) => new Set(current).add(markerKey))
    const actualPosition = entry.marker.getLatLng()
    console.info('[gps][dashboard] verified marker update', {
      deviceId: device.device_id || device.id,
      apiCoordinates: { latitude, longitude },
      gpsFix: fix.gps_fix ?? false,
      gpsValid: fix.gps_valid ?? false,
      coordinateSource: fix.coordinate_source ?? fix.gps_source ?? fix.source ?? null,
      gpsTimestamp: verifiedFix.recordedAt,
      actualMarkerPosition: {
        latitude: actualPosition.lat,
        longitude: actualPosition.lng,
      },
    })
    if (
      timestamp !== null &&
      (String(selectedDeviceId) === String(device.id) ||
        String(selectedDeviceId) === String(device.device_id))
    ) {
      recordSelectedTrailPoint(device, latitude, longitude, timestamp)
    }
  }, [recordSelectedTrailPoint, rememberVerifiedGpsLocation, selectedDeviceId])

  useEffect(() => {
    const previousKey = previousSelectedMarkerKeyRef.current
    if (previousKey && previousKey !== selectedMarkerKey) {
      setApiCurrentGpsDeviceIds((current) => {
        const next = new Set(current)
        next.delete(previousKey)
        return next
      })
    }
    previousSelectedMarkerKeyRef.current = selectedDeviceId == null ? null : selectedMarkerKey
  }, [selectedDeviceId, selectedMarkerKey])

  useEffect(() => {
    liveTrailRef.current = {
      deviceKey: selectedMarkerKey || null,
      lastObservedAt: null,
      route: createTrailState(),
    }
    liveTrailLineRef.current?.setLatLngs([])
    liveTrailDotsRef.current?.clearLayers()
    liveTrailEndpointsRef.current?.clearLayers()
  }, [selectedMarkerKey])

  useEffect(() => {
    if (!selectedApiHistoryId || !selectedMarkerKey) return

    const controller = new AbortController()
    const historyFetchTimes = historyFallbackFetchedAtRef.current
    let isCancelled = false
    let fetchStartedAt: number | null = null
    const loadLatestJourneyTrail = async () => {
      fetchStartedAt = Date.now()
      historyFetchTimes.set(selectedMarkerKey, fetchStartedAt)
      try {
        const history = await getGpsHistory(
          selectedApiHistoryId,
          LIVE_TRAIL_HISTORY_LIMIT,
          controller.signal
        )
        if (isCancelled) return

        const latestVerifiedHistory = history
          .map((point) => normalizeVerifiedHistoryGpsLocation(point))
          .filter(
            (location): location is VerifiedHistoryGpsLocation => location !== null
          )
          .sort((first, second) => first.timestamp - second.timestamp)
          .at(-1)
        if (latestVerifiedHistory) {
          rememberVerifiedGpsLocation(selectedMarkerKey, latestVerifiedHistory)
          setApiVerifiedHistoryLocations((current) => {
            const previous = current.get(selectedMarkerKey)
            if (previous && previous.timestamp >= latestVerifiedHistory.timestamp) return current
            const next = new Map(current)
            next.set(selectedMarkerKey, latestVerifiedHistory)
            return next
          })
        }
        setGpsHistoryLoadedDeviceIds((current) => new Set(current).add(selectedMarkerKey))

        const historyPoints = history
          .map(toDashboardTrailPoint)
          .filter((point): point is DashboardTrailPoint => point !== null)
        const currentTrail = liveTrailRef.current
        const pointsByKey = new Map<string, DashboardTrailPoint>()
        historyPoints.forEach((point) => pointsByKey.set(point.key, point))
        if (currentTrail.deviceKey === selectedMarkerKey) {
          currentTrail.route.segments.flat().forEach((point) => pointsByKey.set(point.key, point))
        }

        const latestGroup = groupGpsPointsByInactivity(
          [...pointsByKey.values()],
          DEFAULT_GPS_JOURNEY_INACTIVITY_MS
        ).at(-1)
        if (!latestGroup?.length) return

        const route = createTrailState()
        latestGroup.forEach((point) => appendGpsTrailPoint(route, point, DEFAULT_GPS_TRAIL_FILTERS))
        const lastObservedAt = Math.max(
          currentTrail.deviceKey === selectedMarkerKey
            ? currentTrail.lastObservedAt ?? 0
            : 0,
          latestGroup[latestGroup.length - 1].timestamp
        )
        const seededTrail: DashboardTrailState = {
          deviceKey: selectedMarkerKey,
          lastObservedAt,
          route,
        }
        liveTrailRef.current = seededTrail
        syncLiveTrailLayers(seededTrail, true)

        const bounds = route.segments.flat().map(
          (point): [number, number] => [point.latitude, point.longitude]
        )
        focusTrail(mapInstanceRef.current, bounds)
      } catch (error) {
        if (!isCancelled) {
          if (historyFetchTimes.get(selectedMarkerKey) === fetchStartedAt) {
            historyFetchTimes.delete(selectedMarkerKey)
          }
          console.warn('Unable to load the latest verified GPS trail for the selected watch.', error)
        }
      }
    }

    void loadLatestJourneyTrail()
    return () => {
      isCancelled = true
      controller.abort()
      if (
        fetchStartedAt !== null &&
        historyFetchTimes.get(selectedMarkerKey) === fetchStartedAt
      ) {
        historyFetchTimes.delete(selectedMarkerKey)
      }
    }
  }, [
    selectedMarkerKey,
    selectedApiHistoryId,
    rememberVerifiedGpsLocation,
    syncLiveTrailLayers,
  ])

  useEffect(() => {
    if (!selectedHistoryDeviceId || !selectedMarkerKey) return
    const historyDeviceId = String(selectedHistoryDeviceId)
    if (!historyDeviceId) return

    let hasFitToFirestoreHistory = false
    return subscribeToFirestoreLocationHistory(
      historyDeviceId,
      2000,
      (points) => {
        setGpsHistoryLoadedDeviceIds((current) =>
          current.has(selectedMarkerKey)
            ? current
            : new Set(current).add(selectedMarkerKey)
        )
        const historyPoints = points
          .map(toDashboardTrailPoint)
          .filter((point): point is DashboardTrailPoint => point !== null)
        const currentTrail = liveTrailRef.current
        const pointsByKey = new Map<string, DashboardTrailPoint>()
        historyPoints.forEach((point) => pointsByKey.set(point.key, point))
        if (currentTrail.deviceKey === selectedMarkerKey) {
          currentTrail.route.segments.flat().forEach((point) => pointsByKey.set(point.key, point))
        }

        const latestGroup = groupGpsPointsByInactivity(
          [...pointsByKey.values()],
          DEFAULT_GPS_JOURNEY_INACTIVITY_MS
        ).at(-1)
        if (latestGroup?.length) {
          const route = createTrailState()
          latestGroup.forEach((point) => appendGpsTrailPoint(route, point, DEFAULT_GPS_TRAIL_FILTERS))
          const seededTrail: DashboardTrailState = {
            deviceKey: selectedMarkerKey,
            lastObservedAt: Math.max(
              currentTrail.deviceKey === selectedMarkerKey
                ? currentTrail.lastObservedAt ?? 0
                : 0,
              latestGroup[latestGroup.length - 1].timestamp
            ),
            route,
          }
          liveTrailRef.current = seededTrail
          syncLiveTrailLayers(seededTrail, true)

          if (!hasFitToFirestoreHistory) {
            hasFitToFirestoreHistory = true
            const bounds = route.segments.flat().map(
              (point): [number, number] => [point.latitude, point.longitude]
            )
            focusTrail(mapInstanceRef.current, bounds)
          }
        }

        const latest = points
          .map((point) => ({ point, fix: normalizeVerifiedGpsFix(point) }))
          .filter(
            (entry): entry is { point: TripPoint; fix: VerifiedGpsFix } => entry.fix !== null
          )
          .sort((first, second) => first.fix.timestamp - second.fix.timestamp)
          .at(-1)
        if (!latest) return

        const verifiedHistory = toVerifiedHistoryLocation(latest.fix)
        rememberVerifiedGpsLocation(selectedMarkerKey, verifiedHistory)
        setApiVerifiedHistoryLocations((current) => {
          const previous = current.get(selectedMarkerKey)
          if (previous && previous.timestamp >= latest.fix.timestamp) return current
          const next = new Map(current)
          next.set(selectedMarkerKey, verifiedHistory)
          return next
        })

        if (isFreshGpsTimestamp(latest.fix.timestamp)) {
          const currentDevice = devicesRef.current.find((device) =>
            String(device.id) === selectedMarkerKey ||
            String(device.device_id) === selectedMarkerKey
          )
          if (currentDevice) {
            applyGpsFix(currentDevice, latest.point)
            setApiCurrentGpsDeviceIds((current) =>
              current.has(selectedMarkerKey)
                ? current
                : new Set(current).add(selectedMarkerKey)
            )
          }
        }
      },
      (error) => {
        console.warn(
          `[gps][dashboard] Unable to subscribe to live Firestore history for device ${historyDeviceId}.`,
          error
        )
      }
    )
  }, [
    selectedHistoryDeviceId,
    selectedMarkerKey,
    applyGpsFix,
    rememberVerifiedGpsLocation,
    syncLiveTrailLayers,
  ])

  useEffect(() => {
    devicesRef.current = devices
  }, [devices])
  useEffect(() => {
    devices.forEach((device) => {
      const location = normalizeVerifiedHistoryGpsLocation(device)
      if (location) rememberVerifiedGpsLocation(String(device.id), location)
    })
  }, [devices, rememberVerifiedGpsLocation])
  useEffect(() => {
    onSelectDeviceRef.current = onSelectDevice
  }, [onSelectDevice])

  useEffect(() => {
    if (selectedDeviceId != null || devices.length === 0) return
    onSelectDeviceRef.current?.(locatedDevices[0] ?? devices[0])
  }, [selectedDeviceId, devices, locatedDevices])

  // ── Effect 1: Initialise Leaflet map (runs ONCE) ──────────────────────────
  useEffect(() => {
    if (!mapContainerRef.current) return

    const markersMap = markersMapRef.current
    const lastReportedMarkers = lastReportedMarkersRef.current
    const firstLocated = locatedDevices[0]
    const firstLastReported = lastReportedLocations[0]?.location
    const initialCenter: [number, number] = firstLocated
      ? [
          Number(firstLocated.last_latitude ?? (firstLocated as any).latitude),
          Number(firstLocated.last_longitude ?? (firstLocated as any).longitude),
        ]
      : firstLastReported
        ? [firstLastReported.latitude, firstLastReported.longitude]
        : [20.5937, 78.9629] // India centre as fallback
    const initialZoom = firstLocated || firstLastReported ? DEVICE_FOCUS_ZOOM : 4

    const map = L.map(mapContainerRef.current, {
      center: initialCenter,
      zoom: initialZoom,
      zoomControl: false,
    })

    L.control.zoom({ position: 'bottomright' }).addTo(map)

    const initialTiles = L.tileLayer(mapTileProviders[mapStyle].url, {
      maxZoom: 19,
      attribution: mapTileProviders[mapStyle].attribution,
      crossOrigin: '',
    }).addTo(map)

    const markers = L.layerGroup().addTo(map)
    const trailLine = L.polyline([], {
      color: '#1d4ed8',
      weight: 4,
      opacity: 0.9,
      lineCap: 'round',
      lineJoin: 'round',
    }).addTo(map)
    const trailDots = L.layerGroup().addTo(map)
    const trailEndpoints = L.layerGroup().addTo(map)

    mapInstanceRef.current = map
    markerGroupRef.current = markers
    liveTrailLineRef.current = trailLine
    liveTrailDotsRef.current = trailDots
    liveTrailEndpointsRef.current = trailEndpoints
    tileLayerRef.current = initialTiles
    setMapForTracking(map)

    // Force size recalculation after first paint (flex container height resolves late)
    const sizeTimer = setTimeout(() => map.invalidateSize({ pan: false }), 150)

    // Handle container resize
    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize({ pan: false })
    })
    resizeObserver.observe(mapContainerRef.current)

    return () => {
      clearTimeout(sizeTimer)
      resizeObserver.disconnect()
      markersMap.forEach(({ marker }) => stopMarkerAnimation(marker))
      lastReportedMarkers.forEach(({ marker }) => stopMarkerAnimation(marker))
      markersMap.clear()
      lastReportedMarkers.clear()
      map.remove()
      mapInstanceRef.current = null
      markerGroupRef.current = null
      liveTrailLineRef.current = null
      liveTrailDotsRef.current = null
      liveTrailEndpointsRef.current = null
      tileLayerRef.current = null
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Effect 2: Switch tile layer style ────────────────────────────────────
  useEffect(() => {
    if (!mapInstanceRef.current) return
    tileLayerRef.current?.remove()
    const provider = mapTileProviders[mapStyle]
    tileLayerRef.current = L.tileLayer(provider.url, {
      maxZoom: 19,
      attribution: provider.attribution,
      crossOrigin: '',
    }).addTo(mapInstanceRef.current)
  }, [mapStyle]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Effect 3: Sync markers from device list ───────────────────────────────
  // Runs whenever the devices prop changes (Firestore real-time push).
  // Creates new markers; updates icons/popups; never moves marker from jitter.
  useEffect(() => {
    const map = mapInstanceRef.current
    const markersGroup = markerGroupRef.current
    if (!map || !markersGroup) return

    const currentDeviceKeys = new Set(devices.map((device) => String(device.id)))
    const locatedDeviceKeys = new Set<string>()
    const bounds: [number, number][] = []

    locatedDevices.forEach((device) => {
      const key = String(device.id)
      locatedDeviceKeys.add(key)

      const verifiedFix = normalizeVerifiedGpsFix(device)
      if (!verifiedFix) return
      rememberVerifiedGpsLocation(key, toVerifiedHistoryLocation(verifiedFix))
      const lat = verifiedFix.latitude
      const lng = verifiedFix.longitude
      bounds.push([lat, lng])

      const isSelected =
        String(selectedDeviceId) === key || String(selectedDeviceId) === String(device.device_id)
      const isOnline = isDeviceOnline(device)
      const rawName = device.device_name || (device as any).wearer_name || `Watch #${device.id}`
      const deviceName = String(rawName).toLowerCase().includes('demo') ? `Watch #${device.id}` : rawName
      const heading = (device as any).heading ?? null
      let entry = markersMapRef.current.get(key)
      const gpsTimestamp = verifiedFix.timestamp
      const cachedFixTime = lastVerifiedGpsLocationsRef.current.get(key)?.timestamp ?? null
      const trackedFixTime = entry?.latestFixAt ?? null
      const newestKnownTimestamp = trackedFixTime === null
        ? cachedFixTime
        : cachedFixTime === null
          ? trackedFixTime
          : Math.max(trackedFixTime, cachedFixTime)
      const hasNewerFix = isNewerGpsTimestamp(gpsTimestamp, newestKnownTimestamp)
      const preserveTrackedFix =
        entry?.latestFixAt !== null &&
        entry?.latestFixAt !== undefined &&
        !hasNewerFix
      const fixTimestamp = entry && preserveTrackedFix ? entry.latestFixAt : gpsTimestamp
      const markerDevice = preserveTrackedFix && entry
        ? {
            ...device,
            last_latitude: entry.currentLat,
            last_longitude: entry.currentLng,
            gps_update_time: fixTimestamp !== null
              ? new Date(fixTimestamp).toISOString()
              : device.gps_update_time,
          }
        : device
      const icon = createDeviceIcon({
        isOnline,
        isSelected,
        isStale: isStaleGps(fixTimestamp),
        heading,
        deviceName,
      })
      const popupHtml = createPopupHtml(markerDevice, entry?.currentLat ?? lat, entry?.currentLng ?? lng)

      if (!entry) {
        // ── A. First time seeing this device — create marker ─────────────
        const marker = L.marker([lat, lng], {
          icon,
          zIndexOffset: isSelected ? 1200 : 1000,
        })
        marker.bindPopup(popupHtml, { maxWidth: 280 })
        marker.on('click', () => onSelectDeviceRef.current?.(device))
        marker.addTo(markersGroup)

        entry = {
          device: markerDevice,
          marker,
          currentLat: lat,
          currentLng: lng,
          latestFixAt: fixTimestamp,
        }
        markersMapRef.current.set(key, entry)
      } else {
        // ── B. Device already on map — Firestore pushed updated last_lat/last_lng ──
        entry.device = markerDevice
        if (!preserveTrackedFix && hasNewerFix) {
          entry.latestFixAt = gpsTimestamp
          entry.currentLat = lat
          entry.currentLng = lng
          animateMarkerTo(entry.marker, [lat, lng])
        }
        entry.marker.setIcon(icon)
        entry.marker.setZIndexOffset(isSelected ? 1200 : 1000)
        entry.marker.setPopupContent(
          createPopupHtml(entry.device, entry.currentLat, entry.currentLng)
        )

      }
      if (hasNewerFix && gpsTimestamp !== null) {
        recordSelectedTrailPoint(device, lat, lng, gpsTimestamp)
      }
    })
    lastReportedLocations.forEach(({ location }) => {
      bounds.push([location.latitude, location.longitude])
    })

    // Swap to the last-known layer only after preserving the verified coordinate and time.
    for (const [key, entry] of markersMapRef.current.entries()) {
      if (!currentDeviceKeys.has(key)) {
        stopMarkerAnimation(entry.marker)
        entry.marker.remove()
        markersMapRef.current.delete(key)
        setApiVerifiedMarkerIds((current) => {
          if (!current.has(key)) return current
          const next = new Set(current)
          next.delete(key)
          return next
        })
        continue
      }
      if (!locatedDeviceKeys.has(key)) {
        const device = devices.find((candidate) => String(candidate.id) === key)
        const hasLastReportedPosition = lastReportedLocations.some(
          ({ device: reportedDevice }) => String(reportedDevice.id) === key
        )
        if (hasLastReportedPosition) {
          stopMarkerAnimation(entry.marker)
          entry.marker.remove()
          markersMapRef.current.delete(key)
          setApiVerifiedMarkerIds((current) => {
            if (!current.has(key)) return current
            const next = new Set(current)
            next.delete(key)
            return next
          })
          continue
        }
        if (device) {
          entry.device = {
            ...entry.device,
            last_seen: device.last_seen,
            online: device.online,
            is_online: device.is_online,
            status: device.status,
          }
          const isSelected =
            String(selectedDeviceId) === key ||
            String(selectedDeviceId) === String(device.device_id)
          entry.marker.setIcon(createDeviceIcon({
            isOnline: isDeviceOnline(device),
            isSelected,
            isStale: isStaleGps(entry.latestFixAt),
            heading: entry.device.heading,
            deviceName: entry.device.device_name || `Watch #${entry.device.id}`,
          }))
          entry.marker.setPopupContent(
            createPopupHtml(entry.device, entry.currentLat, entry.currentLng)
          )
        }
      }
    }

    // Fit map to all device positions ONCE on first load only
    if (!hasInitialFittedRef.current && bounds.length > 0) {
      hasInitialFittedRef.current = true
      if (bounds.length === 1) {
        map.setView(bounds[0], DEVICE_FOCUS_ZOOM)
      } else {
        map.fitBounds(bounds, { padding: [60, 60], maxZoom: DEVICE_FOCUS_ZOOM })
      }
    }
  }, [
    devices,
    locatedDevices,
    selectedDeviceId,
    lastReportedLocations,
    recordSelectedTrailPoint,
    rememberVerifiedGpsLocation,
  ])

  useEffect(() => {
    const markersGroup = markerGroupRef.current
    if (!markersGroup) return

    const currentKeys = new Set<string>()
    lastReportedLocations.forEach(({ device, location }) => {
      const key = String(device.id)
      currentKeys.add(key)
      const apiReported = apiLastReportedLocations.get(key)
      let entry = lastReportedMarkersRef.current.get(key)
      if (!entry) {
        const marker = L.circleMarker([location.latitude, location.longitude], {
          radius: 9,
          color: '#ffffff',
          weight: 2,
          fillColor: '#f59e0b',
          fillOpacity: 1,
          className: 'last-reported-gps-marker',
        })
        marker.bindPopup(createLastReportedPopup(device, location), { maxWidth: 280 })
        marker.addTo(markersGroup)
        entry = { device, marker, location }
        lastReportedMarkersRef.current.set(key, entry)
      } else {
        entry.device = device
        entry.location = location
        animateMarkerTo(entry.marker, [location.latitude, location.longitude])
        entry.marker.setPopupContent(createLastReportedPopup(device, location))
      }
      const actualPosition = entry.marker.getLatLng()
      const deviceFix = normalizeVerifiedGpsFix(device)
      console.info('[gps][dashboard] last-known marker', {
        deviceId: device.device_id || device.id,
        apiCoordinates: apiReported
          ? { latitude: apiReported.latitude, longitude: apiReported.longitude }
          : null,
        gpsFix: Boolean(deviceFix && isFreshGpsTimestamp(deviceFix.timestamp)),
        gpsValid: Boolean(deviceFix && isFreshGpsTimestamp(deviceFix.timestamp)),
        coordinateSource: apiReported?.coordinateSource ??
          (location.verified ? 'verified_history' : location.coordinateSource),
        actualMarkerPosition: {
          latitude: actualPosition.lat,
          longitude: actualPosition.lng,
        },
        locationTimestamp: location.recordedAt,
      })
    })

    for (const [key, entry] of lastReportedMarkersRef.current) {
      if (currentKeys.has(key)) continue
      stopMarkerAnimation(entry.marker)
      entry.marker.remove()
      lastReportedMarkersRef.current.delete(key)
    }

    if (!hasInitialFittedRef.current && currentKeys.size > 0) {
      hasInitialFittedRef.current = true
      const positions = lastReportedLocations.map(({ location }) =>
        [location.latitude, location.longitude] as [number, number]
      )
      if (positions.length === 1) mapInstanceRef.current?.setView(positions[0], DEVICE_FOCUS_ZOOM)
      else mapInstanceRef.current?.fitBounds(positions, { padding: [60, 60], maxZoom: DEVICE_FOCUS_ZOOM })
    }
  }, [lastReportedLocations, apiLastReportedLocations, mapForTracking])

  useEffect(() => {
    if (!mapInstanceRef.current || selectedDeviceId == null) return
    const selectionKey = String(selectedDeviceId)
    if (lastCenteredSelectionRef.current === selectionKey) return

    const verifiedFix = normalizeVerifiedGpsFix(selectedDevice)
    const lastReported = lastReportedLocations.find(({ device }) =>
      String(device.id) === selectionKey || String(device.device_id) === selectionKey
    )?.location
    const shouldPreferReported = Boolean(
      lastReported &&
      (!verifiedFix || !isFreshGpsTimestamp(verifiedFix.timestamp)) &&
      (lastReported.timestamp ?? 0) > (verifiedFix?.timestamp ?? 0)
    )
    const position: [number, number] | null = shouldPreferReported && lastReported
      ? [lastReported.latitude, lastReported.longitude]
      : verifiedFix
        ? [verifiedFix.latitude, verifiedFix.longitude]
        : lastReported
          ? [lastReported.latitude, lastReported.longitude]
          : null
    if (!position) return

    mapInstanceRef.current.setView(position, DEVICE_FOCUS_ZOOM)
    lastCenteredSelectionRef.current = selectionKey
  }, [selectedDeviceId, selectedDevice, mapForTracking, lastReportedLocations])

  // ── Effect 4: Live GPS polling every 5 s ─────────────────────────────────
  // Always refresh the selected watch; use remaining poll slots for stale devices.
  useEffect(() => {
    if (deviceIdsKey.length === 0) return

    let isCancelled = false
    let isPolling = false
    const requestController = new AbortController()
    const pollActiveWatches = async () => {
      if (isPolling || isCancelled) return
      isPolling = true
      const currentDevices = devicesRef.current
      const targets = currentDevices
        .map((device) => {
          const isSelected = selectedDeviceId != null && (
            String(selectedDeviceId) === String(device.id) ||
            String(selectedDeviceId) === String(device.device_id)
          )
          const fix = normalizeVerifiedGpsFix(device)
          return {
            device,
            isSelected,
            needsRefresh: !fix || !isFreshGpsTimestamp(fix.timestamp),
          }
        })
        .filter(({ isSelected, needsRefresh }) => isSelected || needsRefresh)
        .sort((first, second) => Number(second.isSelected) - Number(first.isSelected))
        .slice(0, 5)
        .map(({ device }) => device)

      try {
        for (const dev of targets) {
          if (isCancelled) break
          try {
            const snapshot = await getLatestGpsSnapshot(
              dev.device_id || dev.id,
              requestController.signal
            )
            if (isCancelled) continue

            const markerKey = String(dev.id)
            const reportReceivedAt = snapshot.lastPacketReceivedAt
            const latestFix = snapshot.latest
              ? normalizeVerifiedGpsFix(snapshot.latest)
              : null
            const cachedFix = lastVerifiedGpsLocationsRef.current.get(markerKey)
            const apiFixNotOlder = Boolean(
              latestFix &&
              (
                !cachedFix ||
                latestFix.timestamp > cachedFix.timestamp ||
                (
                  latestFix.timestamp === cachedFix.timestamp &&
                  latestFix.latitude === cachedFix.latitude &&
                  latestFix.longitude === cachedFix.longitude
                )
              )
            )
            const newerNoFixPacket = Boolean(
              cachedFix &&
              snapshot.noFixReported &&
              reportReceivedAt !== null &&
              reportReceivedAt > cachedFix.timestamp
            )
            const cachedFixIsCurrent = Boolean(
              cachedFix &&
              isFreshGpsTimestamp(cachedFix.timestamp) &&
              !newerNoFixPacket
            )
            const hasCurrentFix = Boolean(
              cachedFixIsCurrent ||
              (
                latestFix &&
                isFreshGpsTimestamp(latestFix.timestamp) &&
                apiFixNotOlder
              )
            )
            const existingMarkerPosition =
              markersMapRef.current.get(markerKey)?.marker.getLatLng() ??
              lastReportedMarkersRef.current.get(markerKey)?.marker.getLatLng() ??
              null
            console.info('[gps][dashboard] API poll', {
              deviceId: dev.device_id || dev.id,
              apiCoordinates: snapshot.latest
                ? {
                    latitude: snapshot.latest.latitude,
                    longitude: snapshot.latest.longitude,
                  }
                : snapshot.lastReported
                  ? {
                      latitude: snapshot.lastReported.latitude,
                      longitude: snapshot.lastReported.longitude,
                    }
                  : null,
              gpsFix: snapshot.latest?.gps_fix ?? false,
              gpsValid: snapshot.latest?.gps_valid ?? false,
              coordinateSource: snapshot.latest?.coordinate_source ??
                snapshot.lastReported?.coordinateSource ?? null,
              gpsTimestamp: snapshot.latest?.recorded_at ??
                snapshot.lastReported?.recordedAt ?? null,
              actualMarkerPosition: existingMarkerPosition
                ? {
                    latitude: existingMarkerPosition.lat,
                    longitude: existingMarkerPosition.lng,
                  }
                : null,
            })
            setApiCurrentGpsDeviceIds((current) => {
              const next = new Set(current)
              if (hasCurrentFix) next.add(markerKey)
              else next.delete(markerKey)
              return next
            })
            if (!hasCurrentFix) {
              const lastFetchedAt = historyFallbackFetchedAtRef.current.get(markerKey) ?? 0
              if (Date.now() - lastFetchedAt >= 60_000) {
                historyFallbackFetchedAtRef.current.set(markerKey, Date.now())
                try {
                  const history = await getGpsHistory(
                    dev.device_id || dev.id,
                    500,
                    requestController.signal
                  )
                  if (isCancelled) continue
                  const latestVerifiedHistory = history
                    .map((point) => normalizeVerifiedHistoryGpsLocation(point))
                    .filter(
                      (location): location is VerifiedHistoryGpsLocation => location !== null
                    )
                    .sort((first, second) => second.timestamp - first.timestamp)[0]
                  if (latestVerifiedHistory) {
                    rememberVerifiedGpsLocation(markerKey, latestVerifiedHistory)
                    setApiVerifiedHistoryLocations((current) => {
                      const previous = current.get(markerKey)
                      if (previous && previous.timestamp >= latestVerifiedHistory.timestamp) {
                        return current
                      }
                      const next = new Map(current)
                      next.set(markerKey, latestVerifiedHistory)
                      return next
                    })
                  }
                  setGpsHistoryLoadedDeviceIds((current) => {
                    if (current.has(markerKey)) return current
                    const next = new Set(current)
                    next.add(markerKey)
                    return next
                  })
                } catch (error) {
                  if (!isCancelled) {
                    setGpsHistoryLoadedDeviceIds((current) => {
                      if (current.has(markerKey)) return current
                      const next = new Set(current)
                      next.add(markerKey)
                      return next
                    })
                    console.warn(
                      `Unable to load verified GPS history fallback for device ${dev.id}.`,
                      error
                    )
                  }
                }
              }
            }
            if (hasCurrentFix) {
              setApiLastReportedLocations((current) => {
                const next = new Map(current)
                next.delete(markerKey)
                return next
              })
            } else if (snapshot.lastReported) {
              const lastReported = snapshot.lastReported
              setApiLastReportedLocations((current) => {
                const next = new Map(current)
                const previous = next.get(markerKey)
                if (
                  !previous ||
                  isNewerGpsTimestamp(
                    lastReported.timestamp,
                    previous.timestamp
                  ) ||
                  (
                    lastReported.timestamp === previous.timestamp &&
                    lastReported.latitude === previous.latitude &&
                    lastReported.longitude === previous.longitude
                  )
                ) next.set(markerKey, lastReported)
                return next
              })
            }

            const latestGps = snapshot.latest
            if (!latestGps) continue

            // Only verified API GPS data can create or move a live marker.
            if (!latestGps.gps_fix) continue
            if (!isAcceptableFix(latestGps.latitude, latestGps.longitude)) continue

            applyGpsFix(dev, latestGps)
          } catch (error) {
            console.warn(`Unable to refresh GPS for device ${dev.id}; keeping the last displayed position.`, error)
          }
        }
      } finally {
        isPolling = false
      }
    }

    // Poll every five seconds; run once immediately.
    pollActiveWatches()
    const intervalId = window.setInterval(pollActiveWatches, POLL_INTERVAL_MS)

    return () => {
      isCancelled = true
      requestController.abort()
      window.clearInterval(intervalId)
    }
  }, [
    deviceIdsKey,
    selectedDeviceId,
    applyGpsFix,
    recordSelectedTrailPoint,
    rememberVerifiedGpsLocation,
  ])

  useEffect(() => {
    const refreshGpsStatus = () => {
      const now = Date.now()
      for (const entry of markersMapRef.current.values()) {
        const rawName =
          entry.device.device_name || (entry.device as any).wearer_name || `Watch #${entry.device.id}`
        const deviceName = String(rawName).toLowerCase().includes('demo')
          ? `Watch #${entry.device.id}`
          : rawName
        const isOnline = isDeviceOnline(entry.device)
        entry.marker.setIcon(
          createDeviceIcon({
            isOnline,
            isSelected: String(selectedDeviceId) === String(entry.device.id),
            isStale: isStaleGps(entry.latestFixAt, now),
            heading: entry.device.heading,
            deviceName,
          })
        )
        const markerPosition = entry.marker.getLatLng()
        entry.marker.setPopupContent(
          createPopupHtml(entry.device, markerPosition.lat, markerPosition.lng)
        )
      }
    }

    refreshGpsStatus()
    const timerId = window.setInterval(refreshGpsStatus, 5_000)
    return () => window.clearInterval(timerId)
  }, [selectedDeviceId])

  // ── Recenter / fit bounds handler ─────────────────────────────────────────
  const handleRecenter = useCallback(() => {
    if (!mapInstanceRef.current) return
    const bounds: [number, number][] = locatedDevices.map((d) => [
      Number(d.last_latitude ?? (d as any).latitude),
      Number(d.last_longitude ?? (d as any).longitude),
    ])
    bounds.push(...lastReportedLocations.map(({ location }) =>
      [location.latitude, location.longitude] as [number, number]
    ))
    if (bounds.length === 0) return
    if (bounds.length === 1) {
      mapInstanceRef.current.setView(bounds[0], 16)
    } else {
      mapInstanceRef.current.fitBounds(bounds, { padding: [40, 40] })
    }
  }, [locatedDevices, lastReportedLocations])

  // ── Locate the selected device ────────────────────────────────────────────
  const handleLocateSelected = useCallback(() => {
    const map = mapInstanceRef.current
    if (!map || !selectedKnownLocation) return
    map.setView(
      [selectedKnownLocation.latitude, selectedKnownLocation.longitude],
      Math.max(map.getZoom(), 17),
      { animate: true },
    )
  }, [selectedKnownLocation])

  // ── Fullscreen toggle ─────────────────────────────────────────────────────
  const toggleFullscreen = useCallback(() => {
    setIsFullscreen((f) => {
      wrapperRef.current?.classList.toggle('is-fullscreen', !f)
      setTimeout(() => mapInstanceRef.current?.invalidateSize({ pan: false }), 100)
      return !f
    })
  }, [])

  // ─── Render ───────────────────────────────────────────────────────────────
  return (
    <div
      ref={wrapperRef}
      className={`dashboard-live-map-wrapper dlm-stage${sidePanel && !sidePanelCollapsed ? ' has-side-panel' : ''}${isFullscreen ? ' is-fullscreen' : ''}`}
    >
      {/* ── Map canvas (fills the stage; everything else floats over it) ── */}
      <div className="map-canvas-container" ref={mapContainerRef}>
        {verifiedMarkerCount === 0 && lastReportedMarkerCount === 0 && !selectedHasFreshGps && (
          <div className="map-empty-overlay">
            <div className="map-empty-badge">
              <Compass size={24} className="text-cyan-600 mb-2" />
              <h4>
                {selectedDevice && !gpsHistoryLoadedDeviceIds.has(selectedMarkerKey)
                  ? 'Checking GPS History'
                  : 'No GPS Location Available'}
              </h4>
              <p>
                {selectedDevice && !gpsHistoryLoadedDeviceIds.has(selectedMarkerKey)
                  ? 'GPS No Fix — checking for the last verified location before showing an unverified report.'
                  : 'No verified fix or usable last-known coordinates are available for this device.'}
              </p>
              <Link to="/admin/device-management" className="map-empty-link">
                Manage Devices &rarr;
              </Link>
            </div>
          </div>
        )}
      </div>

      {/* ── Top bar: KPI strip on the left, toolbar on the right; wraps instead of overlapping ── */}
      <div className="dlm-top-bar">
        {overlayTopLeft && <div className="dlm-top-left">{overlayTopLeft}</div>}
        <div className="dlm-toolbar">
          <label className="dlm-wearer">
            <span>Wearer</span>
            <select
              value={selectedDevice ? String(selectedDevice.id) : ''}
              onChange={(event) => {
                const device = devices.find((candidate) =>
                  String(candidate.id) === event.target.value
                )
                if (device) onSelectDeviceRef.current?.(device)
              }}
              aria-label="Focus device on map"
            >
              <option value="">All devices</option>
              {devices.map((device) => (
                <option key={device.id} value={String(device.id)}>
                  {device.device_name || device.imei || device.device_id || `Watch #${device.id}`}
                </option>
              ))}
            </select>
          </label>
          {toolbarExtra}
          <div className="dlm-icon-group">
            <button
              type="button"
              className="dlm-icon-btn"
              onClick={handleRecenter}
              title="Recenter on all devices"
              aria-label="Recenter map"
            >
              <LocateFixed size={17} />
            </button>
            <button
              type="button"
              className="dlm-icon-btn"
              onClick={toggleFullscreen}
              title={isFullscreen ? 'Exit full screen' : 'View full screen'}
              aria-label="Toggle full screen"
            >
              {isFullscreen ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
            </button>
          </div>
          {/* Device details card toggle (card opens at the bottom-left) */}
          <button
            type="button"
            className={'dlm-pill-btn dlm-device-toggle' + (deviceCardCollapsed ? '' : ' is-active')}
            onClick={() => setDeviceCardCollapsed(collapsed => !collapsed)}
            aria-pressed={!deviceCardCollapsed}
            title={deviceCardCollapsed ? 'Show device details' : 'Hide device details'}
          >
            <Smartphone size={14} />
            Device
          </button>
          {/* Collapsed side panel shows as a tab in the same row, after the map buttons */}
          {sidePanel && sidePanelCollapsed && sidePanel}
        </div>
      </div>

      {/* ── Bottom-left: selected device card (or fleet telemetry summary) ── */}
      {deviceCardCollapsed ? null : (
      <div className="dlm-device-card" aria-label={selectedDevice ? 'Selected device' : 'Live telemetry'}>
        <button
          type="button"
          className="dlm-card-close"
          onClick={() => setDeviceCardCollapsed(true)}
          title="Hide panel"
          aria-label="Hide device panel"
        >
          <ChevronDown size={16} />
        </button>
        {selectedDevice ? (
          <>
            <div className="dlm-device-head">
              <span className="dlm-device-icon"><Smartphone size={20} /></span>
              <div className="dlm-device-id">
                <strong>{selectedDevice.device_name || `Watch #${selectedDevice.id}`}</strong>
                <span>Watch #{selectedDevice.imei || selectedDevice.device_id || selectedDevice.id}</span>
              </div>
              <span className={'dlm-status' + (isDeviceOnline(selectedDevice) ? ' is-online' : '')}>
                {isDeviceOnline(selectedDevice) ? 'Online' : 'Offline'}
              </span>
            </div>
            <div className="dlm-device-stats">
              <div>
                <span>{selectedHasFreshGps ? 'Live fix' : 'Last fix'}</span>
                <strong>
                  {selectedKnownLocation?.timestamp != null
                    ? new Date(selectedKnownLocation.timestamp).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
                    : '—'}
                </strong>
              </div>
              <div>
                <span>Battery</span>
                <strong className={selectedDevice.battery_pct != null && selectedDevice.battery_pct <= 20 ? 'is-low' : ''}>
                  {selectedDevice.battery_pct != null ? `${selectedDevice.battery_pct}%` : '—'}
                </strong>
              </div>
              <div>
                <span>Trace</span>
                <strong>{liveTrailPointCount} point{liveTrailPointCount !== 1 ? 's' : ''}</strong>
              </div>
            </div>
            <div className="dlm-legend-keys">
              <span><i className="dlm-key-line" />Trace</span>
              <span><i className="dlm-key-dot" style={{ background: '#10b981' }} />Live fix</span>
              <span><i className="dlm-key-dot" style={{ background: '#f59e0b' }} />Last known</span>
            </div>
            <div className="dlm-device-actions">
              <Link
                to={`/admin/location-history?device=${selectedDevice.id}`}
                className="dlm-btn"
              >
                <Route size={16} />
                Replay trace
              </Link>
              <button
                type="button"
                className="dlm-btn dlm-btn--primary"
                onClick={handleLocateSelected}
                disabled={!selectedKnownLocation}
                title={selectedKnownLocation ? 'Centre the map on this device' : 'No location available for this device yet'}
              >
                <LocateFixed size={16} />
                Locate now
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="dlm-legend-stats">
              <strong>Live Telemetry</strong>
              <span className="dlm-chip">{verifiedMarkerCount} verified</span>
              {lastReportedMarkerCount > 0 && (
                <span className="dlm-chip">{lastReportedMarkerCount} last-known</span>
              )}
            </div>
            <div className="dlm-legend-keys">
              <span><i className="dlm-key-line" />Trace</span>
              <span><i className="dlm-key-dot" style={{ background: '#10b981' }} />Live fix</span>
              <span><i className="dlm-key-dot" style={{ background: '#f59e0b' }} />Last known</span>
            </div>
          </>
        )}
      </div>
      )}

      {/* ── Right: docked side panel ── */}
      {sidePanel && !sidePanelCollapsed && <div className="dlm-side">{sidePanel}</div>}

      {/* ── Inline styles ── */}
      <style>{`
        /* ── GPS marker icon ─────────────────────────────────────────────── */
        .custom-gps-pin {
          background: transparent !important;
          border: none !important;
        }

        .custom-gps-pin.gps-marker-moving {
          transition: transform 700ms ease-out;
        }

        /* Pulse ring animation on selected/live marker */
        @keyframes gpsPulse {
          0%   { transform: scale(0.9); opacity: 0.6; }
          70%  { transform: scale(1.6); opacity: 0; }
          100% { transform: scale(1.6); opacity: 0; }
        }

        .last-reported-gps-marker {
          fill: #f59e0b !important;
          fill-opacity: 1 !important;
          stroke: #ffffff !important;
          stroke-width: 2px !important;
        }

        .last-reported-status {
          position: absolute;
          z-index: 500;
          left: 12px;
          bottom: 12px;
          max-width: 460px;
          padding: 8px 12px;
          border: 1px solid #fcd34d;
          border-radius: 6px;
          background: rgba(255, 251, 235, 0.96);
          color: #92400e;
          font-size: 12px;
          line-height: 1.4;
          box-shadow: 0 2px 8px rgba(15, 23, 42, 0.12);
        }

      `}</style>
    </div>
  )
}
