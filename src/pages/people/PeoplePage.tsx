import { useCallback, useMemo, useState } from 'react'
import { Box, InputAdornment, Table, TableBody, TableCell, TableHead, TableRow, TextField } from '@mui/material'
import { Search, UserSearch, Users } from 'lucide-react'
import ApiFeedback from '../../components/common/ApiFeedback'
import PageHeader from '../../components/common/PageHeader'
import { useApiData } from '../../hooks/useApiData'
import { listDevices, listPeople, type CustodyPerson, type Device } from '../../services/api'
import { statusClassName, statusLabel } from '../devices/deviceStatus'

const mono = { fontFamily: 'var(--tg-font-mono)', fontSize: '0.8rem', color: 'text.primary' }
const muted = { color: 'text.disabled' }

function PeoplePage() {
  const [search, setSearch] = useState('')
  const loadPeople = useCallback(async () => {
    const [people, devices] = await Promise.all([listPeople(0, 500), listDevices(0, 500)])
    return { people, devices }
  }, [])
  const { data, loading, error } = useApiData(loadPeople)
  const people = useMemo(() => {
    if (!data) return []
    const query = search.trim().toLocaleLowerCase()
    return data.people.filter((person) => !query
      || person.full_name.toLocaleLowerCase().includes(query)
      || person.reference_no.toLocaleLowerCase().includes(query))
  }, [data, search])

  const deviceForPerson = (person: CustodyPerson): Device | undefined =>
    data?.devices.find((device) => device.custody_person_id === person.id)

  // Summary figures (display only)
  const totalPeople = data?.people.length ?? 0
  const withDevice = data ? data.people.filter((person) => deviceForPerson(person) !== undefined).length : 0
  const onlineDevices = data
    ? data.people.filter((person) => (deviceForPerson(person)?.status || '').toLowerCase() === 'online').length
    : 0

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
      <PageHeader
        eyebrow="Custody"
        title="People Management"
        subtitle="People and assigned tracking device details from the API"
        icon={<Users />}
        actions={
          <TextField
            size="small"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search people"
            sx={{ width: { xs: '100%', sm: 280 } }}
            slotProps={{
              htmlInput: { 'aria-label': 'Search people' },
              input: { startAdornment: <InputAdornment position="start"><Search size={16} /></InputAdornment> },
            }}
          />
        }
      />

      <Box className="tg-kpi-grid">
        <Box className="tg-kpi">
          <span className="tg-kpi-label">People</span>
          <span className="tg-kpi-value">{totalPeople}</span>
        </Box>
        <Box className="tg-kpi">
          <span className="tg-kpi-label">With assigned device</span>
          <span className="tg-kpi-value">{withDevice}</span>
        </Box>
        <Box className="tg-kpi">
          <span className="tg-kpi-label">Device online</span>
          <span className="tg-kpi-value" style={{ color: 'var(--tg-success)' }}>{onlineDevices}</span>
        </Box>
      </Box>

      <Box className="tg-card">
        <Box className="tg-card-header">
          <Box>
            <h2 className="tg-card-title">All people</h2>
            <p className="tg-card-subtitle">{data ? `${people.length} of ${totalPeople} shown` : 'Loading…'}</p>
          </Box>
        </Box>
        <Box sx={{ overflowX: 'auto' }}>
          <Table sx={{ minWidth: 980, '& .MuiTableBody-root .MuiTableRow-root': { height: 60 }, '& .MuiTableCell-root': { whiteSpace: 'nowrap' } }}>
            <TableHead>
              <TableRow>
                <TableCell>Name</TableCell>
                <TableCell>Reference No.</TableCell>
                <TableCell>Date of Birth</TableCell>
                <TableCell>Status</TableCell>
                <TableCell>Device Serial</TableCell>
                <TableCell>IMEI</TableCell>
                <TableCell align="right">Battery</TableCell>
                <TableCell>Last Seen</TableCell>
                <TableCell>Last Location</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {people.map((person) => {
                const device = deviceForPerson(person)
                return (
                  <TableRow key={person.id} hover>
                    <TableCell>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                        <Box sx={{ width: 34, height: 34, flex: '0 0 34px', borderRadius: '50%', display: 'grid', placeItems: 'center', bgcolor: 'var(--tg-primary-soft)', color: 'var(--tg-primary)', fontWeight: 700, fontSize: 12.5 }}>
                          {person.full_name.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase()}
                        </Box>
                        <Box component="span" sx={{ fontWeight: 600, color: 'text.primary' }}>{person.full_name}</Box>
                      </Box>
                    </TableCell>
                    <TableCell sx={mono}>{person.reference_no}</TableCell>
                    <TableCell sx={person.date_of_birth ? undefined : muted}>{person.date_of_birth ?? '—'}</TableCell>
                    <TableCell><span className={statusClassName(person.status)}>{statusLabel(person.status, '—')}</span></TableCell>
                    <TableCell sx={device?.serial_number ? undefined : muted}>{device?.serial_number ?? '—'}</TableCell>
                    <TableCell sx={device?.imei ? mono : muted}>{device?.imei ?? '—'}</TableCell>
                    <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums', ...(device?.battery_pct == null ? muted : {}) }}>{device?.battery_pct == null ? '—' : `${device.battery_pct}%`}</TableCell>
                    <TableCell sx={device?.last_seen ? { color: 'text.secondary' } : muted}>{device?.last_seen ? new Date(device.last_seen).toLocaleString() : '—'}</TableCell>
                    <TableCell sx={device?.last_latitude != null && device.last_longitude != null ? { ...mono, color: 'text.secondary' } : muted}>
                      {device?.last_latitude != null && device.last_longitude != null
                        ? `${device.last_latitude}, ${device.last_longitude}`
                        : '—'}
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
          {data && people.length === 0 && (
            <Box className="tg-empty">
              <span className="tg-empty-icon"><UserSearch size={22} /></span>
              <span className="tg-empty-title">{search ? 'No matches' : 'No people yet'}</span>
              <span className="tg-empty-text">{search ? 'No people match your search.' : 'No people returned by the API.'}</span>
            </Box>
          )}
          {!data && <Box sx={{ px: 2.5 }}><ApiFeedback loading={loading} error={error} empty={false} emptyMessage="" /></Box>}
        </Box>
      </Box>
    </Box>
  )
}

export default PeoplePage
