import { useCallback, useMemo, useState } from 'react'
import {
  Alert,
  Box,
  Button,
  InputAdornment,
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
  ErrorOutlined,
  ForumOutlined,
  InboxOutlined,
  PendingActionsOutlined,
  RefreshOutlined,
  SearchOutlined,
} from '@mui/icons-material'
import ApiFeedback from '../../components/common/ApiFeedback'
import PageHeader from '../../components/common/PageHeader'
import { useApiData } from '../../hooks/useApiData'
import { acknowledgeAlert, listAlerts, listDevices, resolveAlert } from '../../services/api'
import { alertStatusTone, humanize, monoSx, segmentedSx, severityTone } from '../alerts/alertUi'
import { EmptyState, KpiGrid, KpiTile, SectionCard, StatusBadge, TableScroll } from '../alerts/ui'

type StatusFilter = 'all' | 'open' | 'acknowledged' | 'resolved'

const statusBucket = (status?: string | null): Exclude<StatusFilter, 'all'> => {
  const value = (status || '').toLowerCase()
  if (value === 'resolved') return 'resolved'
  if (value === 'acknowledged') return 'acknowledged'
  return 'open'
}

function NotificationsPage() {
  const [actionError, setActionError] = useState('')
  const loadMessages = useCallback(async () => {
    const [alerts, devices] = await Promise.all([listAlerts(0, 500), listDevices(0, 500)])
    return { alerts, devices }
  }, [])
  const { data, loading, error, reload } = useApiData(loadMessages)

  // View-only filters (client side).
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')

  const counts = useMemo(() => {
    const list = data?.alerts ?? []
    return {
      total: list.length,
      open: list.filter(alert => statusBucket(alert.status) === 'open').length,
      acknowledged: list.filter(alert => statusBucket(alert.status) === 'acknowledged').length,
      resolved: list.filter(alert => statusBucket(alert.status) === 'resolved').length,
    }
  }, [data])

  const visibleAlerts = useMemo(() => {
    if (!data) return []
    const query = search.trim().toLowerCase()
    return data.alerts.filter(alert => {
      if (statusFilter !== 'all' && statusBucket(alert.status) !== statusFilter) return false
      if (!query) return true
      const device = data.devices.find((item) => item.id === alert.device_id)
      return [device?.serial_number, device?.imei, alert.device_id, alert.message, alert.type, alert.severity]
        .some(value => value != null && String(value).toLowerCase().includes(query))
    })
  }, [data, search, statusFilter])

  const handleAction = async (alertId: number | string, action: 'acknowledge' | 'resolve') => {
    setActionError('')
    try {
      if (action === 'acknowledge') await acknowledgeAlert(alertId)
      else await resolveAlert(alertId)
      reload()
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : 'Unable to update this alert.')
    }
  }

  return (
    <Stack spacing={2.5} sx={{ minWidth: 0 }}>
      <PageHeader
        eyebrow="Monitoring"
        icon={<ForumOutlined />}
        title="Messages"
        subtitle="Device alerts returned by the API"
        actions={
          <Button variant="outlined" color="inherit" startIcon={<RefreshOutlined />} onClick={reload} disabled={loading}>
            Refresh
          </Button>
        }
      />
      {actionError && <Alert severity="error" onClose={() => setActionError('')}>{actionError}</Alert>}

      <KpiGrid>
        <KpiTile label="All messages" value={counts.total} icon={<InboxOutlined />} tone="primary" />
        <KpiTile label="Open" value={counts.open} icon={<ErrorOutlined />} tone="danger" />
        <KpiTile label="Acknowledged" value={counts.acknowledged} icon={<PendingActionsOutlined />} tone="warning" />
        <KpiTile label="Resolved" value={counts.resolved} icon={<CheckCircleOutlined />} tone="success" />
      </KpiGrid>

      <SectionCard
        title="Device exceptions"
        subtitle={data ? `Showing ${visibleAlerts.length} of ${data.alerts.length} messages` : undefined}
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
            placeholder="Search device, IMEI or message"
            value={search}
            onChange={event => setSearch(event.target.value)}
            slotProps={{
              htmlInput: { 'aria-label': 'Search messages' },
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
          <ToggleButtonGroup
            exclusive
            size="small"
            value={statusFilter}
            onChange={(_, value: StatusFilter | null) => { if (value) setStatusFilter(value) }}
            aria-label="Filter by status"
            sx={{ ...segmentedSx, ml: { md: 'auto' } }}
          >
            <ToggleButton value="all">All</ToggleButton>
            <ToggleButton value="open">Open</ToggleButton>
            <ToggleButton value="acknowledged">Acknowledged</ToggleButton>
            <ToggleButton value="resolved">Resolved</ToggleButton>
          </ToggleButtonGroup>
        </Box>

        <TableScroll>
          <Table sx={{ minWidth: 900 }}>
            <TableHead>
              <TableRow>
                <TableCell>Device name</TableCell>
                <TableCell>Exception type</TableCell>
                <TableCell>IMEI</TableCell>
                <TableCell>Exception time</TableCell>
                <TableCell>Status</TableCell>
                <TableCell align="right">Operation</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {data && visibleAlerts.map((alert) => {
                const device = data.devices.find((item) => item.id === alert.device_id)
                return (
                  <TableRow key={alert.id} hover>
                    <TableCell sx={{ fontWeight: 600, fontSize: 13, color: 'var(--tg-text)' }}>
                      {device?.serial_number ?? (alert.device_id === null ? '—' : `Device ${alert.device_id}`)}
                    </TableCell>
                    <TableCell>
                      <Stack spacing={0.75}>
                        <Typography variant="body2" sx={{ fontSize: 13, color: 'var(--tg-text-secondary)' }}>{alert.message}</Typography>
                        <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
                          <Typography component="span" sx={{ fontSize: 12, fontWeight: 600, color: 'var(--tg-text-muted)' }}>
                            {humanize(alert.type)}
                          </Typography>
                          {alert.severity && <StatusBadge tone={severityTone(alert.severity)}>{humanize(alert.severity)}</StatusBadge>}
                        </Stack>
                      </Stack>
                    </TableCell>
                    <TableCell sx={{ ...monoSx, whiteSpace: 'nowrap' }}>{device?.imei ?? '—'}</TableCell>
                    <TableCell sx={{ fontSize: 13, color: 'var(--tg-text-muted)', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                      {new Date(alert.created_at).toLocaleString()}
                    </TableCell>
                    <TableCell>
                      <StatusBadge tone={alertStatusTone(alert.status || 'new')}>{humanize(alert.status || 'New')}</StatusBadge>
                    </TableCell>
                    <TableCell align="right">
                      <Stack direction="row" spacing={1} sx={{ justifyContent: 'flex-end' }}>
                        {(alert.status || '').toLowerCase() !== 'acknowledged' && (alert.status || '').toLowerCase() !== 'resolved' && (
                          <Button size="small" variant="outlined" color="inherit" onClick={() => void handleAction(alert.id, 'acknowledge')}>
                            Acknowledge
                          </Button>
                        )}
                        {(alert.status || '').toLowerCase() !== 'resolved' && (
                          <Button size="small" color="success" variant="contained" onClick={() => void handleAction(alert.id, 'resolve')}>
                            Resolve
                          </Button>
                        )}
                      </Stack>
                    </TableCell>
                  </TableRow>
                )
              })}
              {data && data.alerts.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} sx={{ borderBottom: 0 }}>
                    <EmptyState icon={<InboxOutlined />} title="Inbox is clear" text="No device alerts returned by the API." />
                  </TableCell>
                </TableRow>
              )}
              {data && data.alerts.length > 0 && visibleAlerts.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} sx={{ borderBottom: 0 }}>
                    <EmptyState icon={<SearchOutlined />} title="No matching messages" text="Try a different search term or status filter." />
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </TableScroll>
        {!data && <Box sx={{ px: 2.5 }}><ApiFeedback loading={loading} error={error} empty={false} emptyMessage="" /></Box>}
      </SectionCard>
    </Stack>
  )
}

export default NotificationsPage
