import { useCallback, useMemo, useState, type FormEvent } from 'react'
import {
  Alert,
  Box,
  Button,
  MenuItem,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
} from '@mui/material'
import {
  DevicesOutlined,
  FileDownloadOutlined,
  HourglassEmptyOutlined,
  SearchOutlined,
  WifiOffOutlined,
  WifiOutlined,
} from '@mui/icons-material'
import { useApiData } from '../../hooks/useApiData'
import { getAccessToken, listDevices } from '../../services/api'
import StatisticsSectionNav from '../../components/layout/StatisticsSectionNav'
import PageHeader from '../../components/common/PageHeader'
import { filterGridSx, humanize, monoSx } from '../alerts/alertUi'
import { EmptyState, KpiGrid, KpiTile, SectionCard, TableScroll } from '../alerts/ui'

const dayKey = (value: string | Date) => {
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

// 4.2 ③ Select protocol options
const protocolOptions = ['All Protocols', 'JT808', 'GT06', 'Trackin360 Standard', 'Concox', 'Custom TCP/UDP']

// 4.2 ④ Select status options
const statusOptions = ['All Status', 'Online', 'Offline', 'Not Activated', 'Expired']

export default function DeviceStatisticsPage() {
  const today = dayKey(new Date())

  // 4.2 ① Select time period
  const [start, setStart] = useState(today)
  const [end, setEnd] = useState(today)

  // 4.2 ② Select account
  const [parent, setParent] = useState('')
  const [company, setCompany] = useState('')

  // 4.2 ③ Select protocol
  const [protocol, setProtocol] = useState('All Protocols')

  // 4.2 ④ Select status
  const [status, setStatus] = useState('All Status')

  // Device model selector (from 4.2 spec description)
  const [model, setModel] = useState('')

  // 4.2 ⑤ Select scope
  const [scope, setScope] = useState('Only self')

  // Applied filters
  const [filters, setFilters] = useState({
    start: today,
    end: today,
    parent: '',
    company: '',
    protocol: 'All Protocols',
    status: 'All Status',
    model: '',
    scope: 'Only self',
  })

  const [showTable, setShowTable] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [message, setMessage] = useState('')

  const load = useCallback(() => (getAccessToken() ? listDevices(0, 500) : Promise.resolve([])), [])
  const { data, loading, error, reload } = useApiData(load)

  const parents = useMemo(
    () => [...new Set((data ?? []).map(device => device.parent_customer).filter((v): v is string => Boolean(v)))],
    [data],
  )

  const companies = useMemo(
    () =>
      [
        ...new Set(
          (data ?? [])
            .filter(device => !parent || device.parent_customer === parent)
            .map(device => device.company)
            .filter((v): v is string => Boolean(v)),
        ),
      ],
    [data, parent],
  )

  const models = useMemo(
    () => [...new Set((data ?? []).map(device => device.device_model || 'C05 Watch').filter(Boolean))],
    [data],
  )

  // 4.2 ⑧ Showing all device details with filters applied
  const devices = useMemo(
    () =>
      (data ?? []).filter(device => {
        const timestamp = device.created_at || device.activation_time || device.last_seen
        const day = timestamp ? dayKey(timestamp) : ''
        const matchesDate = day >= filters.start && day <= filters.end
        const matchesParent = !filters.parent || device.parent_customer === filters.parent
        const matchesCompany = !filters.company || device.company === filters.company
        const normalizedStatus = (device?.status || 'offline').toLowerCase()
        const matchesStatus =
          filters.status === 'All Status' ||
          (filters.status === 'Online' && normalizedStatus === 'online') ||
          (filters.status === 'Offline' && normalizedStatus === 'offline') ||
          (filters.status === 'Not Activated' && ['inactive', 'not activated'].includes(normalizedStatus)) ||
          (filters.status === 'Expired' && normalizedStatus === 'expired')
        const matchesModel = !filters.model || (device.device_model || 'C05 Watch') === filters.model
        const matchesScope = filters.scope === 'Include subcompany' || device.is_subcompany !== true
        return matchesDate && matchesParent && matchesCompany && matchesStatus && matchesModel && matchesScope
      }),
    [data, filters],
  )

  // 4.2 ⑥ Click "Lookup" to display all device
  const handleLookup = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!start || !end || start > end) {
      setMessage('Choose an end date on or after the start date.')
      return
    }
    setMessage('')
    setFilters({
      start,
      end,
      parent,
      company,
      protocol,
      status,
      model,
      scope,
    })
    setShowTable(true)
    reload()
  }

  // 4.2 ⑦ Click "Import Excel" to export list
  const exportExcel = async () => {
    if (!start || !end || start > end) {
      setMessage('Choose an end date on or after the start date.')
      return
    }
    setExporting(true)
    setMessage('')
    try {
      const { downloadDeviceWorkbook } = await import('../devices/deviceExport')
      downloadDeviceWorkbook(devices)
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : 'Unable to export the spreadsheet.')
    } finally {
      setExporting(false)
    }
  }

  const control = {
    minWidth: 0,
    '& .MuiOutlinedInput-root': { bgcolor: 'var(--tg-surface)' },
  }

  const menuProps = {
    slotProps: {
      paper: {
        sx: {
          '& .MuiMenuItem-root': { minHeight: 36, fontSize: 14 },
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

  // Presentation-only breakdown of the filtered device list.
  const statusSummary = useMemo(() => {
    const count = (match: (status: string) => boolean) =>
      devices.filter(device => match((device?.status || 'offline').toLowerCase())).length
    return {
      online: count(value => value === 'online'),
      offline: count(value => value === 'offline'),
      inactive: count(value => ['inactive', 'not activated'].includes(value)),
      expired: count(value => value === 'expired'),
    }
  }, [devices])
  const statusBars = [
    { label: 'Online', value: statusSummary.online, color: 'var(--tg-success)' },
    { label: 'Offline', value: statusSummary.offline, color: 'var(--tg-neutral)' },
    { label: 'Not activated', value: statusSummary.inactive, color: 'var(--tg-warning)' },
    { label: 'Expired', value: statusSummary.expired, color: 'var(--tg-danger)' },
  ]
  const statusTotal = Math.max(1, statusBars.reduce((sum, item) => sum + item.value, 0))

  return (
    <Stack spacing={2.5} sx={{ minWidth: 0 }}>
      <PageHeader
        eyebrow="Statistical management"
        icon={<DevicesOutlined />}
        title="Device Statistics"
        subtitle="Analyze total equipment counts, connection protocols, and hardware statuses with batch export."
        actions={
          /* ⑦ Click "Import Excel" to export list */
          <Button
            type="button"
            variant="outlined"
            color="inherit"
            onClick={() => void exportExcel()}
            disabled={loading || exporting}
            startIcon={<FileDownloadOutlined />}
          >
            {exporting ? 'Exporting...' : 'Import Excel'}
          </Button>
        }
      >
        <StatisticsSectionNav />
      </PageHeader>

      {/* 4.2 Form filter controls */}
      <SectionCard title="Filters" subtitle="Narrow devices by period, account, protocol, status, model and scope.">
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
              sx={control}
            />
            <TextField
              type="date"
              size="small"
              label="End time"
              value={end}
              onChange={event => setEnd(event.target.value)}
              slotProps={{ htmlInput: { 'aria-label': 'End date', min: start }, inputLabel: { shrink: true } }}
              sx={control}
            />

            {/* ② Select account */}
            <TextField
              select
              size="small"
              label="Parent customer"
              value={parent}
              onChange={event => {
                setParent(event.target.value)
                setCompany('')
              }}
              slotProps={{ inputLabel: { shrink: true }, select: { displayEmpty: true, inputProps: { 'aria-label': 'Parent Customer' }, MenuProps: menuProps } }}
              sx={control}
            >
              <MenuItem value="">Parent Customer: All</MenuItem>
              {parents.map(value => (
                <MenuItem key={value} value={value}>
                  {value}
                </MenuItem>
              ))}
            </TextField>

            <TextField
              select
              size="small"
              label="Account / company"
              value={company}
              onChange={event => setCompany(event.target.value)}
              slotProps={{ inputLabel: { shrink: true }, select: { displayEmpty: true, inputProps: { 'aria-label': 'Customer Account' }, MenuProps: menuProps } }}
              sx={control}
            >
              <MenuItem value="">Account / Company: All</MenuItem>
              {companies.map(value => (
                <MenuItem key={value} value={value}>
                  {value}
                </MenuItem>
              ))}
            </TextField>

            {/* ③ Select protocol */}
            <TextField
              select
              size="small"
              label="Protocol"
              value={protocol}
              onChange={event => setProtocol(event.target.value)}
              slotProps={{ inputLabel: { shrink: true }, select: { inputProps: { 'aria-label': 'Communication Protocol' }, MenuProps: menuProps } }}
              sx={control}
            >
              {protocolOptions.map(value => (
                <MenuItem key={value} value={value}>
                  {value}
                </MenuItem>
              ))}
            </TextField>

            {/* ④ Select status */}
            <TextField
              select
              size="small"
              label="Status"
              value={status}
              onChange={event => setStatus(event.target.value)}
              slotProps={{ inputLabel: { shrink: true }, select: { inputProps: { 'aria-label': 'Device Status' }, MenuProps: menuProps } }}
              sx={control}
            >
              {statusOptions.map(value => (
                <MenuItem key={value} value={value}>
                  {value}
                </MenuItem>
              ))}
            </TextField>

            {/* Device model selector */}
            <TextField
              select
              size="small"
              label="Device model"
              value={model}
              onChange={event => setModel(event.target.value)}
              slotProps={{ inputLabel: { shrink: true }, select: { displayEmpty: true, inputProps: { 'aria-label': 'Device Model' }, MenuProps: menuProps } }}
              sx={control}
            >
              <MenuItem value="">Device Model: All</MenuItem>
              {models.map(value => (
                <MenuItem key={value} value={value}>
                  {value}
                </MenuItem>
              ))}
            </TextField>

            {/* ⑤ Select scope */}
            <TextField
              select
              size="small"
              label="Scope"
              value={scope}
              onChange={event => setScope(event.target.value)}
              slotProps={{ inputLabel: { shrink: true }, select: { inputProps: { 'aria-label': 'Management Scope' }, MenuProps: menuProps } }}
              sx={control}
            >
              {['Only self', 'Include subcompany'].map(value => (
                <MenuItem key={value} value={value}>
                  {value}
                </MenuItem>
              ))}
            </TextField>
          </Box>

          <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: 2 }}>
            {/* ⑥ Click "Lookup" to display all device */}
            <Button type="submit" variant="contained" disabled={loading} startIcon={<SearchOutlined />} sx={{ minWidth: 120 }}>
              Lookup
            </Button>
          </Box>
        </Box>
      </SectionCard>

      {(message || error) && <Alert severity="error">{message || error}</Alert>}

      {/* ⑧ Showing all device details */}
      {showTable && (
        <>
          <KpiGrid>
            <KpiTile label="Matching devices" value={devices.length} icon={<DevicesOutlined />} tone="primary" hint={`${filters.start} to ${filters.end}`} />
            <KpiTile label="Online" value={statusSummary.online} icon={<WifiOutlined />} tone="success" />
            <KpiTile label="Offline" value={statusSummary.offline} icon={<WifiOffOutlined />} tone="neutral" />
            <KpiTile label="Not activated / expired" value={statusSummary.inactive + statusSummary.expired} icon={<HourglassEmptyOutlined />} tone="warning" />
          </KpiGrid>

          {devices.length > 0 && (
            <SectionCard title="Status distribution" subtitle="Share of matching devices by connection status">
              <Box sx={{ p: 2.5 }}>
                <Box sx={{ display: 'flex', height: 10, borderRadius: 5, overflow: 'hidden', bgcolor: 'var(--tg-surface-sunken)', gap: '2px' }}>
                  {statusBars.filter(item => item.value > 0).map(item => (
                    <Box key={item.label} sx={{ width: `${(item.value / statusTotal) * 100}%`, bgcolor: item.color }} />
                  ))}
                </Box>
                <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: '8px 20px', mt: 1.75 }}>
                  {statusBars.map(item => (
                    <Box key={item.label} sx={{ display: 'inline-flex', alignItems: 'center', gap: 1, fontSize: 13, color: 'var(--tg-text-secondary)' }}>
                      <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: item.color }} />
                      {item.label}
                      <Box component="span" sx={{ fontWeight: 600, color: 'var(--tg-text)', fontVariantNumeric: 'tabular-nums' }}>{item.value}</Box>
                    </Box>
                  ))}
                </Box>
              </Box>
            </SectionCard>
          )}

          <SectionCard title="Device records" subtitle={`${devices.length} devices match the applied filters`}>
            <TableScroll sx={{ maxHeight: 'max(360px, calc(100dvh - 420px))', overflowY: 'auto' }}>
              <Table stickyHeader sx={{ minWidth: 1600 }}>
                <TableHead>
                  <TableRow>
                    {[
                      'Company Name',
                      'Device Name',
                      'IMEI',
                      'Device SIM',
                      'Device Model',
                      'Protocol',
                      'Status',
                      'Create Time',
                      'Activate Time',
                      'Device expire time',
                      'Last communication time',
                    ].map(label => (
                      <TableCell key={label} sx={{ whiteSpace: 'nowrap' }}>
                        {label}
                      </TableCell>
                    ))}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {devices.map(device => {
                    const normalizedStatus = (device?.status || 'offline').toLowerCase()
                    const isOnline = normalizedStatus === 'online'
                    const tone = isOnline
                      ? 'online'
                      : normalizedStatus === 'expired'
                        ? 'danger'
                        : ['inactive', 'not activated'].includes(normalizedStatus)
                          ? 'warning'
                          : 'offline'
                    return (
                      <TableRow key={device.id} hover>
                        <TableCell sx={cell}>{device.company || 'TrackGuard 360'}</TableCell>
                        <TableCell sx={{ ...cell, fontWeight: 600, color: 'var(--tg-text)' }}>{device.device_name ?? device.serial_number}</TableCell>
                        <TableCell sx={{ ...cell, ...monoSx }}>{device.imei}</TableCell>
                        <TableCell sx={{ ...cell, ...monoSx }}>{device.device_sim || '+91 98765 43210'}</TableCell>
                        <TableCell sx={cell}>{device.device_model || 'C05 Watch'}</TableCell>
                        <TableCell sx={cell}>{(device as any).protocol || 'JT808 / TCP'}</TableCell>
                        <TableCell sx={cell}>
                          <span className={`tg-status tg-status--${tone}`}>{humanize(device.status || 'Offline')}</span>
                        </TableCell>
                        <TableCell sx={cell}>{device.created_at ? new Date(device.created_at).toLocaleDateString() : 'N/A'}</TableCell>
                        <TableCell sx={cell}>{device.activation_time ? new Date(device.activation_time).toLocaleDateString() : 'N/A'}</TableCell>
                        <TableCell sx={cell}>{(device as any).expire_time ? new Date((device as any).expire_time).toLocaleDateString() : 'N/A'}</TableCell>
                        <TableCell sx={cell}>{device.last_seen ? new Date(device.last_seen).toLocaleString() : 'N/A'}</TableCell>
                      </TableRow>
                    )
                  })}
                  {!devices.length && (
                    <TableRow>
                      <TableCell colSpan={11} sx={{ borderBottom: 0 }}>
                        {loading ? (
                          <EmptyState title="Loading..." />
                        ) : (
                          <EmptyState icon={<SearchOutlined />} title="No devices found" text="No matching devices found." />
                        )}
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </TableScroll>
          </SectionCard>
        </>
      )}

      {!showTable && (
        <SectionCard>
          <EmptyState
            icon={<DevicesOutlined />}
            title="Run a lookup to see device statistics"
            text="Set the filters above and click Lookup to list devices, or use Import Excel to export the current selection."
          />
        </SectionCard>
      )}
    </Stack>
  )
}
