import { useEffect, useState } from 'react'
import { Tooltip } from '@mui/material'
import {
  Navigation,
  Clock,
  Activity,
  Battery,
  Gauge,
} from 'lucide-react'
import type { TripRecord } from '../../lib/firebase'
import './locationHistory.css'

interface TripSummaryCardProps {
  trip: TripRecord | null
  currentLocation?: {
    latitude: number
    longitude: number
    speed_kmh?: number | null
    heading?: number | null
    battery_pct?: number | null
    timestamp?: string
  } | null
  currentSpeed?: number | null
  currentHeading?: number | null
  batteryPct?: number | null
  latestGpsTime?: Date | string | null
  isGpsStale?: boolean
  hasGpsFix?: boolean
  // NEW PROP: Explicitly freeze duration when device is offline/stale
  frozenEndTime?: Date
}

function getCompassDirection(deg?: number | null): string {
  if (deg == null || !Number.isFinite(deg)) return ''
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
  const idx = Math.round((((deg % 360) + 360) % 360) / 45) % 8
  return dirs[idx]
}

function getRelativeTimeAgo(target?: Date | string | null, nowMs = Date.now()): string {
  if (!target) return 'Waiting for fix'
  const time = typeof target === 'string' ? new Date(target).getTime() : target.getTime()
  if (isNaN(time)) return 'Waiting for fix'

  const diffSec = Math.max(0, Math.floor((nowMs - time) / 1000))
  if (diffSec < 5) return 'Just now'
  if (diffSec < 60) return `${diffSec}s ago`
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin}m ${diffSec % 60}s ago`
  const diffHours = Math.floor(diffMin / 60)
  return `${diffHours}h ${diffMin % 60}m ago`
}

function formatCoords(lat?: number | null, lon?: number | null): string {
  if (lat == null || lon == null || !Number.isFinite(lat) || !Number.isFinite(lon)) {
    return 'No GPS Fix'
  }
  const latDir = lat >= 0 ? 'N' : 'S'
  const lonDir = lon >= 0 ? 'E' : 'W'
  return `${Math.abs(lat).toFixed(5)}° ${latDir}, ${Math.abs(lon).toFixed(5)}° ${lonDir}`
}

function formatDateTime(isoString?: string | null): string {
  if (!isoString) return '—'
  try {
    const d = new Date(isoString)
    if (isNaN(d.getTime())) return isoString
    return d.toLocaleString('en-IN', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      timeZone: 'Asia/Kolkata',
    })
  } catch {
    return isoString
  }
}

function formatDuration(startTime?: string | null, endTime?: string | null, nowMs?: number): string {
  if (!startTime) return '0s'
  const start = new Date(startTime).getTime()
  if (isNaN(start)) return '0s'

  const end = endTime ? new Date(endTime).getTime() : (nowMs ?? Date.now())
  const diffSec = Math.max(0, Math.floor((end - start) / 1000))

  const hours = Math.floor(diffSec / 3600)
  const minutes = Math.floor((diffSec % 3600) / 60)
  const seconds = diffSec % 60

  const parts: string[] = []
  if (hours > 0) parts.push(`${hours}h`)
  if (minutes > 0 || hours > 0) parts.push(`${minutes}m`)
  parts.push(`${seconds}s`)

  return parts.join(' ')
}

export default function TripSummaryCard({
  trip,
  currentLocation,
  currentSpeed,
  currentHeading,
  batteryPct,
  latestGpsTime,
  isGpsStale,
  hasGpsFix = true,
  frozenEndTime,
}: TripSummaryCardProps) {
  const [nowMs, setNowMs] = useState<number>(Date.now())

  const isInProgress = trip?.status === 'in_progress'

  // FIX 1: Only tick the timer if journey is in progress AND GPS is NOT stale
  useEffect(() => {
    // Stop ticking if completed, OR if we are currently stale/offline
    if (!isInProgress || isGpsStale) return
    
    const interval = window.setInterval(() => {
      setNowMs(Date.now())
    }, 1000)
    return () => window.clearInterval(interval)
  }, [isInProgress, isGpsStale])

  if (!trip) {
    return (
      <section className="tg-card">
        <div className="tg-empty" style={{ padding: '28px 20px' }}>
          <div className="tg-empty-icon"><Activity size={22} /></div>
          <div className="tg-empty-title">No journey selected</div>
          <div className="tg-empty-text">
            Select a device and journey or start a new journey to view route details and live distance.
          </div>
        </div>
      </section>
    )
  }

  // Determine which "end time" to use for duration calculation
  let effectiveEndTime: string | undefined = trip.end_time ?? undefined
  if (isInProgress && frozenEndTime) {
    effectiveEndTime = frozenEndTime.toISOString()
  }

  const durationStr = formatDuration(trip.start_time, effectiveEndTime, nowMs)
  const distanceKm = trip.total_distance_km ?? 0
  const distanceDisplay = distanceKm >= 1
    ? `${distanceKm.toFixed(2)} km`
    : `${Math.round(distanceKm * 1000)} m`
  const routeDiagnostics = trip.route_diagnostics

  const effectiveSpeed = currentSpeed ?? currentLocation?.speed_kmh ?? trip.current_location?.speed_kmh
  const effectiveHeading = currentHeading ?? currentLocation?.heading ?? trip.current_location?.heading
  const effectiveBattery = batteryPct ?? currentLocation?.battery_pct
  const activePosition = currentLocation ?? trip.current_location
  const activePositionLabel = hasGpsFix && !isGpsStale
    ? 'Current Live Position'
    : activePosition
      ? 'Last Known Position'
      : 'Waiting for GPS Fix'

  const latestTimeStr = latestGpsTime
    ? typeof latestGpsTime === 'string'
      ? formatDateTime(latestGpsTime)
      : latestGpsTime.toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' })
    : trip.current_location?.timestamp
    ? formatDateTime(trip.current_location.timestamp)
    : 'Waiting for fix'

  const relativeTimeStr = getRelativeTimeAgo(latestGpsTime ?? trip.current_location?.timestamp, nowMs)

  const statusLower = String(trip.status || '').toLowerCase()
  const acceptedFixes = routeDiagnostics?.acceptedFixes ?? trip.point_count ?? trip.route_points?.length ?? 0

  return (
    <section className={`tg-card ts-card${isInProgress ? ' is-live' : ''}`} aria-label="Journey summary">
      {/* Top Status Header */}
      <header className="tg-card-header">
        <div className="ts-head-title">
          <span className="ts-head-icon" aria-hidden="true"><Activity size={18} /></span>
          <div style={{ minWidth: 0 }}>
            <h2 className="tg-card-title">
              Journey summary
              {trip.wearer_name ? ` — ${trip.wearer_name}` : ` — Device ${trip.device_id}`}
            </h2>
            <p className="tg-card-subtitle" style={{ fontFamily: 'var(--tg-font-mono)' }}>
              Journey ID: {trip.id}
            </p>
          </div>
        </div>

        <div className="ts-badges">
          {/* Status */}
          {isInProgress ? (
            <span className="tg-status tg-status--info">Active</span>
          ) : statusLower === 'interrupted' ? (
            <span className="tg-status tg-status--warning">Interrupted</span>
          ) : (
            <span className="tg-status tg-status--success">Completed</span>
          )}

          {/* GPS Freshness / Stale Indicator */}
          {isInProgress && (
            isGpsStale ? (
              <Tooltip title="No GPS fix received in the past 15 minutes">
                <span className="tg-status tg-status--warning">Stale GPS ({relativeTimeStr})</span>
              </Tooltip>
            ) : hasGpsFix ? (
              <span className="tg-status tg-status--online">GPS live ({relativeTimeStr})</span>
            ) : (
              <span className="tg-status tg-status--neutral">No GPS fix</span>
            )
          )}

          {/* Battery Indicator */}
          {effectiveBattery != null && (
            <span className="ts-meta-badge" title="Battery">
              <Battery size={13} color={effectiveBattery <= 20 ? '#d92d20' : '#0f9f6e'} />
              {effectiveBattery}%
            </span>
          )}

          {/* Speed Indicator */}
          {effectiveSpeed != null && effectiveSpeed > 0 && (
            <span className="ts-meta-badge" title="Speed">
              <Gauge size={13} />
              {effectiveSpeed} km/h
            </span>
          )}

          {/* Heading Indicator */}
          {effectiveHeading != null && effectiveHeading >= 0 && (
            <span className="ts-meta-badge" title="Heading">
              <Navigation size={13} style={{ transform: `rotate(${effectiveHeading}deg)` }} />
              {Math.round(effectiveHeading)}° {getCompassDirection(effectiveHeading)}
            </span>
          )}

          {/* Point Count */}
          <span className="ts-meta-badge">{acceptedFixes} accepted fixes</span>
        </div>
      </header>

      <div className="ts-stats">
        {/* 1. TOTAL DISTANCE TRAVELLED */}
        <div className="ts-stat">
          <span className="ts-stat-label"><Navigation size={14} color="#2563eb" />Total travelled distance</span>
          <span className="ts-stat-value">
            {routeDiagnostics?.distanceEstimated ? `~${distanceDisplay}` : distanceDisplay}
          </span>
          <span className="ts-stat-caption">
            {routeDiagnostics?.distanceEstimated
              ? 'Estimated from accepted GPS segments; gaps excluded'
              : 'Consecutive accepted GPS fixes'}
          </span>
        </div>

        {/* 2. DURATION */}
        <div className="ts-stat">
          <span className="ts-stat-label"><Clock size={14} />Travel duration</span>
          <span className="ts-stat-value">{durationStr}</span>
          <span className="ts-stat-caption">
            {isInProgress
              ? (isGpsStale ? 'Paused (device offline/stale)' : 'Live journey elapsed time')
              : 'Total journey duration'}
          </span>
        </div>

        {/* 3. START LOCATION & TIME */}
        <div className="ts-stat">
          <span className="ts-stat-label"><span className="ts-stat-marker" style={{ background: '#0f9f6e' }} />Start location</span>
          <span className="ts-stat-value ts-stat-value--coords">
            {formatCoords(trip.start_location?.latitude, trip.start_location?.longitude)}
          </span>
          <span className="ts-stat-caption">{formatDateTime(trip.start_time)}</span>
        </div>

        {/* 4. CURRENT POSITION / END LOCATION */}
        <div className="ts-stat">
          <span className="ts-stat-label">
            <span
              className="ts-stat-marker"
              style={{ background: isInProgress ? (isGpsStale || !hasGpsFix ? '#8492a6' : '#0b7fc7') : '#d92d20' }}
            />
            {isInProgress ? activePositionLabel : 'End location'}
          </span>
          <span className="ts-stat-value ts-stat-value--coords">
            {isInProgress
              ? formatCoords(
                  activePosition?.latitude,
                  activePosition?.longitude
                )
              : formatCoords(trip.end_location?.latitude, trip.end_location?.longitude)}
          </span>
          <span className="ts-stat-caption">
            {isInProgress
              ? `${isGpsStale || !hasGpsFix ? 'Last update' : 'Updated'}: ${latestTimeStr} (${relativeTimeStr})`
              : formatDateTime(trip.end_time)}
          </span>
        </div>
      </div>

      {routeDiagnostics && (
        <div className="ts-diagnostics">
          <span><strong>{routeDiagnostics.rejectedOutliers}</strong> rejected outliers</span>
          <span><strong>{routeDiagnostics.gpsGaps}</strong> GPS gaps</span>
          <span><strong>{routeDiagnostics.duplicateFixes}</strong> duplicate fixes</span>
        </div>
      )}
    </section>
  )
}