import { useEffect, useState } from 'react'
import { Box, Button, Checkbox, CircularProgress, TextField, Typography } from '@mui/material'
import { Favorite, MonitorHeart, DirectionsWalk, Bedtime, Thermostat, WaterDrop } from '@mui/icons-material'
import { ArrowLeft, HeartPulse } from 'lucide-react'
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip as ChartTooltip,
  XAxis,
  YAxis,
} from 'recharts'
import type { Device } from '../../services/api'
import {
  getDeviceHealthSummary,
  getHeartRateHistory,
  type DeviceHealthSummary,
  type HealthReading,
} from '../../services/api'
import PageHeader from '../../components/common/PageHeader'
import { statusClassName, statusLabel } from './deviceStatus'
import './devices.css'

const measurements = [
  { name: 'Heart rate', title: 'Heart Rate', unit: 'BPM', color: '#e5484d', icon: Favorite },
  { name: 'Blood pressure', title: 'Blood pressure', unit: 'mmHg', color: '#d9622b', icon: MonitorHeart },
  { name: 'Step counter', title: 'Pedometer data', unit: 'Steps', color: '#0f9f6e', icon: DirectionsWalk },
  { name: 'Sleep', title: 'Sleep data', unit: 'Minutes', color: '#6e56cf', icon: Bedtime },
  { name: 'Temperature', title: 'Temperature', unit: '°C', color: '#c27803', icon: Thermostat },
  { name: 'Blood Oxygen', title: 'Blood Oxygen', unit: '%', color: '#0b7fc7', icon: WaterDrop },
  { name: 'Blood glucose', title: 'Blood glucose', unit: 'mmol/L', color: '#8e4ec6', icon: WaterDrop },
  { name: 'HRV', title: 'Heart rate variability', unit: 'ms', color: '#0f766e', icon: MonitorHeart },
]

interface ChartPoint {
  timestamp: string
  label: string
  value: number
}

function localDate(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function displayValue(value: unknown): string | null {
  if (value == null || value === '') return null
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value)
  }
  if (Array.isArray(value)) {
    return value.map(displayValue).filter((entry): entry is string => entry !== null).join(', ') || null
  }
  if (typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>)
      .filter(([, entry]) => entry != null && entry !== '')
      .map(([key, entry]) => `${key.replaceAll('_', ' ')}: ${displayValue(entry)}`)
      .join(', ') || null
  }
  return null
}

function readingValue(reading: HealthReading, metric: string): number | null {
  if (metric === 'Heart rate') {
    const value = Number(reading.bpm ?? reading.heart_rate)
    return Number.isFinite(value) && value > 0 ? value : null
  }
  if (metric === 'Blood Oxygen') {
    const value = Number(reading.spo2)
    return Number.isFinite(value) && value > 0 ? value : null
  }
  if (metric === 'Blood pressure' && reading.blood_pressure) {
    const value = Number(reading.blood_pressure.split('/')[0])
    return Number.isFinite(value) && value > 0 ? value : null
  }
  return null
}

function HealthChartPanel({
  name,
  title,
  unit,
  imei,
  readings,
  latestValue,
}: {
  name: string
  title: string
  unit: string
  imei: string
  readings: HealthReading[]
  latestValue: string | null
}) {
  const [start, setStart] = useState(localDate(new Date()))
  const [end, setEnd] = useState(localDate(new Date()))
  const [range, setRange] = useState(() => ({ start: localDate(new Date()), end: localDate(new Date()) }))
  const [error, setError] = useState('')
  const points: ChartPoint[] = readings
    .filter((reading) => reading.timestamp)
    .map((reading) => {
      const timestamp = reading.timestamp!
      const date = new Date(timestamp)
      return {
        timestamp,
        label: date.toLocaleString(),
        value: readingValue(reading, name),
      }
    })
    .filter((point): point is ChartPoint =>
      point.value !== null &&
      point.timestamp.slice(0, 10) >= range.start &&
      point.timestamp.slice(0, 10) <= range.end
    )
    .sort((first, second) => Date.parse(first.timestamp) - Date.parse(second.timestamp))

  return (
    <Box component="section" aria-label={`${name} chart`} className="tg-card" sx={{ minWidth: 0 }}>
      <Box
        component="form"
        className="tg-card-header"
        onSubmit={(event) => {
          event.preventDefault()
          if (!start || !end || start > end) {
            setError('Choose a valid date range.')
            return
          }
          setError('')
          setRange({ start, end })
        }}
      >
        <Box sx={{ minWidth: 0 }}>
          <h3 className="tg-card-title">{title}</h3>
          <p className="tg-card-subtitle">
            <Box component="span" sx={{ fontFamily: 'var(--tg-font-mono)' }}>{imei}</Box> · {range.start} to {range.end}
          </p>
        </Box>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'center' }}>
          <Typography component="span" sx={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>{name}</Typography>
          <TextField required type="date" size="small" value={start} onChange={(event) => setStart(event.target.value)} sx={{ width: 160 }} slotProps={{ htmlInput: { 'aria-label': `${name} start date` } }} />
          <TextField required type="date" size="small" value={end} onChange={(event) => setEnd(event.target.value)} sx={{ width: 160 }} slotProps={{ htmlInput: { min: start, 'aria-label': `${name} end date` } }} />
          <Button type="submit" variant="outlined" size="small" sx={{ height: 38 }}>Lookup</Button>
        </Box>
      </Box>
      {error && <Typography role="alert" color="error" variant="body2" sx={{ px: 2.5, pt: 1.5 }}>{error}</Typography>}
      <Box sx={{ height: 300, position: 'relative', p: 2.5, pl: 5 }}>
        <Typography sx={{ position: 'absolute', left: 12, top: '50%', writingMode: 'vertical-rl', transform: 'translateY(-50%) rotate(180deg)', fontSize: 11, fontWeight: 600, color: 'text.secondary' }}>{unit}</Typography>
        {points.length > 0 ? (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={points} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#eef2f6" vertical={false} />
              <XAxis dataKey="label" hide />
              <YAxis width={42} tick={{ fontSize: 11, fill: '#6b7a8c' }} axisLine={false} tickLine={false} />
              <ChartTooltip />
              <Line type="monotone" dataKey="value" stroke="#0b7fc7" strokeWidth={2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        ) : (
          <Box className="tg-empty" sx={{ height: '100%', py: 0 }}>
            <span className="tg-empty-icon"><HeartPulse size={22} /></span>
            {latestValue && <span className="tg-empty-title">Latest: {latestValue}</span>}
            <Typography role="status" component="span" className="tg-empty-text">
              {latestValue ? 'The API has no history for this metric.' : 'No readings returned by the API.'}
            </Typography>
          </Box>
        )}
      </Box>
    </Box>
  )
}

export default function HealthDeviceDetail({ device, onBack }: { device: Device; onBack: () => void }) {
  const [visible, setVisible] = useState(['Heart rate', 'Step counter', 'Temperature', 'Blood Oxygen'])
  const [summary, setSummary] = useState<DeviceHealthSummary | null>(null)
  const [readings, setReadings] = useState<HealthReading[]>([])
  const [loading, setLoading] = useState(true)
  const [healthError, setHealthError] = useState('')

  useEffect(() => {
    let active = true
    setLoading(true)
    setHealthError('')
    Promise.allSettled([
      getDeviceHealthSummary(device.device_id ?? device.imei ?? device.id),
      getHeartRateHistory(device.device_id ?? device.imei ?? device.id, 500),
    ]).then(([summaryResult, historyResult]) => {
      if (!active) return
      const errors: string[] = []
      if (summaryResult.status === 'fulfilled') setSummary(summaryResult.value)
      else errors.push(summaryResult.reason instanceof Error ? summaryResult.reason.message : 'Unable to load health summary.')
      if (historyResult.status === 'fulfilled') setReadings(historyResult.value)
      else errors.push(historyResult.reason instanceof Error ? historyResult.reason.message : 'Unable to load health history.')
      setHealthError(errors.join(' '))
      setLoading(false)
    })
    return () => { active = false }
  }, [device.device_id, device.imei, device.id])

  const info: Array<[string, unknown]> = [
    ['Device Name', device.device_name ?? device.serial_number],
    ['Model', device.device_model],
    ['IMEI', device.imei],
    ['Company', device.company],
    ['SIM', device.device_sim],
    ['Status', device.status],
    ['Last communication', device.last_packet_received ?? device.last_seen],
  ]
  const metricValues: Record<string, unknown> = {
    'Heart rate': device.heart_rate ?? summary?.current_pulse_bpm ?? summary?.heart_rate,
    'Blood pressure': device.blood_pressure ?? summary?.blood_pressure,
    'Step counter': device.step_counter ?? device.steps ?? summary?.today_steps ?? summary?.steps,
    Sleep: device.sleep ?? summary?.sleep,
    Temperature: device.temperature ?? summary?.temperature,
    'Blood Oxygen': device.blood_oxygen ?? summary?.blood_oxygen ?? summary?.spo2,
    'Blood glucose': device.blood_glucose ?? summary?.blood_glucose ?? summary?.glucose_mmol_l,
    HRV: device.hrv ?? summary?.hrv,
  }
  const latestVitals = Object.entries(metricValues)
    .map(([label, value]) => [label, displayValue(value)] as const)
    .filter((entry): entry is readonly [string, string] => entry[1] !== null)
  const telemetryDetails: Array<[string, unknown]> = [
    ['Battery', device.battery_pct != null ? `${device.battery_pct}%` : null],
    ['Battery status', device.battery_status],
    ['Charging', device.is_charging ?? device.charging],
    ['Connection', device.connection_status ?? device.status],
    ['TCP connected', device.tcp_connected],
    ['GPS status', device.gps_status],
    ['GPS source', device.gps_source ?? device.gps_fix_source],
    ['GPS fix time', device.gps_update_time ?? device.last_valid_gps_time],
    ['Last packet', device.last_packet_received ?? device.last_seen],
    ['Latitude', device.last_latitude ?? device.latitude],
    ['Longitude', device.last_longitude ?? device.longitude],
    ['Speed', device.speed_kmh != null ? `${device.speed_kmh} km/h` : null],
    ['Direction', device.direction_deg ?? device.heading],
    ['Satellites', device.satellites],
    ['Signal', device.signal_percent ?? device.gsm_signal],
    ['Altitude', device.altitude_m],
    ['Mileage', device.mileage_km],
    ['Rolls', device.rolls],
    ['Alarms', device.alarms],
    ['Cell MCC/MNC', device.cell_mcc != null || device.cell_mnc != null ? `${device.cell_mcc ?? '—'}/${device.cell_mnc ?? '—'}` : null],
    ['Cell data', device.cells],
    ['Wi-Fi', device.wifi],
    ['Nearby Wi-Fi', device.nearby_wifi_count],
    ['Sleep report', device.sleep_report ?? summary?.sleep_report],
    ['Sleep (all day)', device.sleep_allday ?? summary?.sleep_allday],
  ]
    .map(([label, value]) => [label, displayValue(value)] as [string, string | null])
    .filter((entry): entry is [string, string] => entry[1] !== null)

  const summaryStats = summary
    ? ([
        ['Average heart rate', summary.average_bpm],
        ['Maximum heart rate', summary.max_bpm],
        ['Minimum heart rate', summary.min_bpm],
        ['Readings', readings.length],
      ] as Array<[string, unknown]>).filter(([, value]) => value != null)
    : []

  return (
    <Box className="dv-page">
      <Box sx={{ mb: '-12px' }}>
        <Button onClick={onBack} color="inherit" size="small" startIcon={<ArrowLeft size={16} />} sx={{ color: 'text.secondary' }}>
          Back to Health Data
        </Button>
      </Box>

      <PageHeader
        eyebrow="Health data"
        title={displayValue(device.device_name ?? device.serial_number) ?? 'Device'}
        subtitle={<>IMEI <Box component="span" sx={{ fontFamily: 'var(--tg-font-mono)' }}>{device.imei ?? '—'}</Box>{device.company ? ` · ${device.company}` : ''}</>}
        icon={<HeartPulse />}
        actions={<span className={statusClassName(device.status)}>{statusLabel(device.status)}</span>}
      />

      {healthError && <Typography role="alert" color="error" variant="body2">{healthError}</Typography>}

      <Box className="tg-card">
        <Box className="tg-card-header">
          <Box>
            <h2 className="tg-card-title">Device</h2>
            <p className="tg-card-subtitle">Identity and connectivity</p>
          </Box>
          {loading && <CircularProgress size={18} />}
        </Box>
        <Box className="tg-card-body">
          <dl className="dv-dl">
            {info.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd style={label === 'IMEI' || label === 'SIM' ? { fontFamily: 'var(--tg-font-mono)', fontSize: '0.82rem' } : undefined}>
                  {label === 'Status' ? <span className={statusClassName(device.status)}>{displayValue(value) ?? '—'}</span> : displayValue(value) ?? '—'}
                </dd>
              </div>
            ))}
          </dl>
        </Box>
      </Box>

      {summaryStats.length > 0 && (
        <Box className="tg-kpi-grid">
          {summaryStats.map(([label, value]) => (
            <Box key={label} className="tg-kpi">
              <span className="tg-kpi-label">{label}</span>
              <span className="tg-kpi-value">{displayValue(value) ?? '—'}</span>
            </Box>
          ))}
        </Box>
      )}

      {latestVitals.length > 0 && (
        <Box className="tg-card">
          <Box className="tg-card-header">
            <Box>
              <h2 className="tg-card-title">Latest vitals</h2>
              <p className="tg-card-subtitle">Most recent value reported for each measurement</p>
            </Box>
          </Box>
          <Box className="tg-card-body">
            <dl className="dv-dl">
              {latestVitals.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd style={{ fontSize: '1.05rem', fontWeight: 600 }}>{value}</dd>
                </div>
              ))}
            </dl>
          </Box>
        </Box>
      )}

      {telemetryDetails.length > 0 && (
        <Box className="tg-card">
          <Box className="tg-card-header">
            <Box>
              <h2 className="tg-card-title">Telemetry</h2>
              <p className="tg-card-subtitle">Battery, GPS, network and sensor details</p>
            </Box>
          </Box>
          <Box className="tg-card-body">
            <dl className="dv-dl dv-dl--compact">
              {telemetryDetails.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{displayValue(value) ?? '—'}</dd>
                </div>
              ))}
            </dl>
          </Box>
        </Box>
      )}

      <Box className="tg-card">
        <Box className="tg-card-header">
          <Box>
            <h2 className="tg-card-title">Health Data</h2>
            <p className="tg-card-subtitle">Choose which measurement charts to show</p>
          </Box>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
            {measurements.map((measurement) => {
              const on = visible.includes(measurement.name)
              return (
                <Box component="label" key={measurement.name} className={`dv-pill-toggle${on ? ' dv-pill-toggle--on' : ''}`}>
                  <Checkbox size="small" checked={on} onChange={(event) => setVisible((current) => event.target.checked ? [...current, measurement.name] : current.filter((value) => value !== measurement.name))} slotProps={{ input: { 'aria-label': `Show ${measurement.name} chart` } }} sx={{ p: 0.5 }} />
                  {measurement.name}
                </Box>
              )
            })}
          </Box>
        </Box>
        <Box className="tg-card-body">
          <Box className="dv-metric-grid">
            {measurements.map((measurement) => (
              <Button
                key={measurement.name}
                className="dv-metric-tile"
                onClick={() => document.getElementById(`health-${measurement.name.replaceAll(' ', '-')}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                disabled={!visible.includes(measurement.name)}
              >
                <Box component="span" className="dv-metric-icon" sx={{ color: measurement.color, bgcolor: `${measurement.color}14` }}>
                  <measurement.icon sx={{ fontSize: 22 }} />
                </Box>
                <Box component="span" sx={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                  <span>{measurement.name}</span>
                  <Box component="span" sx={{ fontSize: 12, fontWeight: 500, color: 'text.secondary' }}>
                    {displayValue(metricValues[measurement.name]) ?? measurement.unit}
                  </Box>
                </Box>
              </Button>
            ))}
          </Box>
        </Box>
      </Box>

      <Box className="dv-chart-grid">
        {measurements.filter((measurement) => visible.includes(measurement.name)).map((measurement) => (
          <Box key={measurement.name} id={`health-${measurement.name.replaceAll(' ', '-')}`} sx={{ minWidth: 0, scrollMarginTop: 80 }}>
            <HealthChartPanel
              {...measurement}
              imei={device.imei ?? device.serial_number}
              readings={readings}
              latestValue={displayValue(metricValues[measurement.name])}
            />
          </Box>
        ))}
      </Box>
    </Box>
  )
}
