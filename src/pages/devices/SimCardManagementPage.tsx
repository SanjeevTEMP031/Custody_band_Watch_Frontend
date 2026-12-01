import { useState, useMemo } from 'react'
import DeviceSectionNav from '../../components/layout/DeviceSectionNav'
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  InputAdornment,
  InputLabel,
  LinearProgress,
  MenuItem,
  Select,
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
  CreditCard,
  Download,
  Plus,
  Search,
  Lock,
  Unlock,
} from 'lucide-react'
import PageHeader from '../../components/common/PageHeader'
import { statusClassName } from './deviceStatus'
import './devices.css'

export interface SimCardRecord {
  id: number
  iccid: string
  phone_number: string
  imei: string
  device_name: string
  company: string
  carrier: string
  plan_data_gb: number
  used_data_gb: number
  activation_date: string
  expiration_date: string
  status: 'Normal' | 'Expired' | 'Suspended' | 'Not Activated'
  locked: boolean
}

const initialSimCards: SimCardRecord[] = []

export default function SimCardManagementPage() {
  const [simCards, setSimCards] = useState<SimCardRecord[]>(initialSimCards)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<string>('All')
  const [companyFilter, setCompanyFilter] = useState<string>('All')
  const [selectedSim, setSelectedSim] = useState<SimCardRecord | null>(null)
  const [isAddOpen, setIsAddOpen] = useState(false)
  const [isRechargeOpen, setIsRechargeOpen] = useState(false)
  const [isApnOpen, setIsApnOpen] = useState(false)
  const [notice, setNotice] = useState('')

  // New SIM form state
  const [newIccid, setNewIccid] = useState('')
  const [newPhone, setNewPhone] = useState('')
  const [newImei, setNewImei] = useState('')
  const [newCarrier, setNewCarrier] = useState('Airtel IoT Enterprise')
  const [newPlan, setNewPlan] = useState('10')
  const [rechargeGb, setRechargeGb] = useState('5')

  const companies = useMemo(() => {
    return ['All', ...new Set(simCards.map(s => s.company))]
  }, [simCards])

  const filteredSims = useMemo(() => {
    return simCards.filter(sim => {
      const q = search.trim().toLowerCase()
      const matchesSearch =
        !q ||
        sim.iccid.toLowerCase().includes(q) ||
        sim.phone_number.toLowerCase().includes(q) ||
        sim.imei.toLowerCase().includes(q) ||
        sim.device_name.toLowerCase().includes(q)

      const matchesStatus = statusFilter === 'All' || sim.status === statusFilter
      const matchesCompany = companyFilter === 'All' || sim.company === companyFilter

      return matchesSearch && matchesStatus && matchesCompany
    })
  }, [simCards, search, statusFilter, companyFilter])

  // KPI Metrics
  const totalSims = simCards.length
  const activeSims = simCards.filter(s => s.status === 'Normal').length
  const expiredSims = simCards.filter(s => s.status === 'Expired').length

  // Toggle card lock
  const toggleLock = (id: number) => {
    setSimCards(curr =>
      curr.map(s => (s.id === id ? { ...s, locked: !s.locked } : s))
    )
    const card = simCards.find(s => s.id === id)
    setNotice('SIM Card ' + (card?.iccid || '') + ' lock state toggled.')
  }

  // Handle Add SIM
  const handleAddSim = (e: React.FormEvent) => {
    e.preventDefault()
    if (!newIccid) return
    const newRecord: SimCardRecord = {
      id: Date.now(),
      iccid: newIccid,
      phone_number: newPhone || '+91 98000 00000',
      imei: newImei,
      device_name: newImei ? ('Band #' + newImei) : 'Unassigned SIM',
      company: 'TrackGuard 360',
      carrier: newCarrier,
      plan_data_gb: Number(newPlan) || 10,
      used_data_gb: 0,
      activation_date: new Date().toISOString().split('T')[0],
      expiration_date: new Date(Date.now() + 365 * 24 * 3600 * 1000).toISOString().split('T')[0],
      status: 'Normal',
      locked: false,
    }
    setSimCards(curr => [newRecord, ...curr])
    setIsAddOpen(false)
    setNewIccid('')
    setNewPhone('')
    setNewImei('')
    setNotice('Successfully added SIM Card ' + newRecord.iccid + ' to inventory.')
  }

  // Handle Recharge
  const handleRecharge = () => {
    if (!selectedSim) return
    const addGb = Number(rechargeGb) || 5
    setSimCards(curr =>
      curr.map(s =>
        s.id === selectedSim.id
          ? {
              ...s,
              plan_data_gb: s.plan_data_gb + addGb,
              status: 'Normal',
              expiration_date: new Date(Date.now() + 365 * 24 * 3600 * 1000).toISOString().split('T')[0],
            }
          : s
      )
    )
    setIsRechargeOpen(false)
    setNotice('Added ' + addGb + ' GB data package to ' + selectedSim.iccid + '.')
  }

  // Export to Excel
  const exportSims = async () => {
    try {
      const { utils, writeFile } = await import('xlsx')
      const rows = filteredSims.map(s => ({
        'ICCID': s.iccid,
        'Phone Number': s.phone_number,
        'Bound IMEI': s.imei || 'Unassigned',
        'Device Name': s.device_name,
        'Company': s.company,
        'Carrier': s.carrier,
        'Total Data (GB)': s.plan_data_gb,
        'Used Data (GB)': s.used_data_gb,
        'Activation Date': s.activation_date,
        'Expiration Date': s.expiration_date,
        'Status': s.status,
        'Card Locked': s.locked ? 'Yes' : 'No',
      }))
      const ws = utils.json_to_sheet(rows)
      const wb = utils.book_new()
      utils.book_append_sheet(wb, ws, 'SIM Cards')
      writeFile(wb, 'TrackGuard_360_SIM_Cards_Inventory.xlsx')
      setNotice('SIM card inventory exported to Excel.')
    } catch {
      setNotice('Unable to export Excel spreadsheet.')
    }
  }

  return (
    <Box className="dv-page">
      <PageHeader
        eyebrow="Device management"
        title="SIM Card Management"
        subtitle="For distributors to manage IoT SIM cards bound to custody tracking bands."
        icon={<CreditCard />}
        actions={
          <>
            <Button
              variant="outlined"
              color="inherit"
              startIcon={<Download size={16} />}
              onClick={exportSims}
            >
              Export Excel
            </Button>
            <Button
              variant="contained"
              startIcon={<Plus size={16} />}
              onClick={() => setIsAddOpen(true)}
            >
              Add SIM Card
            </Button>
          </>
        }
      >
        <Box className="dv-section-nav"><DeviceSectionNav /></Box>
      </PageHeader>

      {notice && (
        <Alert severity="success" onClose={() => setNotice('')}>
          {notice}
        </Alert>
      )}

      {/* KPI Cards */}
      <Box className="tg-kpi-grid">
        <Box className="tg-kpi">
          <span className="tg-kpi-label">Total SIM cards</span>
          <span className="tg-kpi-value">{totalSims}</span>
          <span className="dv-kpi-hint">Bound &amp; stock SIMs</span>
        </Box>
        <Box className="tg-kpi">
          <span className="tg-kpi-label">Normal / active</span>
          <span className="tg-kpi-value dv-kpi-value--success">{activeSims}</span>
          <span className="dv-kpi-hint">Live 4G LTE telemetry</span>
        </Box>
        <Box className="tg-kpi">
          <span className="tg-kpi-label">Expired / attention</span>
          <span className={`tg-kpi-value${expiredSims > 0 ? ' dv-kpi-value--danger' : ''}`}>{expiredSims}</span>
          <span className="dv-kpi-hint">Require data renewal</span>
        </Box>
      </Box>

      <Box className="tg-card">
        {/* Filter / Search Bar */}
        <Box className="dv-toolbar">
          <TextField
            size="small"
            placeholder="Search by ICCID, Phone, or IMEI..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            sx={{ width: { xs: '100%', sm: 300 } }}
            slotProps={{
              input: {
                startAdornment: <InputAdornment position="start"><Search size={16} /></InputAdornment>,
              },
            }}
          />

          <FormControl size="small" sx={{ minWidth: 160 }}>
            <InputLabel>Status</InputLabel>
            <Select
              value={statusFilter}
              label="Status"
              onChange={e => setStatusFilter(e.target.value)}
            >
              <MenuItem value="All">All Statuses</MenuItem>
              <MenuItem value="Normal">Normal (Active)</MenuItem>
              <MenuItem value="Not Activated">Not Activated</MenuItem>
              <MenuItem value="Expired">Expired</MenuItem>
              <MenuItem value="Suspended">Suspended</MenuItem>
            </Select>
          </FormControl>

          <FormControl size="small" sx={{ minWidth: 180 }}>
            <InputLabel>Belongs Company</InputLabel>
            <Select
              value={companyFilter}
              label="Belongs Company"
              onChange={e => setCompanyFilter(e.target.value)}
            >
              {companies.map(c => (
                <MenuItem key={c} value={c}>{c}</MenuItem>
              ))}
            </Select>
          </FormControl>

          <Box className="dv-toolbar-spacer" />
          <Button
            color="inherit"
            onClick={() => { setSearch(''); setStatusFilter('All'); setCompanyFilter('All') }}
            sx={{ color: 'text.secondary' }}
          >
            Reset Filters
          </Button>
        </Box>

        {/* Main SIM Cards Table */}
        <Box className="dv-table-scroll">
          <Table sx={{ minWidth: 1100, '& .MuiTableBody-root .MuiTableRow-root': { height: 60 } }}>
            <TableHead>
              <TableRow>
                <TableCell>SIM ICCID</TableCell>
                <TableCell>Phone number</TableCell>
                <TableCell>Bound device / IMEI</TableCell>
                <TableCell>Carrier</TableCell>
                <TableCell sx={{ width: 170 }}>Data usage (GB)</TableCell>
                <TableCell>Activation</TableCell>
                <TableCell>Expiration</TableCell>
                <TableCell>Status</TableCell>
                <TableCell sx={{ textAlign: 'right' }}>Operations</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {filteredSims.map(sim => {
                const usagePct = Math.min(100, Math.round((sim.used_data_gb / sim.plan_data_gb) * 100))
                const isExpired = sim.status === 'Expired'

                return (
                  <TableRow key={sim.id} hover>
                    <TableCell>
                      <span className="dv-mono">{sim.iccid}</span>
                    </TableCell>
                    <TableCell sx={{ fontSize: 13, color: 'text.secondary' }}>
                      {sim.phone_number}
                    </TableCell>
                    <TableCell sx={{ fontSize: 13 }}>
                      <div className="dv-strong">{sim.device_name}</div>
                      <div className="dv-mono" style={{ fontSize: 11.5, color: 'var(--tg-text-muted)' }}>{sim.imei || '—'}</div>
                    </TableCell>
                    <TableCell sx={{ fontSize: 13, color: 'text.secondary' }}>
                      {sim.carrier}
                    </TableCell>
                    <TableCell>
                      <Box sx={{ width: '100%' }}>
                        <Box sx={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, mb: 0.5, fontVariantNumeric: 'tabular-nums' }}>
                          <span>{sim.used_data_gb} GB</span>
                          <span style={{ color: 'var(--tg-text-muted)' }}>{sim.plan_data_gb} GB</span>
                        </Box>
                        <LinearProgress
                          variant="determinate"
                          value={usagePct}
                          sx={{
                            height: 6,
                            borderRadius: 3,
                            bgcolor: 'var(--tg-surface-sunken)',
                            '& .MuiLinearProgress-bar': {
                              borderRadius: 3,
                              bgcolor: usagePct > 90 ? 'var(--tg-danger)' : usagePct > 70 ? 'var(--tg-warning)' : 'var(--tg-success)',
                            },
                          }}
                        />
                      </Box>
                    </TableCell>
                    <TableCell sx={{ fontSize: 12.5, color: 'text.secondary' }}>{sim.activation_date}</TableCell>
                    <TableCell sx={{ fontSize: 12.5, color: isExpired ? 'error.main' : 'text.secondary', fontWeight: isExpired ? 600 : 400 }}>
                      {sim.expiration_date}
                    </TableCell>
                    <TableCell>
                      <span className={statusClassName(sim.status)}>{sim.status}</span>
                    </TableCell>
                    <TableCell sx={{ textAlign: 'right' }}>
                      <Stack direction="row" spacing={0.75} sx={{ justifyContent: 'flex-end' }}>
                        <Button
                          size="small"
                          variant="outlined"
                          color="inherit"
                          onClick={() => { setSelectedSim(sim); setIsRechargeOpen(true) }}
                          sx={{ minWidth: 0 }}
                        >
                          Renew
                        </Button>
                        <Button
                          size="small"
                          variant="outlined"
                          color={sim.locked ? 'warning' : 'inherit'}
                          onClick={() => toggleLock(sim.id)}
                          sx={{ minWidth: 0, px: 1 }}
                          title={sim.locked ? 'Unlock Card' : 'Lock Card'}
                          aria-label={sim.locked ? 'Unlock Card' : 'Lock Card'}
                        >
                          {sim.locked ? <Lock size={14} /> : <Unlock size={14} />}
                        </Button>
                        <Button
                          size="small"
                          variant="text"
                          color="inherit"
                          onClick={() => { setSelectedSim(sim); setIsApnOpen(true) }}
                          sx={{ minWidth: 0, color: 'text.secondary' }}
                        >
                          APN
                        </Button>
                      </Stack>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
          {filteredSims.length === 0 && (
            <Box className="tg-empty">
              <span className="tg-empty-icon"><CreditCard size={22} /></span>
              <span className="tg-empty-title">No SIM cards</span>
              <span className="tg-empty-text">No SIM cards match the selected query.</span>
            </Box>
          )}
        </Box>
      </Box>


      {/* Add SIM Dialog */}
      <Dialog open={isAddOpen} onClose={() => setIsAddOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>Add SIM Card to Inventory</DialogTitle>
        <Box component="form" onSubmit={handleAddSim}>
          <DialogContent dividers sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <TextField
              required
              fullWidth
              size="small"
              label="SIM ICCID Number"
              placeholder="e.g. 8991404018309550012F"
              value={newIccid}
              onChange={e => setNewIccid(e.target.value)}
            />
            <TextField
              fullWidth
              size="small"
              label="Mobile Phone Number (MSISDN)"
              placeholder="e.g. +91 98765 43210"
              value={newPhone}
              onChange={e => setNewPhone(e.target.value)}
            />
            <TextField
              fullWidth
              size="small"
              label="Bound Device IMEI (Optional)"
              placeholder="15-digit hardware band IMEI"
              value={newImei}
              onChange={e => setNewImei(e.target.value)}
            />
            <FormControl size="small" fullWidth>
              <InputLabel>Telecom Carrier</InputLabel>
              <Select
                value={newCarrier}
                label="Telecom Carrier"
                onChange={e => setNewCarrier(e.target.value)}
              >
                <MenuItem value="Airtel IoT Enterprise">Airtel IoT Enterprise</MenuItem>
                <MenuItem value="Jio Enterprise IoT">Jio Enterprise IoT</MenuItem>
                <MenuItem value="Vodafone Idea IoT">Vodafone Idea IoT</MenuItem>
                <MenuItem value="China Mobile IoT">China Mobile IoT</MenuItem>
              </Select>
            </FormControl>
            <TextField
              fullWidth
              size="small"
              label="Data Plan (GB)"
              type="number"
              value={newPlan}
              onChange={e => setNewPlan(e.target.value)}
            />
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setIsAddOpen(false)}>Cancel</Button>
            <Button type="submit" variant="contained">
              Add SIM
            </Button>
          </DialogActions>
        </Box>
      </Dialog>

      {/* Renew / Recharge Plan Dialog */}
      <Dialog open={isRechargeOpen} onClose={() => setIsRechargeOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle>Renew Data Package</DialogTitle>
        <DialogContent dividers sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
          <Typography variant="body2">
            Target ICCID: <strong>{selectedSim?.iccid}</strong>
          </Typography>
          <Typography variant="body2">
            Current Plan: <strong>{selectedSim?.plan_data_gb} GB</strong> ({selectedSim?.status})
          </Typography>
          <TextField
            fullWidth
            size="small"
            label="Additional Data (GB)"
            type="number"
            value={rechargeGb}
            onChange={e => setRechargeGb(e.target.value)}
            sx={{ mt: 1 }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setIsRechargeOpen(false)}>Cancel</Button>
          <Button variant="contained" onClick={handleRecharge}>
            Confirm Renewal
          </Button>
        </DialogActions>
      </Dialog>

      {/* APN Details Dialog */}
      <Dialog open={isApnOpen} onClose={() => setIsApnOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle>SIM Card &amp; APN Profile</DialogTitle>
        <DialogContent dividers sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
          <Typography variant="body2"><strong>ICCID:</strong> {selectedSim?.iccid}</Typography>
          <Typography variant="body2"><strong>MSISDN:</strong> {selectedSim?.phone_number}</Typography>
          <Typography variant="body2"><strong>Operator:</strong> {selectedSim?.carrier}</Typography>
          <Typography variant="body2"><strong>APN:</strong> iot.airtel.in / jionet (Auto-detected)</Typography>
          <Typography variant="body2"><strong>IP Protocol:</strong> IPv4 / IPv6 Dual Stack</Typography>
          <Typography variant="body2"><strong>Roaming:</strong> Domestic Enabled</Typography>
          <Typography variant="body2"><strong>Card Lock:</strong> {selectedSim?.locked ? 'Locked to IMEI' : 'Unlocked'}</Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setIsApnOpen(false)}>Close</Button>
        </DialogActions>
      </Dialog>
    </Box>
  )
}
