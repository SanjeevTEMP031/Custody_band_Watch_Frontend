import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Alert as MuiAlert, CircularProgress } from '@mui/material'
import {
  Smartphone,
  Wifi,
  WifiOff,
  AlertTriangle,
  Search,
  MapPin,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  Volume2,
  VolumeX,
  ExternalLink,
  Radio,
} from 'lucide-react'
import { isDeviceOnline } from '../../utils/deviceOnline'
import {
  getAccessToken,
  listAlerts,
  listDevices,
  resolveAlert,
  type ApiAlert,
} from '../../services/api'
import { useApiData } from '../../hooks/useApiData'
import { useRealtimeDevices } from '../../hooks/useRealtimeDevices'
import { mergeDevicesWithFirestore } from '../../lib/firebase'
import {
  enableAlertAudio,
  setAlertAudioEnabled,
  subscribeToAlertAudioSetting,
} from '../../utils/alertSounds'
import AlertLocationDialog from './AlertLocationDialog'
import DashboardLiveMap from './DashboardLiveMap'
import './dashboard.css'

function formatDate(value: string) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString()
}

/** Time only for today's alerts, otherwise a short date and time. */
function formatAlertTime(value: string) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  const sameDay = date.toDateString() === new Date().toDateString()
  return sameDay
    ? date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })
    : date.toLocaleString([], { day: '2-digit', month: 'short', hour: 'numeric', minute: '2-digit' })
}

type SeverityBucket = 'critical' | 'high' | 'medium' | 'info'

function severityBucket(severity?: string | null): SeverityBucket {
  const value = (severity || '').toLowerCase()
  if (value === 'critical') return 'critical'
  if (value === 'high') return 'high'
  if (value === 'info' || value === 'low') return 'info'
  return 'medium'
}

const SEVERITY_LABELS: Record<SeverityBucket, string> = {
  critical: 'Critical',
  high: 'High',
  medium: 'Medium',
  info: 'Info',
}

export default function DashboardPage() {
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedAlert, setSelectedAlert] = useState<ApiAlert | null>(null)
  const [selectedMapDeviceId, setSelectedMapDeviceId] = useState<number | string | null>(null)
  const [actionError, setActionError] = useState('')
  const [busyAlerts, setBusyAlerts] = useState<(number | string)[]>([])
  const [sound, setSound] = useState(() => {
    try {
      return localStorage.getItem('purview-alarm-sound') === 'true'
    } catch {
      return false
    }
  })

  useEffect(() => subscribeToAlertAudioSetting(setSound), [])

  // Ctrl / Cmd + K jumps to the device search.
  const searchInputRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        searchInputRef.current?.focus()
        searchInputRef.current?.select()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  // Subscribe to real-time Firestore device updates
  const { devices: realtimeDevices, loading: realtimeLoading } = useRealtimeDevices()

  // Load alerts and fallback device data from backend API
  const loadDashboard = useCallback(async () => {
    const alertsPromise = getAccessToken()
      ? listAlerts(0, 500)
      : Promise.resolve([] as ApiAlert[])
    const [devices, alerts] = await Promise.all([
      listDevices(0, 500),
      alertsPromise,
    ])
    return { devices, alerts }
  }, [])

  const { data, loading: apiLoading, error, reload } = useApiData(loadDashboard)

  const devices = useMemo(() => {
    return mergeDevicesWithFirestore(data?.devices ?? [], realtimeDevices)
  }, [realtimeDevices, data])

  const loading = (realtimeLoading && apiLoading) && devices.length === 0
  const alerts = useMemo(
    () => [...(data?.alerts ?? [])].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    ),
    [data]
  )

  const onlineCount = useMemo(
    () => devices.filter(d => isDeviceOnline(d)).length,
    [devices]
  )
  const offlineCount = devices.length - onlineCount
  const onlinePct = devices.length ? Math.round((onlineCount / devices.length) * 100) : 0
  const offlinePct = devices.length ? (100 - onlinePct) : 0

  const unresolvedAlerts = useMemo(
    () => alerts.filter(a => (a?.status || '').toLowerCase() !== 'resolved'),
    [alerts]
  )

  // Multi-attribute search (by Device Name, IMEI, Person/Wearer Name)
  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return []
    return devices.filter(d => {
      const nameMatch = (d.device_name || '').toLowerCase().includes(q)
      const imeiMatch = (d.imei || '').toLowerCase().includes(q)
      const serialMatch = (d.serial_number || '').toLowerCase().includes(q)
      const personMatch = (
        d.custody_person_name ||
        d.wearer_name ||
        d.person_name ||
        ''
      ).toLowerCase().includes(q)
      return nameMatch || imeiMatch || serialMatch || personMatch
    })
  }, [devices, searchQuery])

  // Recent-alerts panel: severity filter chips (only buckets that have alerts are shown).
  const [alertFilter, setAlertFilter] = useState<'all' | SeverityBucket>('all')
  const severityFilters = useMemo(() => {
    const counts: Record<SeverityBucket, number> = { critical: 0, high: 0, medium: 0, info: 0 }
    alerts.forEach(alert => { counts[severityBucket(alert.severity)] += 1 })
    return [
      { key: 'all' as const, label: 'All', count: alerts.length },
      ...(Object.keys(counts) as SeverityBucket[])
        .filter(key => counts[key] > 0)
        .map(key => ({ key, label: SEVERITY_LABELS[key], count: counts[key] })),
    ]
  }, [alerts])
  const activeAlertFilter = severityFilters.some(filter => filter.key === alertFilter) ? alertFilter : 'all'
  const filteredAlerts = useMemo(
    () => activeAlertFilter === 'all'
      ? alerts
      : alerts.filter(alert => severityBucket(alert.severity) === activeAlertFilter),
    [alerts, activeAlertFilter],
  )

  // Alerts panel stays hidden until the user opens it from the toolbar.
  const [alertsCollapsed, setAlertsCollapsed] = useState(true)
  const alertGroups = useMemo(() => {
    const today = new Date()
    const yesterday = new Date(today)
    yesterday.setDate(today.getDate() - 1)
    const groups: { label: string; alerts: ApiAlert[] }[] = []
    filteredAlerts.slice(0, 30).forEach(alert => {
      const date = new Date(alert.created_at)
      const label = Number.isNaN(date.getTime())
        ? 'Earlier'
        : date.toDateString() === today.toDateString()
          ? 'Today'
          : date.toDateString() === yesterday.toDateString()
            ? 'Yesterday'
            : date.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })
      const last = groups[groups.length - 1]
      if (last && last.label === label) last.alerts.push(alert)
      else groups.push({ label, alerts: [alert] })
    })
    return groups
  }, [filteredAlerts])

  // Resolve alert handler
  const resolve = async (alert: ApiAlert) => {
    setActionError('')
    setBusyAlerts(curr => [...curr, alert.id])
    try {
      await resolveAlert(alert.id)
      reload()
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : 'Unable to clear this alert.')
    } finally {
      setBusyAlerts(curr => curr.filter(id => id !== alert.id))
    }
  }

  const getDeviceForAlert = (alert: ApiAlert) => {
    return devices.find(d =>
      String(d.id) === String(alert.device_id) ||
      d.serial_number === String(alert.device_id) ||
      d.imei === String(alert.device_id)
    )
  }

  return (
    <div className="enterprise-dashboard">
      {/* Global Alerts / Errors */}
      {error && <MuiAlert severity="error" sx={{ mb: 2.5, borderRadius: 2 }}>{error}</MuiAlert>}
      {actionError && (
        <MuiAlert severity="error" onClose={() => setActionError('')} sx={{ mb: 2.5, borderRadius: 2 }}>
          {actionError}
        </MuiAlert>
      )}


      {/* LIVE MAP STAGE: KPI tiles (top-left) + recent alerts panel (right) float over the map */}
      <DashboardLiveMap
        devices={devices}
        selectedDeviceId={selectedMapDeviceId}
        onSelectDevice={dev => setSelectedMapDeviceId(dev.id)}
        sidePanelCollapsed={alertsCollapsed}
        toolbarExtra={(
          <>
          <div className="dashboard-search-section dashboard-search-section--header dlm-search">
            <div className="search-card">
              <div className="search-input-wrapper">
                <Search size={14} className="search-icon" />
                <input
                  type="text"
                  placeholder="Search device..."
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  className="search-input"
                  aria-label="Search devices"
                  ref={searchInputRef}
                  onKeyDown={e => { if (e.key === 'Escape') setSearchQuery('') }}
                />
                {!searchQuery && <kbd className="search-kbd">Ctrl K</kbd>}
                {searchQuery && (
                  <button
                    type="button"
                    className="clear-search-btn"
                    onClick={() => setSearchQuery('')}
                  >
                    &times;
                  </button>
                )}
              </div>

              {/* Instant Search Results Dropdown/List */}
              {searchQuery.trim() !== '' && (
                <div className="search-results-panel">
                  <div className="search-results-header">
                    <span>Matching Devices ({searchResults.length})</span>
                    <span className="search-hint">Click a device to focus or track</span>
                  </div>
                  {searchResults.length > 0 ? (
                    <div className="search-results-list">
                      {searchResults.slice(0, 6).map(device => {
                        const isOnline = isDeviceOnline(device)
                        const rawPerson = device.custody_person_name || device.wearer_name || null
                        const person = rawPerson && !String(rawPerson).toLowerCase().includes('demo') ? rawPerson : null
                        const rawDevName = device.device_name || 'Custody Band #' + device.id
                        const devName = String(rawDevName).toLowerCase().includes('demo') ? `Watch #${device.id}` : rawDevName
                        return (
                          <div key={device.id} className="search-result-item">
                            <div className="result-info">
                              <div className="result-title-row">
                                <strong>{devName}</strong>
                                <span className={'status-pill ' + (isOnline ? 'online' : 'offline')}>
                                  {isOnline ? 'Online' : 'Offline'}
                                </span>
                              </div>
                              <div className="result-meta-row">
                                <span>IMEI: {device.imei || 'N/A'}</span>
                                {person && <span>&bull; Person: {person}</span>}
                                <span>&bull; Battery: {device.battery_pct != null ? `${device.battery_pct}%` : '—'}</span>
                              </div>
                            </div>
                            <div className="result-actions">
                              {device.last_latitude && device.last_longitude && (
                                <button
                                  type="button"
                                  className="result-action-btn"
                                  onClick={() => {
                                    setSelectedMapDeviceId(device.id)
                                    window.scrollTo({ top: 380, behavior: 'smooth' })
                                  }}
                                >
                                  <MapPin size={14} />
                                  Map
                                </button>
                              )}
                              <Link
                                to={'/admin/monitoring-center?device=' + device.id}
                                className="result-action-btn primary"
                              >
                                <ExternalLink size={14} />
                                Monitor
                              </Link>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  ) : (
                    <div className="search-no-results">
                      No devices found matching &ldquo;{searchQuery}&rdquo;
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
          <Link to="/admin/geofence" className="dlm-pill-btn" title="Geofences &amp; routes">
            <MapPin size={14} />
            Geofences
          </Link>
          <Link to="/admin/monitoring-center" className="dlm-pill-btn dlm-pill-btn--primary" title="Open Monitoring Center">
            <Radio size={14} />
            Monitoring
          </Link>
          </>
        )}
        overlayTopLeft={(
          <div className="dash-kpis" aria-label="Fleet summary">
            <div className="dash-kpi">
              <span className="dash-kpi-icon total"><Smartphone size={18} /></span>
              <span className="dash-kpi-body">
                <span className="dash-kpi-label">Devices</span>
                <span className="dash-kpi-value">{loading ? <CircularProgress size={14} /> : devices.length}</span>
              </span>
            </div>
            <div className="dash-kpi">
              <span className="dash-kpi-icon online"><Wifi size={18} /></span>
              <span className="dash-kpi-body">
                <span className="dash-kpi-label">Online</span>
                <span className="dash-kpi-value">
                  {loading ? <CircularProgress size={14} /> : onlineCount}
                  {!loading && <small>{onlinePct}%</small>}
                </span>
              </span>
            </div>
            <div className="dash-kpi">
              <span className="dash-kpi-icon offline"><WifiOff size={18} /></span>
              <span className="dash-kpi-body">
                <span className="dash-kpi-label">Offline</span>
                <span className="dash-kpi-value">
                  {loading ? <CircularProgress size={14} /> : offlineCount}
                  {!loading && <small>{offlinePct}%</small>}
                </span>
              </span>
            </div>
            <div className={'dash-kpi' + (unresolvedAlerts.length > 0 ? ' is-alert' : '')}>
              <span className="dash-kpi-icon alerts"><AlertTriangle size={18} /></span>
              <span className="dash-kpi-body">
                <span className="dash-kpi-label">Active alerts</span>
                <span className="dash-kpi-value">
                  {loading ? <CircularProgress size={14} /> : unresolvedAlerts.length}
                  {!loading && <small>of {alerts.length}</small>}
                </span>
              </span>
            </div>
          </div>
        )}
        sidePanel={alertsCollapsed ? (
          <button
            type="button"
            className="dash-alerts-tab"
            onClick={() => setAlertsCollapsed(false)}
            title="Show recent alerts"
          >
            <ChevronLeft size={16} />
            <AlertTriangle size={16} />
            Alerts
            {unresolvedAlerts.length > 0 && <span>{unresolvedAlerts.length}</span>}
          </button>
        ) : (
          <section className="dash-alerts" aria-label="Recent alerts">
            <header className="dash-alerts-head">
              <h3>Recent Alerts</h3>
              <button
                type="button"
                className={'dash-head-btn' + (sound ? ' is-on' : '')}
                onClick={async () => {
                  const next = !sound
                  if (next) {
                    try {
                      await enableAlertAudio()
                    } catch (reason) {
                      setActionError(reason instanceof Error ? reason.message : 'Unable to enable browser audio.')
                      return
                    }
                  }
                  setSound(next)
                  try {
                    setAlertAudioEnabled(next)
                  } catch {
                    setActionError('Unable to save the alert audio preference in this browser.')
                  }
                }}
                title={sound ? 'Alarm sound on: click to mute' : 'Alarm sound off: click to enable'}
                aria-label={sound ? 'Mute alarm sound' : 'Enable alarm sound'}
                aria-pressed={sound}
              >
                {sound ? <Volume2 size={16} /> : <VolumeX size={16} />}
              </button>
              <button
                type="button"
                className="dash-head-btn"
                onClick={() => setAlertsCollapsed(true)}
                title="Hide panel"
                aria-label="Hide recent alerts panel"
              >
                <ChevronRight size={16} />
              </button>
            </header>

            <div className="dash-alerts-filters" aria-label="Filter alerts by severity">
              {severityFilters.map(filter => (
                <button
                  key={filter.key}
                  type="button"
                  aria-pressed={activeAlertFilter === filter.key}
                  className={'dash-filter-chip' + (activeAlertFilter === filter.key ? ' is-active' : '')}
                  onClick={() => setAlertFilter(filter.key)}
                >
                  {filter.label} {filter.count}
                </button>
              ))}
            </div>

            <div className="dash-alerts-list">
              {alertGroups.map(group => (
                <div key={group.label} className="dash-alert-group">
                  <div className="dash-alert-day">{group.label}</div>
                  {group.alerts.map(alert => {
                    const device = getDeviceForAlert(alert)
                    const imei = String(device?.imei || alert.imei || alert.device_id || '')
                    const deviceLabel = imei.length > 4 ? `Watch …${imei.slice(-4)}` : (device?.device_name || alert.device_name || 'Watch')
                    const isResolved = (alert?.status || '').toLowerCase() === 'resolved'
                    const isBusy = busyAlerts.includes(alert.id)
                    const tone = severityBucket(alert.severity)
                    const message = alert.message || alert.type || 'Alert trigger'
                    return (
                      <article key={alert.id} className={'dash-alert dash-alert--' + tone + (isResolved ? ' is-resolved' : '')}>
                        <span className="dash-alert-dot" aria-hidden="true" />
                        <div className="dash-alert-body">
                          <p className="dash-alert-msg" title={message}>{message}</p>
                          <div className="dash-alert-meta">
                            <strong>{(alert.severity || 'warning').toUpperCase()}</strong>
                            <span>·</span>
                            <time title={formatDate(alert.created_at)}>{formatAlertTime(alert.created_at)}</time>
                            <span>·</span>
                            <span title={imei}>{deviceLabel}</span>
                          </div>
                        </div>
                        <div className="dash-alert-actions">
                          <button
                            type="button"
                            className="dash-alert-icon-btn"
                            onClick={() => setSelectedAlert(alert)}
                            title="View alert location"
                            aria-label="View alert location"
                          >
                            <MapPin size={15} />
                          </button>
                          {!isResolved && (
                            <button
                              type="button"
                              className="dash-alert-icon-btn is-resolve"
                              onClick={() => void resolve(alert)}
                              disabled={isBusy}
                              title="Resolve alert"
                              aria-label="Resolve alert"
                            >
                              {isBusy ? <CircularProgress size={12} /> : <CheckCircle2 size={15} />}
                            </button>
                          )}
                        </div>
                      </article>
                    )
                  })}
                </div>
              ))}

              {!loading && filteredAlerts.length === 0 && (
                <div className="dash-alerts-empty">
                  <CheckCircle2 size={26} />
                  <strong>{alerts.length === 0 ? 'No security alerts' : 'No alerts in this filter'}</strong>
                  <span>All custody tracking perimeters and hardware are secure.</span>
                </div>
              )}
              {loading && (
                <div className="dash-alerts-empty"><CircularProgress size={18} /></div>
              )}
            </div>

            <Link to="/admin/alerts" className="dash-alerts-all">
              View all {alerts.length} alerts <ChevronRight size={15} />
            </Link>
          </section>
        )}
      />

      {/* Alert GPS Location Dialog */}
      <AlertLocationDialog
        alert={selectedAlert}
        device={selectedAlert ? getDeviceForAlert(selectedAlert) : undefined}
        open={selectedAlert !== null}
        onClose={() => setSelectedAlert(null)}
      />
    </div>
  )
}
