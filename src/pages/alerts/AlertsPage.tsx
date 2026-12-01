import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  Alert,
  Box,
  Button,
  IconButton,
  InputAdornment,
  MenuItem,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material'
import {
  CheckCircleOutlined,
  ChevronLeftOutlined,
  ChevronRightOutlined,
  ErrorOutlined,
  FenceOutlined,
  MapOutlined,
  NotificationsActiveOutlined,
  NotificationsNoneOutlined,
  PendingActionsOutlined,
  RefreshOutlined,
  SearchOutlined,
  WarningAmberOutlined,
} from '@mui/icons-material'
import ApiFeedback from '../../components/common/ApiFeedback'
import PageHeader from '../../components/common/PageHeader'
import { useApiData } from '../../hooks/useApiData'
import {
  acknowledgeAlert,
  acknowledgeGeofenceAlert,
  getGeofenceAlerts,
  listAlerts,
  resolveAlert,
  resolveGeofenceAlert,
} from '../../services/api'
import { alertStatusTone, humanize, monoSx, segmentedSx, severityTone } from './alertUi'
import { assetAlertTitle } from '../../utils/assetAlerts'
import { EmptyState, KpiGrid, KpiTile, SectionCard, StatusBadge, TableScroll } from './ui'

function formatDate(val?: string) {
  if (!val) return '—'
  const d = new Date(val)
  return Number.isNaN(d.getTime()) ? val : d.toLocaleString()
}

type StatusFilter = 'all' | 'open' | 'acknowledged' | 'resolved'

const ALERTS_PER_PAGE = 10

const pagerButtonSx = {
  width: 32,
  height: 32,
  border: '1px solid var(--tg-border)',
  color: 'var(--tg-text-muted)',
  '&:hover': { borderColor: 'var(--tg-primary)', color: 'var(--tg-primary)', bgcolor: 'transparent' },
  '&.Mui-disabled': { opacity: 0.45 },
}

const statusBucket = (status?: string | null): Exclude<StatusFilter, 'all'> => {
  const value = (status || 'NEW').toLowerCase()
  if (value === 'resolved') return 'resolved'
  if (value === 'acknowledged') return 'acknowledged'
  return 'open'
}

function AlertsPage() {
  const [searchParams] = useSearchParams()
  const geofenceOnly = searchParams.get('type') === 'geofence'
  const [actionError, setActionError] = useState('')
  const loadAlerts = useCallback(
    () => geofenceOnly ? getGeofenceAlerts({ skip: 0, limit: 500 }) : listAlerts(0, 500),
    [geofenceOnly],
  )
  const { data: alerts, loading, error, reload } = useApiData(loadAlerts)

  // View-only filters (client side; they never change what is fetched).
  const [search, setSearch] = useState('')
  const [severityFilter, setSeverityFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [page, setPage] = useState(0)

  const severities = useMemo(
    () => [...new Set((alerts ?? []).map(alert => (alert?.severity || 'high').toLowerCase()))],
    [alerts],
  )

  const counts = useMemo(() => {
    const list = alerts ?? []
    return {
      total: list.length,
      open: list.filter(alert => statusBucket(alert?.status) === 'open').length,
      acknowledged: list.filter(alert => statusBucket(alert?.status) === 'acknowledged').length,
      resolved: list.filter(alert => statusBucket(alert?.status) === 'resolved').length,
      critical: list.filter(alert => severityTone(alert?.severity || 'high') === 'danger').length,
    }
  }, [alerts])

  const visibleAlerts = useMemo(() => {
    const query = search.trim().toLowerCase()
    return (alerts ?? []).filter(alert => {
      if (severityFilter !== 'all' && (alert?.severity || 'high').toLowerCase() !== severityFilter) return false
      if (statusFilter !== 'all' && statusBucket(alert?.status) !== statusFilter) return false
      if (!query) return true
      return [
        alert.device_name,
        alert.device_id,
        alert.imei,
        alert.type,
        alert.alert_type,
        assetAlertTitle(alert.alert_type ?? alert.type),
        alert.message,
        alert.geofence_name,
      ].some(value => value != null && String(value).toLowerCase().includes(query))
    })
  }, [alerts, search, severityFilter, statusFilter])

  const pageCount = Math.max(1, Math.ceil(visibleAlerts.length / ALERTS_PER_PAGE))
  const currentPage = Math.min(page, pageCount - 1)
  const pageStart = currentPage * ALERTS_PER_PAGE
  const pageEnd = Math.min(pageStart + ALERTS_PER_PAGE, visibleAlerts.length)

  const filtersActive = Boolean(search.trim()) || severityFilter !== 'all' || statusFilter !== 'all'

  useEffect(() => {
    const refresh = () => reload()
    // Journey alerts (asset status, deviation, stopped) only matter on the full alert list.
    const refreshJourney = (event: Event) => {
      const detail = (event as CustomEvent<unknown>).detail as Record<string, unknown> | null
      if (!geofenceOnly && String(detail?.type ?? detail?.event_type ?? '').toUpperCase() !== 'JOURNEY_LIVE_UPDATE') reload()
    }
    window.addEventListener('trackguard:geofence-live-alert', refresh)
    window.addEventListener('trackguard:journey-live-alert', refreshJourney)
    window.addEventListener('trackguard:geofence-alert-refresh', refresh)
    window.addEventListener('trackguard:alert-socket', refresh)
    return () => {
      window.removeEventListener('trackguard:geofence-live-alert', refresh)
      window.removeEventListener('trackguard:journey-live-alert', refreshJourney)
      window.removeEventListener('trackguard:geofence-alert-refresh', refresh)
      window.removeEventListener('trackguard:alert-socket', refresh)
    }
  }, [geofenceOnly, reload])

  const runAction = async (id: number | string, action: 'acknowledge' | 'resolve') => {
    setActionError('')
    try {
      if (geofenceOnly) {
        if (action === 'acknowledge') await acknowledgeGeofenceAlert(id)
        else await resolveGeofenceAlert(id)
      } else if (action === 'acknowledge') await acknowledgeAlert(id)
      else await resolveAlert(id)
      reload()
      window.dispatchEvent(new Event('trackguard:geofence-alert-refresh'))
    } catch (reason) {
      let errorMsg = 'Unable to update alert.'
      if (reason instanceof Error) {
        try {
          const parsed = JSON.parse(reason.message)
          if (Array.isArray(parsed) && parsed[0]?.msg) {
            errorMsg = parsed[0].msg
          } else if (parsed?.detail) {
            errorMsg = typeof parsed.detail === 'string' ? parsed.detail : JSON.stringify(parsed.detail)
          } else {
            errorMsg = reason.message
          }
        } catch {
          errorMsg = reason.message
        }
      }
      setActionError(errorMsg)
    }
  }

  return (
    <Stack spacing={2.5} sx={{ minWidth: 0 }}>
      <PageHeader
        eyebrow="Monitoring"
        icon={geofenceOnly ? <FenceOutlined /> : <NotificationsActiveOutlined />}
        title={geofenceOnly ? 'Geofence Alert History' : 'Alerts'}
        subtitle={geofenceOnly ? 'Entry and exit alerts generated by configured geofences' : 'Monitoring and security incident management'}
        actions={
          <>
            {geofenceOnly && (
              <Button component={Link} to="/admin/alerts" variant="outlined" color="inherit">
                View all alerts
              </Button>
            )}
            <Button variant="outlined" color="inherit" startIcon={<RefreshOutlined />} onClick={reload} disabled={loading}>
              Refresh
            </Button>
          </>
        }
      />

      {actionError && <Alert severity="error" onClose={() => setActionError('')}>{actionError}</Alert>}

      <KpiGrid>
        <KpiTile label="Total alerts" value={counts.total} icon={<NotificationsNoneOutlined />} tone="primary" hint="Loaded from the API" />
        <KpiTile label="Open" value={counts.open} icon={<ErrorOutlined />} tone="danger" hint="Awaiting acknowledgement" />
        <KpiTile label="Acknowledged" value={counts.acknowledged} icon={<PendingActionsOutlined />} tone="warning" hint="In progress" />
        <KpiTile label="Resolved" value={counts.resolved} icon={<CheckCircleOutlined />} tone="success" hint="Closed incidents" />
        <KpiTile label="Critical / high" value={counts.critical} icon={<WarningAmberOutlined />} tone="danger" hint="By severity" />
      </KpiGrid>

      <SectionCard
        title={geofenceOnly ? 'Geofence events' : 'Alert log'}
        subtitle={alerts ? `Showing ${visibleAlerts.length} of ${alerts.length} alerts` : undefined}
      >
        <Box
          sx={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 1.25,
            px: 2.5,
            py: 1.75,
            borderBottom: '1px solid var(--tg-border)',
            bgcolor: 'var(--tg-surface-muted)',
          }}
        >
          <TextField
            size="small"
            placeholder="Search device, IMEI, type or message"
            value={search}
            onChange={event => { setSearch(event.target.value); setPage(0) }}
            slotProps={{
              htmlInput: { 'aria-label': 'Search alerts' },
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchOutlined sx={{ fontSize: 18, color: 'var(--tg-text-faint)' }} />
                  </InputAdornment>
                ),
              },
            }}
            sx={{ flex: '1 1 260px', minWidth: 0, maxWidth: { md: 380 } }}
          />
          <TextField
            select
            size="small"
            value={severityFilter}
            onChange={event => { setSeverityFilter(event.target.value); setPage(0) }}
            slotProps={{ select: { inputProps: { 'aria-label': 'Filter by severity' } } }}
            sx={{ flex: '0 1 180px', minWidth: 150 }}
          >
            <MenuItem value="all">All severities</MenuItem>
            {severities.map(value => (
              <MenuItem key={value} value={value}>{humanize(value)}</MenuItem>
            ))}
          </TextField>
          <ToggleButtonGroup
            exclusive
            size="small"
            value={statusFilter}
            onChange={(_, value: StatusFilter | null) => { if (value) { setStatusFilter(value); setPage(0) } }}
            aria-label="Filter by status"
            sx={{ ...segmentedSx, ml: { lg: 'auto' } }}
          >
            <ToggleButton value="all">All</ToggleButton>
            <ToggleButton value="open">Open</ToggleButton>
            <ToggleButton value="acknowledged">Acknowledged</ToggleButton>
            <ToggleButton value="resolved">Resolved</ToggleButton>
          </ToggleButtonGroup>
        </Box>

        <TableScroll>
          <Table sx={{ minWidth: 1080 }}>
            <TableHead>
              <TableRow>
                <TableCell>Time</TableCell>
                <TableCell>Device</TableCell>
                <TableCell>Alert type</TableCell>
                <TableCell>Message</TableCell>
                <TableCell>Location</TableCell>
                <TableCell>Severity</TableCell>
                <TableCell>Status</TableCell>
                <TableCell align="right">Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {visibleAlerts.slice(pageStart, pageEnd).map((alert) => {
                const sev = (alert?.severity || 'high').toLowerCase()
                const status = (alert?.status || 'NEW').toLowerCase()
                const typeText = alert?.type || alert?.alert_type || 'ALARM'
                const typeLabel = assetAlertTitle(typeText) ?? humanize(typeText)
                const msgText = alert?.message || typeLabel
                const mapParams = new URLSearchParams()
                const deviceId = alert.device_id ?? alert.imei
                if (deviceId != null) mapParams.set('device', String(deviceId))
                if (alert.geofence_id != null) mapParams.set('geofence', String(alert.geofence_id))
                const mapHref = `/admin/geofences${mapParams.size ? `?${mapParams.toString()}` : ''}`
                const deviceLabel = alert.device_name || alert.device_id || alert.imei || 'Band'

                return (
                  <TableRow key={alert.id} hover>
                    <TableCell sx={{ fontSize: 13, color: 'var(--tg-text-muted)', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                      {formatDate(alert.event_time || alert.created_at || alert.received_at || '')}
                    </TableCell>
                    <TableCell sx={{ fontSize: 13 }}>
                      <Typography component="div" sx={{ fontWeight: 600, fontSize: 13, color: 'var(--tg-text)' }}>
                        {deviceLabel}
                      </Typography>
                      {alert.imei && String(alert.imei) !== String(deviceLabel) && (
                        <Typography component="div" sx={{ ...monoSx, fontSize: 11.5, color: 'var(--tg-text-muted)' }}>
                          {alert.imei}
                        </Typography>
                      )}
                      {geofenceOnly && alert.geofence_name && (
                        <Typography variant="caption" sx={{ display: 'block' }} color="text.secondary">
                          {alert.geofence_name}
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell>
                      <Box
                        component="span"
                        sx={{
                          display: 'inline-block',
                          px: 1,
                          py: 0.25,
                          borderRadius: '6px',
                          bgcolor: 'var(--tg-surface-sunken)',
                          border: '1px solid var(--tg-border)',
                          fontSize: 12,
                          fontWeight: 600,
                          color: 'var(--tg-text-secondary)',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {typeLabel}
                      </Box>
                    </TableCell>
                    <TableCell sx={{ fontSize: 13, color: 'var(--tg-text-secondary)', maxWidth: 320 }}>
                      {msgText}
                    </TableCell>
                    <TableCell sx={{ whiteSpace: 'nowrap' }}>
                      {alert.latitude != null && alert.longitude != null && Number.isFinite(alert.latitude) && Number.isFinite(alert.longitude) ? (
                        <Box>
                          <Typography variant="body2" sx={{ ...monoSx, color: 'var(--tg-text)' }}>
                            {alert.latitude.toFixed(4)}, {alert.longitude.toFixed(4)}
                          </Typography>
                          {alert.location_is_stale || alert.location_source === 'HISTORICAL' ? (
                            <Typography variant="caption" sx={{ color: 'var(--tg-warning)', fontSize: 11, display: 'block' }}>
                              Historical snapshot
                            </Typography>
                          ) : (
                            <Typography variant="caption" sx={{ color: 'var(--tg-success)', fontSize: 11, display: 'block' }}>
                              Live GPS fix
                            </Typography>
                          )}
                        </Box>
                      ) : (
                        <Typography variant="caption" sx={{ color: 'var(--tg-text-faint)' }}>
                          Location unavailable
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell>
                      <StatusBadge tone={severityTone(sev)}>{humanize(alert?.severity || sev)}</StatusBadge>
                    </TableCell>
                    <TableCell>
                      <StatusBadge tone={alertStatusTone(alert?.status || 'NEW')}>{humanize(alert?.status || 'NEW')}</StatusBadge>
                      {alert.acknowledged_by != null && (
                        <Typography variant="caption" sx={{ display: 'block', mt: 0.5, color: 'var(--tg-text-muted)', whiteSpace: 'nowrap' }}>
                          Acknowledged by {alert.acknowledged_by}
                          {alert.acknowledged_at ? ` · ${formatDate(alert.acknowledged_at)}` : ''}
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell align="right">
                      <Stack direction="row" spacing={1} sx={{ justifyContent: 'flex-end' }}>
                        {geofenceOnly && (
                          <Button size="small" component={Link} to={mapHref} startIcon={<MapOutlined />} sx={{ whiteSpace: 'nowrap' }}>
                            View on Map
                          </Button>
                        )}
                        {status !== 'acknowledged' && status !== 'resolved' && (
                          <Button size="small" variant="outlined" color="inherit" onClick={() => void runAction(alert.alert_id ?? alert.id, 'acknowledge')}>
                            Acknowledge
                          </Button>
                        )}
                        {status !== 'resolved' && (
                          <Button size="small" color="success" variant="contained" onClick={() => void runAction(alert.alert_id ?? alert.id, 'resolve')}>
                            Resolve
                          </Button>
                        )}
                      </Stack>
                    </TableCell>
                  </TableRow>
                )
              })}

              {alerts && alerts.length === 0 && (
                <TableRow>
                  <TableCell colSpan={8} sx={{ borderBottom: 0 }}>
                    <EmptyState icon={<NotificationsNoneOutlined />} title="No alerts" text="No active alerts recorded by the API." />
                  </TableCell>
                </TableRow>
              )}

              {alerts && alerts.length > 0 && visibleAlerts.length === 0 && filtersActive && (
                <TableRow>
                  <TableCell colSpan={8} sx={{ borderBottom: 0 }}>
                    <EmptyState
                      icon={<SearchOutlined />}
                      title="No matching alerts"
                      text="Try a different search term or clear the severity and status filters."
                    />
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </TableScroll>

        {alerts && (
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 2,
              px: 2,
              py: 1.5,
              borderTop: '1px solid var(--tg-border)',
            }}
          >
            <IconButton
              size="small"
              aria-label="Previous alerts page"
              disabled={currentPage === 0}
              onClick={() => setPage(currentPage - 1)}
              sx={pagerButtonSx}
            >
              <ChevronLeftOutlined fontSize="small" />
            </IconButton>
            <Typography component="span" sx={{ fontSize: '0.85rem', color: 'var(--tg-text-muted)', fontVariantNumeric: 'tabular-nums' }}>
              Showing {visibleAlerts.length ? pageStart + 1 : 0} to {pageEnd} of {visibleAlerts.length} alerts
            </Typography>
            <IconButton
              size="small"
              aria-label="Next alerts page"
              disabled={currentPage + 1 >= pageCount}
              onClick={() => setPage(currentPage + 1)}
              sx={pagerButtonSx}
            >
              <ChevronRightOutlined fontSize="small" />
            </IconButton>
          </Box>
        )}

        {!alerts && <Box sx={{ px: 2.5 }}><ApiFeedback loading={loading} error={error} empty={false} emptyMessage="" /></Box>}
      </SectionCard>
    </Stack>
  )
}

export default AlertsPage
