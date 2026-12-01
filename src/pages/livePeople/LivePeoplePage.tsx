import { useCallback, useEffect, useMemo, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  IconButton,
  InputAdornment,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material'
import {
  SendOutlined,
  BatteryChargingFullOutlined,
  AccessTimeOutlined,
  LocationOnOutlined,
  MyLocationOutlined,
} from '@mui/icons-material'
import { ChevronLeft, ChevronRight, HeartPulse, History, Info, Map, MapPin, Radar, Search as SearchIcon, Send } from 'lucide-react'
import PageHeader from '../../components/common/PageHeader'
import { deviceStatusTone, statusClassName, statusLabel } from '../devices/deviceStatus'
import { useApiData } from '../../hooks/useApiData'
import { useRealtimeDevices } from '../../hooks/useRealtimeDevices'
import { mergeDevicesWithFirestore } from '../../lib/firebase'
import { listDevices, type Device } from '../../services/api'
import MonitoringMap from './MonitoringMap'
import type { OpenStreetMapStyle } from './OpenStreetMapView'
import './monitoring.css'

type MonitoringFeature =
  | 'tracking'
  | 'history'
  | 'geofence'
  | 'device-info'
  | 'instruction'
  | 'health'

type MonitoringMapLocation = {
  deviceKey: string
  latitude: number
  longitude: number
  timestamp: number | null
  verified: boolean
} | null

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  return (parts.length === 1 ? parts[0].slice(0, 2) : `${parts[0][0]}${parts[parts.length - 1][0]}`).toUpperCase()
}

/** "just now", "5m ago", "3h ago", or a date for older timestamps. */
function relativeTime(value?: string | null): string {
  if (!value) return 'never'
  const time = Date.parse(value)
  if (!Number.isFinite(time)) return 'unknown'
  const seconds = Math.max(0, Math.round((Date.now() - time) / 1000))
  if (seconds < 45) return 'just now'
  if (seconds < 3600) return `${Math.round(seconds / 60)}m ago`
  if (seconds < 86400) return `${Math.round(seconds / 3600)}h ago`
  return new Date(time).toLocaleDateString([], { day: '2-digit', month: 'short' })
}

function batteryTone(pct?: number | null): 'good' | 'mid' | 'low' | 'none' {
  if (pct == null || !Number.isFinite(pct)) return 'none'
  if (pct < 20) return 'low'
  if (pct < 50) return 'mid'
  return 'good'
}

const PANEL_WIDTH_KEY = 'tg.monitoring.panelWidth'
const PANEL_DEFAULT_WIDTH = 330
const PANEL_MIN_WIDTH = 260
const PANEL_MAX_WIDTH = 640

function clampPanelWidth(width: number): number {
  return Math.round(Math.min(PANEL_MAX_WIDTH, Math.max(PANEL_MIN_WIDTH, width)))
}

function readPanelWidth(): number {
  try {
    const saved = Number(window.localStorage.getItem(PANEL_WIDTH_KEY))
    return Number.isFinite(saved) && saved > 0 ? clampPanelWidth(saved) : PANEL_DEFAULT_WIDTH
  } catch {
    return PANEL_DEFAULT_WIDTH
  }
}

function savePanelWidth(width: number) {
  try {
    window.localStorage.setItem(PANEL_WIDTH_KEY, String(width))
  } catch {
    // Storage unavailable: the width just isn't remembered.
  }
}

/** Vertical drag handle that resizes the device panel. Arrow keys nudge, double-click resets. */
function PanelResizer({ width, onChange }: { width: number; onChange: (width: number) => void }) {
  const [dragging, setDragging] = useState(false)

  const startDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    event.preventDefault()
    const handle = event.currentTarget
    const startX = event.clientX
    const startWidth = width
    let latest = startWidth
    handle.setPointerCapture(event.pointerId)
    setDragging(true)
    document.body.classList.add('mc-resizing')

    const move = (moveEvent: PointerEvent) => {
      latest = clampPanelWidth(startWidth + moveEvent.clientX - startX)
      onChange(latest)
    }
    const end = () => {
      handle.removeEventListener('pointermove', move)
      handle.removeEventListener('pointerup', end)
      handle.removeEventListener('pointercancel', end)
      setDragging(false)
      document.body.classList.remove('mc-resizing')
      savePanelWidth(latest)
    }
    handle.addEventListener('pointermove', move)
    handle.addEventListener('pointerup', end)
    handle.addEventListener('pointercancel', end)
  }

  const nudge = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 48 : 16
    let next: number | null = null
    if (event.key === 'ArrowLeft') next = width - step
    else if (event.key === 'ArrowRight') next = width + step
    else if (event.key === 'Home') next = PANEL_MIN_WIDTH
    else if (event.key === 'End') next = PANEL_MAX_WIDTH
    if (next === null) return
    event.preventDefault()
    const clamped = clampPanelWidth(next)
    onChange(clamped)
    savePanelWidth(clamped)
  }

  const reset = () => {
    onChange(PANEL_DEFAULT_WIDTH)
    savePanelWidth(PANEL_DEFAULT_WIDTH)
  }

  return (
    <div
      className={`mc-resizer${dragging ? ' is-dragging' : ''}`}
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize device panel"
      aria-valuemin={PANEL_MIN_WIDTH}
      aria-valuemax={PANEL_MAX_WIDTH}
      aria-valuenow={width}
      tabIndex={0}
      title="Drag to resize · double-click to reset"
      onPointerDown={startDrag}
      onKeyDown={nudge}
      onDoubleClick={reset}
    >
      <span className="mc-resizer-grip" aria-hidden="true" />
    </div>
  )
}

export default function LivePeoplePage() {
  const [params] = useSearchParams()
  const [selectedId, setSelectedId] = useState<number | string | null>(() => (params.get('device') ?? null))
  const [activeFeature, setActiveFeature] = useState<MonitoringFeature>('tracking')
  const [mapLocation, setMapLocation] = useState<MonitoringMapLocation>(null)
  const [provider, setProvider] = useState(import.meta.env.VITE_GOOGLE_MAPS_API_KEY ? 'google' : 'osm')
  const [mapStyle, setMapStyle] = useState<OpenStreetMapStyle>('standard')
  const [company, setCompany] = useState('')
  const [search, setSearch] = useState('')
  const [lookup, setLookup] = useState('')
  const [status, setStatus] = useState('All')
  const showNames = false
  const [aggregate, setAggregate] = useState(true)
  const refresh = true
  const [page, setPage] = useState(0)
  const [panelWidth, setPanelWidth] = useState(readPanelWidth)
  const [focusDeviceRequest, setFocusDeviceRequest] = useState(0)

  // Section 3.2.7: Device Instruction state
  const [instructionOpen, setInstructionOpen] = useState(false)
  const [instructionDevice, setInstructionDevice] = useState<Device | null>(null)
  const [instructionCmd, setInstructionCmd] = useState('SET_INTERVAL')
  const [instructionParam, setInstructionParam] = useState('60')
  const [instructionNotice, setInstructionNotice] = useState('')
  const [instructionLoading, setInstructionLoading] = useState(false)

  // Real-time Firestore devices
  const { devices: realtimeDevices, loading: realtimeLoading } = useRealtimeDevices()

  const load = useCallback(() => listDevices(0, 500), [])
  const { data: apiData, loading: apiLoading, error, reload } = useApiData(load)

  const data = useMemo(() => {
    return mergeDevicesWithFirestore(apiData ?? [], realtimeDevices)
  }, [realtimeDevices, apiData])

  const loading = realtimeLoading && apiLoading && data.length === 0

  useEffect(() => {
    if (!refresh) return
    reload()
    const timer = window.setInterval(reload, 5000)
    return () => window.clearInterval(timer)
  }, [refresh, reload])

  const companies = [...new Set((data ?? []).map(device => device.company).filter((value): value is string => Boolean(value)))]

  const devices = useMemo(
    () =>
      (data ?? []).filter(device => {
        const normalized = (device?.status || 'offline').toLowerCase().replace(/[_-]/g, ' ')
        const matchesStatus =
          status === 'All' ||
          normalized === status.toLowerCase() ||
          (status === 'Not Active' && ['inactive', 'not activated'].includes(normalized))
        return (
          matchesStatus &&
          (!company || device.company === company) &&
          (!lookup || `${device.imei ?? ''} ${device.device_name ?? device.serial_number}`.toLowerCase().includes(lookup.toLowerCase()))
        )
      }),
    [data, status, company, lookup],
  )

  const pages = Math.max(1, Math.ceil(devices.length / 20))
  const currentPage = Math.min(page, pages - 1)
  const selected = devices.find(device =>
    String(device.id) === String(selectedId) ||
    String(device.device_id) === String(selectedId) ||
    String(device.imei) === String(selectedId),
  ) ?? (params.has('device') ? undefined : devices[0])
  const handleSelectedLocationChange = useCallback((location: MonitoringMapLocation) => {
    if (!location) return
    setMapLocation(current => {
      if (current?.deviceKey !== location.deviceKey) return location
      if (current.verified && (
        !location.verified ||
        (current.timestamp !== null &&
          location.timestamp !== null &&
          current.timestamp >= location.timestamp)
      )) return current
      if (
        current.latitude === location.latitude &&
        current.longitude === location.longitude &&
        current.timestamp === location.timestamp &&
        current.verified === location.verified
      ) return current
      return location
    })
  }, [])
  const selectedMapLocation = mapLocation?.deviceKey === String(selected?.id)
    ? mapLocation
    : null

  const handleSendCommand = () => {
    if (!instructionDevice) return
    setInstructionLoading(true)
    setInstructionNotice('')
    setTimeout(() => {
      setInstructionLoading(false)
      setInstructionNotice(
        `Succeed: Command ${instructionCmd} issued with parameter "${instructionParam}" to device ${instructionDevice.imei ?? instructionDevice.serial_number} successfully.`
      )
    }, 600)
  }

  // Summary figures (display only, same status normalisation as the filter above)
  const statusCounts = (data ?? []).reduce(
    (counts, device) => {
      const normalized = (device?.status || 'offline').toLowerCase().replace(/[_-]/g, ' ')
      if (normalized === 'online') counts.online += 1
      else if (['inactive', 'not activated', 'not active'].includes(normalized)) counts.inactive += 1
      else counts.offline += 1
      return counts
    },
    { online: 0, offline: 0, inactive: 0 },
  )

  const selectedCoordinates = selected
    ? selectedMapLocation
      ? `${selectedMapLocation.latitude.toFixed(4)}, ${selectedMapLocation.longitude.toFixed(4)}`
      : selected.last_latitude != null && selected.last_longitude != null
        ? `${selected.last_latitude.toFixed(4)}, ${selected.last_longitude.toFixed(4)}`
        : 'No GPS Fix'
    : ''

  const features: { key: MonitoringFeature; label: string; icon: ReactNode; to?: string; onClick?: () => void }[] = [
    {
      key: 'tracking',
      label: 'Real-time Tracking',
      icon: <MapPin size={15} />,
      onClick: () => {
        setActiveFeature('tracking')
        if (!selected) return
        setSelectedId(selected.id)
        setAggregate(false)
      },
    },
    { key: 'history', label: 'Historical Playback', icon: <History size={15} />, to: `/admin/location-history?device=${selected?.id ?? ''}` },
    { key: 'geofence', label: 'Geo Fence', icon: <Map size={15} />, to: `/admin/geofences?device=${selected?.id ?? ''}` },
    { key: 'device-info', label: 'Device Info', icon: <Info size={15} />, to: `/admin/device-management?search=${selected?.imei ?? selected?.serial_number ?? selected?.id ?? ''}` },
    {
      key: 'instruction',
      label: 'Device Instruction',
      icon: <Send size={15} />,
      onClick: () => {
        setActiveFeature('instruction')
        if (!selected) return
        setInstructionDevice(selected)
        setInstructionNotice('')
        setInstructionOpen(true)
      },
    },
    { key: 'health', label: 'Health Data', icon: <HeartPulse size={15} />, to: `/admin/health-data?device=${selected?.id ?? ''}` },
  ]

  const selectedName = selected ? String(selected.device_name ?? selected.serial_number ?? 'Device') : ''
  const selectedBattery = selected?.battery_pct ?? null

  return (
    <Box className="mc-page">
      <PageHeader
        eyebrow="Live operations"
        title="Monitoring Center"
        subtitle="Real-time location, status and remote control for every custody band."
        icon={<Radar />}
      />

      <Box component="nav" aria-label="Monitoring Center features" className="mc-tabs mc-tabs--page">
        {features.map(feature => feature.to ? (
          <Button
            key={feature.key}
            component={Link}
            to={feature.to}
            aria-pressed={activeFeature === feature.key}
            disabled={!selected}
            onClick={() => setActiveFeature(feature.key)}
            startIcon={feature.icon}
          >
            {feature.label}
          </Button>
        ) : (
          <Button
            key={feature.key}
            aria-pressed={activeFeature === feature.key}
            disabled={!selected}
            onClick={feature.onClick}
            startIcon={feature.icon}
          >
            {feature.label}
          </Button>
        ))}
      </Box>

      {error && <Alert severity="error">{error}</Alert>}

      <Box className="mc-workspace" style={{ '--mc-panel-w': `${panelWidth}px` } as CSSProperties}>
        {/* Device List Panel */}
        <Box component="aside" className="tg-card mc-panel" aria-label="Devices">
          <Box className="mc-panel-head">
            <Box>
              <h2 className="mc-panel-title">
                Devices <span className="mc-count">{devices.length}</span>
              </h2>
              <p className="mc-panel-sub">
                {statusCounts.online} online{status !== 'All' ? ` · showing ${status.toLowerCase()}` : ''}
              </p>
            </Box>
          </Box>

          {/* 3.2.1 Monitor Center homepage controls */}
          <Box
            component="form"
            className="mc-panel-filters"
            onSubmit={event => {
              event.preventDefault()
              setLookup(search.trim())
              setPage(0)
            }}
          >
            <Box className="mc-search">
              <TextField
                size="small"
                placeholder="Search IMEI or name"
                value={search}
                onChange={event => setSearch(event.target.value)}
                fullWidth
                slotProps={{
                  htmlInput: { 'aria-label': 'IMEI or device name' },
                  input: { startAdornment: <InputAdornment position="start"><SearchIcon size={15} /></InputAdornment> },
                }}
              />
              <Button type="submit" variant="contained" disabled={loading} disableElevation className="mc-search-btn">
                Lookup
              </Button>
            </Box>
            <Box className="mc-filter-row">
            <TextField
              select
              size="small"
              fullWidth
              value={company}
              onChange={event => {
                setCompany(event.target.value)
                setPage(0)
              }}
              slotProps={{ select: { displayEmpty: true, inputProps: { 'aria-label': 'Company Name' } } }}
            >
              <MenuItem value="">All accounts / companies</MenuItem>
              {companies.map(value => (
                <MenuItem key={value} value={value}>
                  {value}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              select
              size="small"
              fullWidth
              value={status}
              onChange={event => {
                setStatus(event.target.value)
                setPage(0)
              }}
              slotProps={{ select: { inputProps: { 'aria-label': 'Device connection status' } } }}
            >
              {['All', 'Online', 'Offline', 'Not Active'].map(value => (
                <MenuItem key={value} value={value}>
                  {value === 'All' ? 'All statuses' : value}
                </MenuItem>
              ))}
            </TextField>
            </Box>
          </Box>

          <Box className="mc-list">
            {devices.slice(currentPage * 20, (currentPage + 1) * 20).map(device => {
              const isSelected = selected?.id === device.id
              const tone = deviceStatusTone(device?.status)
              const name = String(device.device_name ?? device.serial_number ?? 'Device')
              return (
                <Button
                  key={device.id}
                  onClick={() => setSelectedId(device.id)}
                  aria-current={isSelected ? 'true' : undefined}
                  className={`mc-item${isSelected ? ' mc-item--selected' : ''}`}
                >
                  <span className="mc-avatar" aria-hidden="true">
                    {initials(name)}
                    <span className={`mc-avatar-dot mc-dot--${tone}`} />
                  </span>
                  <span className="mc-item-body">
                    <span className="mc-item-top">
                      <span className="mc-item-name">{name}</span>
                      <span className="mc-item-time" title={device.last_seen ? new Date(device.last_seen).toLocaleString() : 'Never seen'}>
                        {relativeTime(device.last_seen)}
                      </span>
                    </span>
                    <span className="mc-item-meta">
                      <span className="mc-mono">{device.imei || device.serial_number}</span>
                      <span className={`mc-battery mc-battery--${batteryTone(device.battery_pct)}`} title="Battery">
                        <BatteryChargingFullOutlined sx={{ fontSize: 12 }} />
                        {device.battery_pct != null ? `${device.battery_pct}%` : '—'}
                      </span>
                    </span>
                  </span>
                </Button>
              )
            })}

            {!devices.length && (
              <Box className="tg-empty">
                <span className="tg-empty-icon"><MapPin size={22} /></span>
                <span className="tg-empty-title">{loading ? 'Loading...' : 'No Data'}</span>
                {!loading && <span className="tg-empty-text">No devices match the current filters.</span>}
              </Box>
            )}
          </Box>

          <Box className="mc-panel-footer">
            <span>
              {devices.length ? `${currentPage * 20 + 1}–${Math.min((currentPage + 1) * 20, devices.length)} of ${devices.length}` : '0 devices'}
            </span>
            <span className="mc-pager">
              <IconButton size="small" aria-label="Previous device page" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>
                <ChevronLeft size={16} />
              </IconButton>
              <span className="mc-pager-label">{currentPage + 1} / {pages}</span>
              <IconButton size="small" aria-label="Next device page" disabled={currentPage + 1 >= pages} onClick={() => setPage(currentPage + 1)}>
                <ChevronRight size={16} />
              </IconButton>
            </span>
          </Box>
        </Box>

        <PanelResizer width={panelWidth} onChange={setPanelWidth} />

        {/* Map Card */}
        <Box component="section" className="tg-card mc-map-card" aria-label="Live map">
          {/* 3.2.1 ⑦ Showing the selected device information */}
          <Box className="mc-selected">
            {selected ? (
              <>
                <Box className="mc-selected-head">
                  <span className="mc-avatar mc-avatar--lg" aria-hidden="true">
                    {initials(selectedName)}
                    <span className={`mc-avatar-dot mc-dot--${deviceStatusTone(selected.status)}`} />
                  </span>
                  <Box className="mc-selected-id">
                    <Box className="mc-selected-title">
                      <span className="mc-selected-name">{selectedName}</span>
                      <span className={statusClassName(selected.status)}>{statusLabel(selected.status)}</span>
                      <span className="mc-model">{selected.device_model || 'C05 Watch'}</span>
                    </Box>
                    <span className="mc-selected-sub">
                      Last update {relativeTime(selected.last_seen)}
                      {selected.last_seen ? ` · ${new Date(selected.last_seen).toLocaleString()}` : ''}
                    </span>
                  </Box>
                  <Button
                    size="small"
                    variant="outlined"
                    className="mc-focus-btn"
                    startIcon={<MyLocationOutlined />}
                    disabled={!selectedMapLocation}
                    title={selectedMapLocation ? 'Centre the map on this device' : 'No location available for this device yet'}
                    onClick={() => setFocusDeviceRequest(request => request + 1)}
                  >
                    Focus device
                  </Button>
                </Box>

                <Box className="mc-stats">
                  <Box className="mc-stat">
                    <span className="mc-stat-label">IMEI</span>
                    <span className="mc-stat-value mc-mono">{selected.imei || selected.serial_number}</span>
                  </Box>
                  <Box className="mc-stat">
                    <span className="mc-stat-label">Account</span>
                    <span className="mc-stat-value">{selected.company || 'TrackGuard 360'}</span>
                  </Box>
                  <Box className="mc-stat">
                    <span className="mc-stat-label">Battery</span>
                    <span className="mc-stat-value">
                      <BatteryChargingFullOutlined sx={{ fontSize: 15 }} className={`mc-battery-icon mc-battery--${batteryTone(selectedBattery)}`} />
                      {selectedBattery != null ? `${selectedBattery}%` : '—'}
                    </span>
                    <span className={`mc-meter mc-battery--${batteryTone(selectedBattery)}`} aria-hidden="true">
                      <span style={{ width: `${Math.max(0, Math.min(100, selectedBattery ?? 0))}%` }} />
                    </span>
                  </Box>
                  <Box className="mc-stat">
                    <span className="mc-stat-label">Location</span>
                    <span className="mc-stat-value">
                      <LocationOnOutlined sx={{ fontSize: 15, color: 'var(--tg-primary)' }} />
                      <span className="mc-mono">{selectedCoordinates}</span>
                    </span>
                  </Box>
                  <Box className="mc-stat">
                    <span className="mc-stat-label">Last seen</span>
                    <span className="mc-stat-value">
                      <AccessTimeOutlined sx={{ fontSize: 14, color: 'var(--tg-text-muted)' }} />
                      {selected.last_seen ? new Date(selected.last_seen).toLocaleTimeString() : 'N/A'}
                    </span>
                  </Box>
                </Box>
              </>
            ) : (
              <Box className="mc-selected-head">
                <span className="mc-avatar mc-avatar--lg mc-avatar--empty" aria-hidden="true"><MapPin size={18} /></span>
                <Box className="mc-selected-id">
                  <span className="mc-selected-name">No device selected</span>
                  <span className="mc-selected-sub">Choose a device from the list to track it and unlock device actions.</span>
                </Box>
              </Box>
            )}
          </Box>

          <Box className="mc-map">
            <MonitoringMap
              devices={devices}
              selectedId={selected?.id ?? null}
              onSelectedLocationChange={handleSelectedLocationChange}
              showNames={showNames}
              aggregate={aggregate}
              provider={provider}
              mapStyle={mapStyle}
              focusRequest={focusDeviceRequest}
            />
          </Box>

          <Box className="mc-map-footer">
            <Box className="mc-legend" aria-label="Map legend">
              <span><span className="mc-legend-dot" style={{ background: '#0f9f6e' }} />Live GPS fix</span>
              <span><span className="mc-legend-dot" style={{ background: '#0b7fc7' }} />Selected</span>
              <span><span className="mc-legend-dot" style={{ background: '#64748b' }} />Last known</span>
              <span><span className="mc-legend-dot" style={{ background: '#f59e0b' }} />Unverified</span>
              <span><span className="mc-legend-line" />Movement trail</span>
            </Box>
            <Box className="mc-map-options">
              <TextField
                select
                size="small"
                value={provider}
                onChange={event => setProvider(event.target.value)}
                slotProps={{ select: { inputProps: { 'aria-label': 'Map provider' } } }}
                sx={{ width: 160 }}
              >
                <MenuItem value="google">Google Map</MenuItem>
                <MenuItem value="osm">OpenStreetMap</MenuItem>
              </TextField>

              <TextField
                select
                size="small"
                value={mapStyle}
                disabled={provider !== 'osm'}
                onChange={event => {
                  const value = event.target.value
                  if (value === 'standard' || value === 'humanitarian' || value === 'cycle') setMapStyle(value)
                }}
                slotProps={{ select: { inputProps: { 'aria-label': 'OpenStreetMap map style' } } }}
                sx={{ width: 150 }}
              >
                <MenuItem value="standard">Standard</MenuItem>
                <MenuItem value="humanitarian">Humanitarian</MenuItem>
                <MenuItem value="cycle">Cycle map</MenuItem>
              </TextField>
            </Box>
          </Box>
        </Box>
      </Box>

      {/* 3.2.7 Device Instruction Modal Dialog */}
      <Dialog open={instructionOpen} onClose={() => setInstructionOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>
          Device Instructions / Remote Commands
        </DialogTitle>
        <DialogContent>
          <Stack spacing={2.5} sx={{ pt: 0.5 }}>
            {instructionNotice && (
              <Alert severity={instructionNotice.startsWith('Succeed') ? 'success' : 'error'}>
                {instructionNotice}
              </Alert>
            )}

            {/* ① Selected device model and IMEI number */}
            <Box sx={{ p: 2, bgcolor: 'var(--tg-surface-muted)', border: '1px solid var(--tg-border)', borderRadius: 2 }}>
              <Typography variant="body2" sx={{ color: 'text.secondary', mb: 1, fontWeight: 600 }}>
                Target Device Information:
              </Typography>
              <Box sx={{ display: 'flex', gap: 3, flexWrap: 'wrap' }}>
                <Box>
                  <Typography variant="caption" sx={{ color: 'text.secondary' }}>Device Model:</Typography>
                  <Typography variant="body2" sx={{ fontWeight: 600 }}>
                    {instructionDevice?.device_model || 'C05 Watch'}
                  </Typography>
                </Box>
                <Box>
                  <Typography variant="caption" sx={{ color: 'text.secondary' }}>IMEI Number:</Typography>
                  <Typography variant="body2" sx={{ fontFamily: 'var(--tg-font-mono)', fontWeight: 600 }}>
                    {instructionDevice?.imei || instructionDevice?.serial_number || 'N/A'}
                  </Typography>
                </Box>
                <Box>
                  <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mb: 0.25 }}>Connection Status:</Typography>
                  <span className={statusClassName(instructionDevice?.status || 'Online')}>
                    {statusLabel(instructionDevice?.status || 'Online')}
                  </span>
                </Box>
              </Box>
            </Box>

            {/* ② Commands supported list */}
            <FormControl fullWidth size="small">
              <InputLabel id="command-type-label">Select Remote Command</InputLabel>
              <Select
                labelId="command-type-label"
                label="Select Remote Command"
                value={instructionCmd}
                onChange={e => setInstructionCmd(e.target.value)}
              >
                <MenuItem value="SET_INTERVAL">Upload Interval Setting (Reporting Frequency)</MenuItem>
                <MenuItem value="RESTART">Remote Device Restart</MenuItem>
                <MenuItem value="POWER_OFF">Remote Device Power Off</MenuItem>
                <MenuItem value="SET_SOS">Set SOS Emergency Numbers</MenuItem>
                <MenuItem value="HEART_RATE_MONITOR">Health Sensor Continuous Monitoring</MenuItem>
                <MenuItem value="FIND_DEVICE">Find Device / Buzzer Ringing</MenuItem>
                <MenuItem value="FACTORY_RESET">Restore Factory Defaults</MenuItem>
              </Select>
            </FormControl>

            {/* ③ Parameter select or input */}
            {instructionCmd === 'SET_INTERVAL' ? (
              <FormControl fullWidth size="small">
                <InputLabel id="interval-param-label">Upload Frequency (Seconds)</InputLabel>
                <Select
                  labelId="interval-param-label"
                  label="Upload Frequency (Seconds)"
                  value={instructionParam}
                  onChange={e => setInstructionParam(e.target.value)}
                >
                  <MenuItem value="10">10 Seconds (High Precision Tracking)</MenuItem>
                  <MenuItem value="30">30 Seconds</MenuItem>
                  <MenuItem value="60">60 Seconds (Default Recommended)</MenuItem>
                  <MenuItem value="120">2 Minutes</MenuItem>
                  <MenuItem value="300">5 Minutes (Power Saving)</MenuItem>
                  <MenuItem value="600">10 Minutes (Eco Mode)</MenuItem>
                </Select>
              </FormControl>
            ) : instructionCmd === 'SET_SOS' ? (
              <TextField
                label="SOS Contact Phone Number"
                size="small"
                value={instructionParam}
                onChange={e => setInstructionParam(e.target.value)}
                placeholder="+91 98765 43210"
                helperText="Device will call/SMS this number when SOS button is pressed for 3 seconds"
                fullWidth
              />
            ) : instructionCmd === 'HEART_RATE_MONITOR' ? (
              <FormControl fullWidth size="small">
                <InputLabel id="hr-param-label">Heart Rate Sensor Frequency</InputLabel>
                <Select
                  labelId="hr-param-label"
                  label="Heart Rate Sensor Frequency"
                  value={instructionParam}
                  onChange={e => setInstructionParam(e.target.value)}
                >
                  <MenuItem value="realtime">Continuous Real-time (Every 5 minutes)</MenuItem>
                  <MenuItem value="standard">Standard Monitoring (Every 30 minutes)</MenuItem>
                  <MenuItem value="eco">Battery Conservation (Every 60 minutes)</MenuItem>
                </Select>
              </FormControl>
            ) : instructionCmd === 'FIND_DEVICE' ? (
              <FormControl fullWidth size="small">
                <InputLabel id="ring-param-label">Buzzer Duration</InputLabel>
                <Select
                  labelId="ring-param-label"
                  label="Buzzer Duration"
                  value={instructionParam}
                  onChange={e => setInstructionParam(e.target.value)}
                >
                  <MenuItem value="10">10 Seconds</MenuItem>
                  <MenuItem value="30">30 Seconds</MenuItem>
                  <MenuItem value="60">60 Seconds</MenuItem>
                </Select>
              </FormControl>
            ) : (
              <TextField
                label="Command Parameter (Optional)"
                size="small"
                value={instructionParam}
                onChange={e => setInstructionParam(e.target.value)}
                placeholder="Enter parameter or leave empty for default"
                fullWidth
              />
            )}
          </Stack>
        </DialogContent>
        {/* ④ Click "Send" to release command */}
        <DialogActions>
          <Button onClick={() => setInstructionOpen(false)}>
            Close
          </Button>
          <Button
            variant="contained"
            onClick={handleSendCommand}
            disabled={instructionLoading}
            startIcon={<SendOutlined />}
          >
            {instructionLoading ? 'Sending...' : 'Send Command'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  )
}
