import { useCallback, useMemo, useState, type FormEvent } from 'react'
import {
  Alert,
  Box,
  Button,
  IconButton,
  MenuItem,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material'
import {
  CategoryOutlined,
  ChevronLeft,
  ChevronRight,
  ErrorOutlined,
  NotificationsActiveOutlined,
  RefreshOutlined,
  SearchOutlined,
  WatchOutlined,
} from '@mui/icons-material'
import { useApiData } from '../../hooks/useApiData'
import { getAccessToken, listAlerts, listDevices } from '../../services/api'
import StatisticsSectionNav from '../../components/layout/StatisticsSectionNav'
import PageHeader from '../../components/common/PageHeader'
import { alertStatusTone, filterGridSx, monoSx, severityTone } from '../alerts/alertUi'
import { EmptyState, KpiGrid, KpiTile, SectionCard, StatusBadge, TableScroll } from '../alerts/ui'

// 4.1 ③ Select the alarm type: supports All, Offline, SOS alarm, Geofence, Vibration alarm, Sedentary Reminder, fall in alarm, low battery alarm
const alarmTypes = [
  'All',
  'Offline',
  'SOS Alarm',
  'Geofence',
  'Vibration Alarm',
  'A Sedentary Reminder',
  'Fall in the alarm',
  'Low Battery Alarm',
]

const dateKey = (value: string | Date) => {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  return ['year', 'month', 'day'].map(type => parts.find(part => part.type === type)?.value).join('-')
}

const displayTime = (value: string | null | undefined) =>
  value ? new Date(value).toLocaleString('en-GB', { timeZone: 'Asia/Kolkata', hour12: false }) : '-'

const normalize = (value: string) => value.toLowerCase().replace(/[_-]/g, ' ')

const matchesType = (type: string, message: string, selected: string) => {
  if (selected === 'All') return true
  const value = normalize(`${type} ${message}`)
  const keywords: Record<string, string[]> = {
    Offline: ['offline'],
    'SOS Alarm': ['sos', 'emergency'],
    Geofence: ['geofence', 'fence'],
    'Vibration Alarm': ['vibration'],
    'A Sedentary Reminder': ['sedentary'],
    'Fall in the alarm': ['fall'],
    'Low Battery Alarm': ['low battery', 'battery low'],
  }
  return keywords[selected]?.some(keyword => value.includes(keyword)) ?? false
}

export default function AlarmStatisticsPage() {
  const today = dateKey(new Date())
  // 4.1 ① Select time period
  const [start, setStart] = useState(today)
  const [end, setEnd] = useState(today)

  // 4.1 ② Select the sub-distributor or end-user under management
  const [account, setAccount] = useState('')
  const [scope, setScope] = useState('Include subcompany')

  // 4.1 ③ Select the alarm type
  const [type, setType] = useState('All')

  // 4.1 ④ Input IMEI number
  const [imei, setImei] = useState('')

  // Applied filters on Lookup
  const [filters, setFilters] = useState({
    start: today,
    end: today,
    account: '',
    scope: 'Include subcompany',
    type: 'All',
    imei: '',
  })

  const [validationError, setValidationError] = useState('')
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(12)

  const load = useCallback(async () => {
    if (!getAccessToken()) return { alerts: [], devices: [] }
    const [alerts, devices] = await Promise.all([listAlerts(0, 500), listDevices(0, 500)])
    return { alerts, devices }
  }, [])
  const { data, loading, error, reload } = useApiData(load)

  // Extract distinct sub-distributor / end-user accounts from device inventory
  const accounts = useMemo(() => {
    const list = (data?.devices ?? []).map(d => d.company).filter((c): c is string => Boolean(c))
    return [...new Set(list)]
  }, [data])

  // 4.1 ⑥ Showing up all the alarms as selected
  const rows = useMemo(() => {
    const devicesMap = new Map((data?.devices ?? []).map(device => [device.id, device]))
    return (data?.alerts ?? [])
      .map(alert => ({
        alert,
        device: alert.device_id == null ? undefined : devicesMap.get(alert.device_id),
      }))
      .filter(({ alert, device }) => {
        const day = dateKey(alert.created_at)
        const matchesDate = day >= filters.start && day <= filters.end
        const matchesAlarmType = matchesType(alert.type, alert.message, filters.type)
        const deviceImei = device?.imei ?? alert.imei ?? ''
        const matchesImei = !filters.imei || deviceImei.toLowerCase().includes(filters.imei.toLowerCase())
        const companyName = device?.company ?? (alert as any).company ?? ''
        const matchesAccount = !filters.account || companyName === filters.account
        const matchesScope = filters.scope === 'Include subcompany' || alert.is_subcompany !== true
        return matchesDate && matchesAlarmType && matchesImei && matchesAccount && matchesScope
      })
      .sort((a, b) => new Date(b.alert.created_at).getTime() - new Date(a.alert.created_at).getTime())
  }, [data, filters])

  const pages = Math.max(1, Math.ceil(rows.length / pageSize))
  const currentPage = Math.min(page, pages - 1)

  // 4.1 ⑤ Click "Lookup"
  const handleLookup = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!start || !end || start > end) {
      setValidationError('Choose an end date on or after the start date.')
      return
    }
    setValidationError('')
    setFilters({
      start,
      end,
      account,
      scope,
      type,
      imei: imei.trim(),
    })
    setPage(0)
    reload()
  }

  const field = {
    minWidth: 0,
    '& .MuiOutlinedInput-root': { bgcolor: 'var(--tg-surface)' },
  }

  const menuProps = {
    slotProps: {
      paper: {
        sx: {
          '& .MuiMenuItem-root': { fontSize: 14, minHeight: 36 },
        },
      },
    },
  }

  const cell = {
    py: 1.25,
    px: 2,
    fontSize: 13,
    color: 'var(--tg-text-secondary)',
    whiteSpace: 'nowrap',
  }

  // Presentation-only summaries derived from the already filtered rows.
  const summary = useMemo(() => {
    const devicesHit = new Set(rows.map(({ alert, device }) => device?.imei ?? alert.imei ?? alert.device_id ?? alert.id))
    const open = rows.filter(({ alert }) => !['resolved', 'acknowledged'].includes((alert.status || 'Resolved').toLowerCase())).length
    const byType = alarmTypes
      .filter(value => value !== 'All')
      .map(label => ({ label, count: rows.filter(({ alert }) => matchesType(alert.type, alert.message, label)).length }))
      .filter(item => item.count > 0)
      .sort((a, b) => b.count - a.count)
    return { devices: devicesHit.size, open, byType }
  }, [rows])
  const maxTypeCount = Math.max(1, ...summary.byType.map(item => item.count))

  return (
    <Stack spacing={2.5} sx={{ minWidth: 0 }}>
      <PageHeader
        eyebrow="Statistical management"
        icon={<NotificationsActiveOutlined />}
        title="Alarm Statistics"
        subtitle="Analyze security alarms, fall detection, SOS alerts, and boundary events across managed accounts."
        actions={
          <Button variant="outlined" color="inherit" startIcon={<RefreshOutlined />} onClick={reload} disabled={loading}>
            Refresh
          </Button>
        }
      >
        <StatisticsSectionNav />
      </PageHeader>

      {/* 4.1 Filter controls */}
      <SectionCard title="Filters" subtitle="Choose a period, account, alarm type or IMEI, then run Lookup.">
        <Box component="form" onSubmit={handleLookup} sx={{ p: 2.5 }}>
          <Box sx={filterGridSx}>
            {/* ① Select time period */}
            <TextField
              type="date"
              size="small"
              label="Start time"
              value={start}
              onChange={event => setStart(event.target.value)}
              slotProps={{ htmlInput: { 'aria-label': 'Start date' }, inputLabel: { shrink: true } }}
              sx={field}
            />
            <TextField
              type="date"
              size="small"
              label="End time"
              value={end}
              onChange={event => setEnd(event.target.value)}
              slotProps={{ htmlInput: { 'aria-label': 'End date', min: start }, inputLabel: { shrink: true } }}
              sx={field}
            />

            {/* ② Select the sub-distributor or end-user under management */}
            <TextField
              select
              size="small"
              label="Account"
              value={account}
              onChange={event => setAccount(event.target.value)}
              slotProps={{
                inputLabel: { shrink: true },
                select: {
                  displayEmpty: true,
                  inputProps: { 'aria-label': 'Sub-distributor or end-user' },
                  MenuProps: menuProps,
                },
              }}
              sx={field}
            >
              <MenuItem value="">Sub-distributor / End-user: All</MenuItem>
              {accounts.map(value => (
                <MenuItem key={value} value={value}>
                  {value}
                </MenuItem>
              ))}
            </TextField>

            {/* Scope selector */}
            <TextField
              select
              size="small"
              label="Scope"
              value={scope}
              onChange={event => setScope(event.target.value)}
              slotProps={{ inputLabel: { shrink: true }, select: { inputProps: { 'aria-label': 'Management Scope' }, MenuProps: menuProps } }}
              sx={field}
            >
              {['Only self', 'Include subcompany'].map(value => (
                <MenuItem key={value} value={value}>
                  {value}
                </MenuItem>
              ))}
            </TextField>

            {/* ③ Select the alarm type */}
            <TextField
              select
              size="small"
              label="Alarm type"
              value={type}
              onChange={event => setType(event.target.value)}
              slotProps={{ inputLabel: { shrink: true }, select: { inputProps: { 'aria-label': 'Alarm type' }, MenuProps: menuProps } }}
              sx={field}
            >
              {alarmTypes.map(value => (
                <MenuItem key={value} value={value}>
                  {value}
                </MenuItem>
              ))}
            </TextField>

            {/* ④ Input the IMEI number */}
            <TextField
              size="small"
              label="IMEI"
              placeholder="Input IMEI number"
              value={imei}
              onChange={event => setImei(event.target.value)}
              slotProps={{ htmlInput: { 'aria-label': 'IMEI number' }, inputLabel: { shrink: true } }}
              sx={{ ...field, '& input': { fontFamily: 'var(--tg-font-mono)' } }}
            />
          </Box>

          <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: 2 }}>
            {/* ⑤ Click "Lookup" */}
            <Button type="submit" variant="contained" disabled={loading} startIcon={<SearchOutlined />} sx={{ minWidth: 120 }}>
              Lookup
            </Button>
          </Box>
        </Box>
      </SectionCard>

      {(validationError || error) && <Alert severity="error">{validationError || error}</Alert>}

      <KpiGrid>
        <KpiTile label="Matching alarms" value={rows.length} icon={<NotificationsActiveOutlined />} tone="primary" hint={`${filters.start} to ${filters.end}`} />
        <KpiTile label="Devices affected" value={summary.devices} icon={<WatchOutlined />} tone="neutral" hint="Distinct devices" />
        <KpiTile label="Unresolved" value={summary.open} icon={<ErrorOutlined />} tone="danger" hint="Not acknowledged or resolved" />
        <KpiTile label="Alarm type" value={<Box component="span" sx={{ fontSize: '1.15rem' }}>{filters.type}</Box>} icon={<CategoryOutlined />} tone="warning" hint={filters.scope} />
      </KpiGrid>

      {summary.byType.length > 0 && (
        <SectionCard title="Alarms by type" subtitle="Distribution of the alarms matching the current filters">
          <Stack spacing={1.25} sx={{ p: 2.5 }}>
            {summary.byType.map(item => (
              <Box key={item.label} sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr auto', sm: '180px 1fr 48px' }, alignItems: 'center', gap: { xs: 0.5, sm: 2 } }}>
                <Typography sx={{ fontSize: 13, fontWeight: 500, color: 'var(--tg-text-secondary)' }}>{item.label}</Typography>
                <Box sx={{ gridColumn: { xs: '1 / -1', sm: 'auto' }, gridRow: { xs: 2, sm: 'auto' }, height: 8, borderRadius: 4, bgcolor: 'var(--tg-surface-sunken)', overflow: 'hidden' }}>
                  <Box sx={{ width: `${(item.count / maxTypeCount) * 100}%`, height: '100%', borderRadius: 4, bgcolor: 'var(--tg-primary)' }} />
                </Box>
                <Typography sx={{ fontSize: 13, fontWeight: 600, textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: 'var(--tg-text)' }}>{item.count}</Typography>
              </Box>
            ))}
          </Stack>
        </SectionCard>
      )}

      {/* ⑥ Showing up all the alarms as selected */}
      <SectionCard title="Alarm records" subtitle={`Total ${rows.length} Alarms`}>
        <TableScroll sx={{ maxHeight: 'max(360px, calc(100dvh - 420px))', overflowY: 'auto' }}>
          <Table stickyHeader sx={{ minWidth: 1200 }}>
            <TableHead>
              <TableRow>
                {[
                  'Device Name',
                  'Device Model',
                  'IMEI',
                  'Belongs Company / Account',
                  'Alarm Type',
                  'Exception Time',
                  'Location Time',
                  'State',
                ].map(label => (
                  <TableCell key={label} sx={{ whiteSpace: 'nowrap' }}>
                    {label}
                  </TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.slice(currentPage * pageSize, (currentPage + 1) * pageSize).map(({ alert, device }) => (
                <TableRow key={alert.id} hover>
                  <TableCell sx={{ ...cell, fontWeight: 600, color: 'var(--tg-text)' }}>{device?.device_name ?? device?.serial_number ?? alert.device_name ?? '-'}</TableCell>
                  <TableCell sx={cell}>{device?.device_model ?? alert.device_model ?? 'C05 Watch'}</TableCell>
                  <TableCell sx={{ ...cell, ...monoSx }}>{device?.imei ?? alert.imei ?? '-'}</TableCell>
                  <TableCell sx={cell}>{device?.company ?? (alert as any).company ?? 'TrackGuard 360'}</TableCell>
                  <TableCell sx={cell}>
                    <StatusBadge tone={severityTone(alert.severity || 'high')}>{alert.message || alert.type}</StatusBadge>
                  </TableCell>
                  <TableCell sx={{ ...cell, fontVariantNumeric: 'tabular-nums' }}>{displayTime(alert.created_at)}</TableCell>
                  <TableCell sx={{ ...cell, fontVariantNumeric: 'tabular-nums' }}>{displayTime(alert.location_time)}</TableCell>
                  <TableCell sx={cell}>
                    <StatusBadge tone={alertStatusTone(alert.status || 'Resolved')}>{alert.status || 'Resolved'}</StatusBadge>
                  </TableCell>
                </TableRow>
              ))}
              {!rows.length && (
                <TableRow>
                  <TableCell colSpan={8} sx={{ borderBottom: 0 }}>
                    {loading ? (
                      <EmptyState title="Loading..." />
                    ) : (
                      <EmptyState icon={<SearchOutlined />} title="No alarms found" text="No matching alarms found for selected parameters." />
                    )}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </TableScroll>

        {/* Pagination footer */}
        <Box
          sx={{
            borderTop: '1px solid var(--tg-border)',
            display: 'flex',
            alignItems: 'center',
            gap: 1,
            px: 2,
            py: 1.25,
            bgcolor: 'var(--tg-surface-muted)',
            flexWrap: 'wrap',
          }}
        >
          <Typography sx={{ fontSize: 13, color: 'var(--tg-text-muted)', fontWeight: 500, mr: 'auto' }}>Total {rows.length} Alarms</Typography>
          <TextField
            select
            size="small"
            value={pageSize}
            onChange={event => {
              setPageSize(Number(event.target.value))
              setPage(0)
            }}
            slotProps={{ select: { inputProps: { 'aria-label': 'Rows per page' } } }}
            sx={{ '& .MuiSelect-select': { py: 0.5, fontSize: 13 } }}
          >
            {[12, 20, 50, 100].map(value => (
              <MenuItem key={value} value={value}>
                {value} Rows/Page
              </MenuItem>
            ))}
          </TextField>
          <IconButton size="small" aria-label="Previous page" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>
            <ChevronLeft fontSize="small" />
          </IconButton>
          <Typography sx={{ fontSize: 13, fontWeight: 600, color: 'var(--tg-text)', fontVariantNumeric: 'tabular-nums', minWidth: 48, textAlign: 'center' }}>
            {currentPage + 1} / {pages}
          </Typography>
          <IconButton size="small" aria-label="Next page" disabled={currentPage + 1 >= pages} onClick={() => setPage(currentPage + 1)}>
            <ChevronRight fontSize="small" />
          </IconButton>
          <IconButton size="small" aria-label="Refresh alarms" onClick={reload} disabled={loading}>
            <RefreshOutlined fontSize="small" />
          </IconButton>
        </Box>
      </SectionCard>
    </Stack>
  )
}
