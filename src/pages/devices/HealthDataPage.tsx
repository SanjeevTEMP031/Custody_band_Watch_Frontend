import { useCallback, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Alert, Box, Button, InputAdornment, MenuItem, TextField, Typography } from '@mui/material'
import { ChevronLeft, ChevronRight, Download, HeartPulse, RefreshCw, Search } from 'lucide-react'
import PageHeader from '../../components/common/PageHeader'
import './devices.css'
import { useApiData } from '../../hooks/useApiData'
import { useRealtimeDevices } from '../../hooks/useRealtimeDevices'
import { mergeDevicesWithFirestore } from '../../lib/firebase'
import { getAccessToken, listDevices, type Device } from '../../services/api'
import DeviceTable from './DeviceTable'
import HealthDeviceDetail from './HealthDeviceDetail'

const metrics = ['Heart rate', 'Blood pressure', 'Temperature', 'Step counter', 'Sleep', 'Blood Oxygen', 'Blood glucose', 'HRV']
const metricValue = (d: Device, metric: string) => [
  d.heart_rate,
  d.blood_pressure,
  d.temperature,
  d.step_counter,
  d.sleep,
  d.blood_oxygen,
  d.blood_glucose,
  d.hrv,
][metrics.indexOf(metric)] ?? '-'
const localDate = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}T${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`

export default function HealthDataPage({ geofenceView = false }: { geofenceView?: boolean }) {
  const [params] = useSearchParams()
  const loadDevices = useCallback(() => getAccessToken() ? listDevices(0, 500) : Promise.resolve([] as Device[]), [])
  const { data: apiDevices, loading: apiLoading, error, reload } = useApiData(loadDevices)
  const { devices: firestoreDevices, loading: firestoreLoading } = useRealtimeDevices()
  const data = mergeDevicesWithFirestore(apiDevices ?? [], firestoreDevices)
  const loading = apiLoading && firestoreLoading
  const [query, setQuery] = useState(''), [status, setStatus] = useState('All')
  const [filters, setFilters] = useState({ query: '', status: 'All' })
  const [metric, setMetric] = useState('Heart rate')
  const [start, setStart] = useState(() => localDate(new Date(new Date().setHours(0, 0, 0, 0))))
  const [end, setEnd] = useState(() => localDate(new Date()))
  const [page, setPage] = useState(1), [size, setSize] = useState(20), [jump, setJump] = useState('1')
  const [detail, setDetail] = useState<Device | null>(null), [validation, setValidation] = useState('')
  const rows = (data ?? []).filter(d => (!params.get('device') || String(d.id) === params.get('device')) && (!filters.query || [d.imei, d.device_sim, d.device_name, d.serial_number].some(value => value?.toLowerCase().includes(filters.query))) && (filters.status === 'All' || (filters.status === 'Not Active' ? ['inactive', 'not_active'].includes((d?.status || 'offline').toLowerCase()) : (d?.status || 'offline').toLowerCase() === filters.status.toLowerCase())))
  const pages = Math.max(1, Math.ceil(rows.length / size)), current = Math.min(page, pages)
  const field = { width: { xs: '100%', sm: 220 } }
  const lookup = () => {
    if (!start || !end || start > end) { setValidation('Choose a valid start and end time.'); return }
    setValidation(''); setFilters({ query: query.trim().toLowerCase(), status }); setPage(1)
  }
  const exportHealth = async () => {
    const { utils, writeFile } = await import('xlsx')
    const workbook = utils.book_new()
    utils.book_append_sheet(workbook, utils.aoa_to_sheet([
      ['Imei', 'Device Name', 'Company', 'Device SIM', 'Device Model', 'Last communication time', 'Battery', ...metrics],
      ...rows.map(d => [d.imei ?? '', d.device_name ?? d.serial_number, d.company ?? '', d.device_sim ?? '', d.device_model ?? '', d.last_seen ?? '', d.battery_pct ?? '', ...metrics.map(m => metricValue(d, m))]),
    ]), 'Health Data')
    writeFile(workbook, 'Health Data.xls', { bookType: 'biff8' })
  }
  const liveDetail = detail
    ? data.find(device =>
        String(device.id) === String(detail.id) ||
        String(device.device_id) === String(detail.device_id) ||
        String(device.imei) === String(detail.imei)
      ) ?? detail
    : null
  if (liveDetail) return <HealthDeviceDetail device={liveDetail} onBack={() => setDetail(null)} />
  const onlineCount = rows.filter(d => (d?.status || '').toLowerCase() === 'online').length
  const reportingCount = rows.filter(d => d.heart_rate != null || d.blood_oxygen != null || d.temperature != null || d.step_counter != null).length
  return <Box className="dv-page">
    {!geofenceView && (
      <PageHeader
        eyebrow="Device management"
        title="Health Data"
        subtitle="Vital signs reported by each custody band — heart rate, blood pressure, temperature, SpO₂ and more."
        icon={<HeartPulse />}
        actions={
          <>
            <Button variant="outlined" color="inherit" startIcon={<RefreshCw size={16} />} onClick={reload}>Refresh</Button>
            <Button onClick={() => void exportHealth()} variant="contained" startIcon={<Download size={16} />}>Export Health Data</Button>
          </>
        }
      />
    )}

    <Box className="tg-kpi-grid">
      <Box className="tg-kpi">
        <span className="tg-kpi-label">Devices in view</span>
        <span className="tg-kpi-value">{rows.length}</span>
        <span className="dv-kpi-hint">Matching current filters</span>
      </Box>
      <Box className="tg-kpi">
        <span className="tg-kpi-label">Online</span>
        <span className="tg-kpi-value dv-kpi-value--success">{onlineCount}</span>
        <span className="dv-kpi-hint">Currently connected</span>
      </Box>
      <Box className="tg-kpi">
        <span className="tg-kpi-label">Reporting vitals</span>
        <span className="tg-kpi-value">{reportingCount}</span>
        <span className="dv-kpi-hint">With at least one health reading</span>
      </Box>
    </Box>

    {(error || validation) && <Alert severity="error">{validation || error}</Alert>}

    <Box className="tg-card">
      <Box component="form" className="dv-toolbar" onSubmit={event => { event.preventDefault(); lookup() }}>
        <TextField size="small" label="IMEI / SIM" placeholder="IMEI/SIM" value={query} onChange={e => setQuery(e.target.value)} sx={field} slotProps={{ htmlInput: { 'aria-label': 'IMEI or SIM' }, input: { startAdornment: <InputAdornment position="start"><Search size={16} /></InputAdornment> } }} />
        <TextField select size="small" label="Status" value={status} onChange={e => setStatus(e.target.value)} sx={{ ...field, width: { xs: '100%', sm: 150 } }} slotProps={{ select: { inputProps: { 'aria-label': 'Device status' } } }}>{['All', 'Online', 'Offline', 'Not Active'].map(value => <MenuItem key={value} value={value}>{value}</MenuItem>)}</TextField>
        <TextField select size="small" label="Measurement" value={metric} onChange={e => setMetric(e.target.value)} sx={{ ...field, width: { xs: '100%', sm: 170 } }} slotProps={{ select: { inputProps: { 'aria-label': 'Health measurement' } } }}>{metrics.map(value => <MenuItem key={value} value={value}>{value}</MenuItem>)}</TextField>
        <TextField type="datetime-local" size="small" label="From" value={start} onChange={e => setStart(e.target.value)} sx={{ ...field, width: { xs: '100%', sm: 220 } }} slotProps={{ inputLabel: { shrink: true }, htmlInput: { 'aria-label': 'Health start time' } }} />
        <TextField type="datetime-local" size="small" label="To" value={end} onChange={e => setEnd(e.target.value)} sx={{ ...field, width: { xs: '100%', sm: 220 } }} slotProps={{ inputLabel: { shrink: true }, htmlInput: { 'aria-label': 'Health end time', min: start } }} />
        <Button type="submit" variant="contained">Lookup</Button>
        {geofenceView && <Button onClick={() => void exportHealth()} variant="outlined" startIcon={<Download size={16} />}>Export Health Data</Button>}
      </Box>
      {loading && <Typography role="status" variant="body2" sx={{ px: 2.5, py: 1.5, color: 'text.secondary' }}>Loading devices...</Typography>}
      <DeviceTable devices={rows.slice((current - 1) * size, current * size)} health onHealth={setDetail} onAssign={() => {}} onUnassign={() => {}} />
      <Box className="dv-footer">
        <span className="dv-footer-count">Sum {rows.length} Rows</span>
        <TextField select size="small" value={size} onChange={e => { setSize(Number(e.target.value)); setPage(1) }} slotProps={{ select: { inputProps: { 'aria-label': 'Rows per page' } } }}>{[20, 50, 100].map(value => <MenuItem key={value} value={value}>{value} Rows/Page</MenuItem>)}</TextField>
        {geofenceView && <Button size="small" color="inherit" startIcon={<RefreshCw size={15} />} onClick={reload}>Refresh</Button>}
        <Box className="dv-pager">
          <Button size="small" color="inherit" startIcon={<ChevronLeft size={16} />} disabled={current === 1} onClick={() => setPage(current - 1)}>Previous</Button>
          <span className="dv-pager-label">{current} / {pages}</span>
          <Button size="small" color="inherit" endIcon={<ChevronRight size={16} />} disabled={current === pages} onClick={() => setPage(current + 1)}>Next</Button>
          <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, ml: 1 }}>
            <span>Go to</span>
            <TextField size="small" type="number" value={jump} onChange={e => setJump(e.target.value)} sx={{ width: 72 }} slotProps={{ htmlInput: { min: 1, max: pages, 'aria-label': 'Page number' } }} />
            <Button size="small" variant="outlined" color="inherit" onClick={() => { const value = Number(jump); if (Number.isInteger(value) && value >= 1 && value <= pages) setPage(value) }}>OK</Button>
          </Box>
        </Box>
      </Box>
    </Box>
  </Box>
}
