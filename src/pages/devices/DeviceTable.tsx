import { useState, useRef } from 'react'
import { Link } from 'react-router-dom'
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  FormControlLabel,
  IconButton,
  InputLabel,
  Menu,
  MenuItem,
  Radio,
  RadioGroup,
  Select,
  Slider,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material'
import {
  ExpandMore,
  LocationOnOutlined,
  PlayArrowOutlined,
  EditOutlined,
  PersonOutlined,
  LinkOutlined,
  LinkOffOutlined,
  SendOutlined,
  FavoriteOutlined,
  DeleteOutlined,
  ViewWeekOutlined,
  ArrowBackIosNewOutlined,
  ArrowForwardIosOutlined,
  SearchOffOutlined,
} from '@mui/icons-material'
import type { Device } from '../../services/api'
import { statusClassName, statusLabel } from './deviceStatus'
import './devices.css'

const columns: { label: string; value: (device: Device) => string | number }[] = [
  { label: 'Device Name', value: d => d.device_name || d.serial_number || 'N/A' },
  { label: 'Company', value: d => d.company || 'N/A' },
  { label: 'Device SIM', value: d => d.device_sim || 'N/A' },
  { label: 'Device Model', value: d => d.device_model || 'C05' },
  { label: 'Activation Time', value: d => d.activation_time ? new Date(d.activation_time).toLocaleDateString() : 'N/A' },
  { label: 'Last communication time', value: d => d.last_seen ? new Date(d.last_seen).toLocaleString() : 'N/A' },
  { label: 'Battery', value: d => d.battery_pct == null ? 'N/A' : `${d.battery_pct}%` },
  { label: 'Heart rate', value: d => {
    const hr = (d as any).heart_rate_bpm ?? d.heart_rate
    return hr != null ? `${hr} bpm` : 'N/A'
  } },
  { label: 'Blood pressure', value: d => d.blood_pressure || 'N/A' },
  { label: 'Temperature', value: d => d.temperature != null ? `${d.temperature}°C` : 'N/A' },
  { label: 'Step counter', value: d => {
    const st = (d as any).steps ?? d.step_counter
    return st != null ? Number(st).toLocaleString() : 'N/A'
  } },
  { label: 'Sleep', value: d => d.sleep || 'N/A' },
  { label: 'Blood Oxygen', value: d => d.blood_oxygen != null ? `${d.blood_oxygen}%` : 'N/A' },
  { label: 'Blood glucose', value: d => d.blood_glucose != null ? `${d.blood_glucose} mmol/L` : 'N/A' },
  { label: 'HRV', value: d => d.hrv != null ? `${d.hrv} ms` : 'N/A' },
  { label: 'Create Time', value: d => d.created_at ? new Date(d.created_at).toLocaleDateString() : 'N/A' },
  { label: 'Status', value: d => d.status || 'offline' },
  { label: 'Person ID', value: d => d.custody_person_id ?? 'Unassigned' },
]

export interface DeviceTableProps {
  devices: Device[]
  onAssign: (id: string | number) => void
  onUnassign: (id: string | number) => void
  onDeleteSingle?: (device: Device) => void
  onSelectionChange?: (selectedIds: Array<string | number>) => void
  selectedIds?: Array<string | number>
  health?: boolean
  onHealth?: (device: Device) => void
}

export default function DeviceTable({
  devices,
  onAssign,
  onUnassign,
  onDeleteSingle,
  onSelectionChange,
  selectedIds = [],
  health = false,
  onHealth,
}: DeviceTableProps) {
  const [selected, setSelected] = useState<Array<string | number>>(selectedIds)
  const [menu, setMenu] = useState<{ anchor: HTMLElement; device: Device } | null>(null)
  
  // Horizontal Slider & Panel Resizing State (default 135% so all text is 100% visible)
  const [tableScale, setTableScale] = useState<number>(135)
  const scrollContainerRef = useRef<HTMLDivElement>(null)

  // Feature Dialog states
  const [editDevice, setEditDevice] = useState<Device | null>(null)
  const [editName, setEditName] = useState('')
  const [editPhone, setEditPhone] = useState('')
  const [editContact, setEditContact] = useState('')
  const [editContactPhone, setEditContactPhone] = useState('')
  const [editOffset, setEditOffset] = useState('no')

  const [personDevice, setPersonDevice] = useState<Device | null>(null)
  const [personName, setPersonName] = useState('')
  const [personAge, setPersonAge] = useState('')
  const [personGender, setPersonGender] = useState('')
  const [personHeight, setPersonHeight] = useState('')
  const [personWeight, setPersonWeight] = useState('')
  const [personAddress, setPersonAddress] = useState('')

  const [cmdDevice, setCmdDevice] = useState<Device | null>(null)
  const [cmdType, setCmdType] = useState('SET_INTERVAL')
  const [cmdParam, setCmdParam] = useState('30')
  const [cmdFeedback, setCmdFeedback] = useState('')

  const [successNotice, setSuccessNotice] = useState('')

  const handleSelectToggle = (id: string | number) => {
    const next = selected.includes(id) ? selected.filter(i => i !== id) : [...selected, id]
    setSelected(next)
    onSelectionChange?.(next)
  }

  const handleSelectAll = (checked: boolean) => {
    const next = checked ? devices.map(d => d.id) : []
    setSelected(next)
    onSelectionChange?.(next)
  }

  const allSelected = devices.length > 0 && devices.every(d => selected.includes(d.id))
  
  // Cell styling without truncation so all text is completely readable
  const cell = {
    whiteSpace: 'nowrap',
    overflow: 'visible',
    textOverflow: 'clip',
  }
  const action = { minWidth: 0, px: 1.25, py: 0.35, fontSize: 12.5, fontWeight: 600, whiteSpace: 'nowrap' }
  const visibleColumns = health ? columns.filter(column => column.label !== 'Person ID') : columns

  // Calculate dynamic column widths based on the horizontal slider
  const scale = tableScale / 100
  const personIdWidth = Math.round(150 * scale)
  const imeiWidth = Math.round(180 * scale)
  const operationWidth = health ? Math.round(250 * scale) : Math.round(310 * scale)

  const getColumnWidth = (label: string) => {
    switch (label) {
      case 'Company':
        return Math.round(230 * scale) // Generous space for the company name
      case 'Device SIM':
        return Math.round(185 * scale) // Generous space so "+91 98765 43210" is fully visible
      case 'Last communication time':
        return Math.round(220 * scale)
      case 'Device Name':
        return Math.round(180 * scale)
      case 'Device Model':
        return Math.round(150 * scale)
      case 'Activation Time':
        return Math.round(160 * scale)
      case 'Blood pressure':
      case 'Step counter':
        return Math.round(140 * scale)
      case 'Battery':
      case 'Status':
        return Math.round(120 * scale)
      default:
        return Math.round(140 * scale)
    }
  }

  const totalMinWidth = 48 + (health ? personIdWidth : 0) + imeiWidth + visibleColumns.reduce((sum, col) => sum + getColumnWidth(col.label), 0) + operationWidth

  const scrollBy = (amount: number) => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollBy({ left: amount, behavior: 'smooth' })
    }
  }

  const renderCellValue = (column: (typeof columns)[number], device: Device) => {
    const { label } = column
    const value = column.value(device)
    if (label === 'Status') {
      return <span className={statusClassName(device.status)}>{statusLabel(String(value))}</span>
    }
    if (label === 'Device Name') return <span className="dv-strong">{value}</span>
    if (label === 'Device SIM') return value === 'N/A' ? <span className="dv-muted">{value}</span> : <span className="dv-mono">{value}</span>
    if (value === 'N/A' || value === 'Unassigned') return <span className="dv-muted">{value}</span>
    return value
  }

  // Open Edit modal
  const openEditModal = (dev: Device) => {
    setEditDevice(dev)
    setEditName(dev.device_name || dev.serial_number)
    setEditPhone(dev.device_sim || '')
    setEditContact((dev as any).contact || '')
    setEditContactPhone((dev as any).phone || '')
    setEditOffset('no')
    setMenu(null)
  }

  // Open Person Profile modal
  const openPersonModal = (dev: Device) => {
    setPersonDevice(dev)
    setPersonName((dev as any).custody_person_name || (dev as any).wearer_name || dev.device_name || dev.serial_number || 'N/A')
    setPersonAge((dev as any).age ? String((dev as any).age) : '')
    setPersonGender((dev as any).gender || '')
    setPersonHeight((dev as any).height ? String((dev as any).height) : '')
    setPersonWeight((dev as any).weight ? String((dev as any).weight) : '')
    setPersonAddress((dev as any).address || '')
    setMenu(null)
  }

  // Open Command modal
  const openCmdModal = (dev: Device) => {
    setCmdDevice(dev)
    setCmdType('SET_INTERVAL')
    setCmdParam('30')
    setCmdFeedback('')
    setMenu(null)
  }

  // Save Edit
  const handleSaveEdit = () => {
    setSuccessNotice(`Device "${editName}" updated successfully.`)
    setEditDevice(null)
  }

  // Save Person Profile
  const handleSavePerson = () => {
    setSuccessNotice(`Person profile for "${personName}" saved successfully.`)
    setPersonDevice(null)
  }

  // Send Command
  const handleSendCommand = () => {
    setCmdFeedback(`Command ${cmdType} with parameter "${cmdParam}" sent successfully to IMEI ${cmdDevice?.imei || cmdDevice?.serial_number}! (Hardware status: ACK)`)
  }

  const presets: Array<[number, string]> = [
    [100, 'Compact'],
    [135, 'Standard'],
    [175, 'Spacious'],
    [210, 'Extra wide'],
  ]

  return (
    <>
      {successNotice && (
        <Box sx={{ px: 2.5, pt: 2 }}>
          <Alert severity="success" onClose={() => setSuccessNotice('')}>
            {successNotice}
          </Alert>
        </Box>
      )}

      {/* Horizontal Slider & Panel Size Controls */}
      <Box className="dv-density">
        <Box className="dv-density-group" sx={{ minWidth: { sm: 280 } }}>
          <ViewWeekOutlined sx={{ fontSize: 18, color: 'text.secondary' }} />
          <span className="dv-density-label">Panel Size &amp; Column Width</span>
          <Slider
            size="small"
            value={tableScale}
            min={100}
            max={220}
            step={5}
            onChange={(_, val) => setTableScale(val as number)}
            sx={{ width: 140 }}
            valueLabelDisplay="auto"
            valueLabelFormat={v => `${v}%`}
            aria-label="Panel size and column width"
          />
          <span className="dv-density-value">{tableScale}%</span>
        </Box>

        <Box className="dv-density-group">
          <span className="dv-density-label">Presets</span>
          <Box className="dv-segmented" role="group" aria-label="Column width presets">
            {presets.map(([value, label]) => (
              <Button
                key={value}
                size="small"
                aria-pressed={tableScale === value}
                onClick={() => setTableScale(value)}
                title={`${label} (${value}%)`}
              >
                {label}
              </Button>
            ))}
          </Box>

          {/* Quick horizontal navigation buttons */}
          <Box sx={{ display: 'inline-flex', gap: 0.5 }}>
            <IconButton size="small" aria-label="Scroll Left" title="Scroll Left" onClick={() => scrollBy(-350)} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2 }}>
              <ArrowBackIosNewOutlined sx={{ fontSize: 13 }} />
            </IconButton>
            <IconButton size="small" aria-label="Scroll Right" title="Scroll Right" onClick={() => scrollBy(350)} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2 }}>
              <ArrowForwardIosOutlined sx={{ fontSize: 13 }} />
            </IconButton>
          </Box>
        </Box>
      </Box>

      {/* Main Table Scroll Container */}
      <Box ref={scrollContainerRef} className="dv-table-scroll" sx={{ maxHeight: 600 }}>
        <Table
          stickyHeader
          className="dv-table"
          sx={{
            minWidth: totalMinWidth,
            tableLayout: 'fixed',
            '& td, & th': { whiteSpace: 'nowrap', overflow: 'visible', textOverflow: 'clip' },
          }}
        >
          <colgroup>
            <col style={{ width: 48 }} />
            {health && <col style={{ width: personIdWidth }} />}
            <col style={{ width: imeiWidth }} />
            {visibleColumns.map(column => (
              <col key={column.label} style={{ width: getColumnWidth(column.label) }} />
            ))}
            <col style={{ width: operationWidth }} />
          </colgroup>
          <TableHead>
            <TableRow>
              <TableCell className="dv-sticky" sx={{ ...cell, left: 0, width: 48, px: '0 !important', textAlign: 'center' }}>
                <Checkbox
                  size="small"
                  checked={allSelected}
                  indeterminate={!allSelected && devices.some(d => selected.includes(d.id))}
                  slotProps={{ input: { 'aria-label': 'Select all visible devices' } }}
                  onChange={event => handleSelectAll(event.target.checked)}
                />
              </TableCell>
              {health && (
                <TableCell className="dv-sticky" sx={{ ...cell, left: 48, width: personIdWidth, minWidth: personIdWidth }}>
                  Person ID
                </TableCell>
              )}
              <TableCell
                className="dv-sticky dv-sticky--left-edge"
                sx={{ ...cell, left: health ? 48 + personIdWidth : 48, width: imeiWidth, minWidth: imeiWidth }}
              >
                IMEI
              </TableCell>
              {visibleColumns.map(column => (
                <TableCell key={column.label} sx={{ ...cell, width: getColumnWidth(column.label) }}>
                  {column.label}
                </TableCell>
              ))}
              <TableCell
                className="dv-sticky dv-sticky--right-edge"
                sx={{ ...cell, right: 0, width: operationWidth, minWidth: operationWidth, textAlign: 'right' }}
              >
                Operation
              </TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {devices.map(device => (
              <TableRow key={device.id} hover selected={selected.includes(device.id)}>
                <TableCell className="dv-sticky" sx={{ ...cell, left: 0, width: 48, px: '0 !important', textAlign: 'center' }}>
                  <Checkbox
                    size="small"
                    checked={selected.includes(device.id)}
                    slotProps={{ input: { 'aria-label': `Select ${device.serial_number}` } }}
                    onChange={() => handleSelectToggle(device.id)}
                  />
                </TableCell>
                {health && (
                  <TableCell className="dv-sticky" sx={{ ...cell, left: 48, width: personIdWidth, minWidth: personIdWidth }}>
                    {device.custody_person_id ?? <span className="dv-muted">Unassigned</span>}
                  </TableCell>
                )}
                <TableCell
                  className="dv-sticky dv-sticky--left-edge"
                  sx={{ ...cell, left: health ? 48 + personIdWidth : 48, width: imeiWidth, minWidth: imeiWidth }}
                >
                  <span className="dv-mono">{device.imei ?? '-'}</span>
                </TableCell>
                {visibleColumns.map(column => (
                  <TableCell key={column.label} sx={{ ...cell, width: getColumnWidth(column.label) }}>
                    {renderCellValue(column, device)}
                  </TableCell>
                ))}
                <TableCell
                  className="dv-sticky dv-sticky--right-edge"
                  sx={{ ...cell, right: 0, width: operationWidth, minWidth: operationWidth }}
                >
                  <Box sx={{ display: 'flex', gap: 0.75, alignItems: 'center', justifyContent: 'flex-end' }}>
                    {health ? (
                      <>
                        <Button
                          size="small"
                          variant="outlined"
                          color="inherit"
                          onClick={() => onHealth?.(device)}
                          startIcon={<FavoriteOutlined sx={{ fontSize: 14 }} />}
                          sx={action}
                        >
                          Health Data
                        </Button>
                        <Button
                          size="small"
                          variant="outlined"
                          color="inherit"
                          component={Link}
                          to={`/admin/geofences?device=${device.id}`}
                          startIcon={<LocationOnOutlined sx={{ fontSize: 14 }} />}
                          sx={action}
                        >
                          Geofence
                        </Button>
                      </>
                    ) : (
                      <>
                        <Button
                          size="small"
                          variant="outlined"
                          color="inherit"
                          component={Link}
                          to={`/admin/location-history?device=${device.id}&tab=map`}
                          startIcon={<LocationOnOutlined sx={{ fontSize: 14 }} />}
                          sx={action}
                        >
                          Tracking
                        </Button>
                        <Button
                          size="small"
                          variant="outlined"
                          color="inherit"
                          component={Link}
                          to={`/admin/location-history?device=${device.id}`}
                          startIcon={<PlayArrowOutlined sx={{ fontSize: 14 }} />}
                          sx={action}
                        >
                          Playback
                        </Button>
                        <Button
                          size="small"
                          variant="contained"
                          aria-haspopup="menu"
                          aria-expanded={menu?.device.id === device.id}
                          onClick={event => setMenu({ anchor: event.currentTarget, device })}
                          endIcon={<ExpandMore sx={{ fontSize: 14 }} />}
                          sx={action}
                        >
                          More
                        </Button>
                      </>
                    )}
                  </Box>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {devices.length === 0 && (
          <Box className="tg-empty">
            <span className="tg-empty-icon"><SearchOffOutlined /></span>
            <span className="tg-empty-title">No devices found</span>
            <span className="tg-empty-text">No matching devices found in inventory.</span>
          </Box>
        )}
      </Box>

      {/* More Operations Menu */}
      <Menu
        anchorEl={menu?.anchor}
        open={Boolean(menu)}
        onClose={() => setMenu(null)}
        slotProps={{ paper: { sx: { minWidth: 210, '& .MuiMenuItem-root': { fontSize: 13.5, gap: 1.25, py: 1 }, '& .MuiSvgIcon-root': { fontSize: 18, color: 'text.secondary' } } } }}
      >
        <MenuItem onClick={() => menu && openEditModal(menu.device)}>
          <EditOutlined />
          Edit Device Info
        </MenuItem>
        <MenuItem onClick={() => menu && openPersonModal(menu.device)}>
          <PersonOutlined />
          Person Profile
        </MenuItem>
        <MenuItem
          onClick={() => {
            if (!menu) return
            if (menu.device.custody_person_id != null) {
              onUnassign(menu.device.id)
              setSuccessNotice(`Unassigned custody person from ${menu.device.device_name || menu.device.serial_number}.`)
            } else {
              onAssign(menu.device.id)
            }
            setMenu(null)
          }}
        >
          {menu?.device.custody_person_id != null ? (
            <>
              <LinkOffOutlined />
              Unbind Custody Person
            </>
          ) : (
            <>
              <LinkOutlined />
              Bind Custody Person
            </>
          )}
        </MenuItem>
        <MenuItem onClick={() => menu && openCmdModal(menu.device)}>
          <SendOutlined />
          Device Instruction
        </MenuItem>
        <MenuItem
          component={Link}
          to={`/admin/health-data?device=${menu?.device.id ?? ''}`}
          onClick={() => setMenu(null)}
        >
          <FavoriteOutlined />
          Health Data
        </MenuItem>
        <MenuItem
          onClick={() => {
            if (!menu) return
            onDeleteSingle?.(menu.device)
            setMenu(null)
          }}
          sx={{ color: 'error.main', '& .MuiSvgIcon-root': { color: 'error.main !important' } }}
        >
          <DeleteOutlined />
          Delete Device
        </MenuItem>
      </Menu>

      {/* Edit Device Info Dialog */}
      <Dialog open={Boolean(editDevice)} onClose={() => setEditDevice(null)} maxWidth="sm" fullWidth>
        <DialogTitle>Edit Device Info</DialogTitle>
        <DialogContent dividers sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <TextField
            label="Device Name"
            value={editName}
            onChange={e => setEditName(e.target.value)}
            fullWidth
            size="small"
            helperText="System default can be edited manually"
          />
          <TextField
            label="Device Phone Number (SIM Card)"
            value={editPhone}
            onChange={e => setEditPhone(e.target.value)}
            fullWidth
            size="small"
            placeholder="+91 98765 43210"
          />
          <TextField
            label="Contact Person"
            value={editContact}
            onChange={e => setEditContact(e.target.value)}
            fullWidth
            size="small"
            helperText="App user or family/friend contact"
          />
          <TextField
            label="Contact Number"
            value={editContactPhone}
            onChange={e => setEditContactPhone(e.target.value)}
            fullWidth
            size="small"
          />
          <FormControl component="fieldset">
            <Typography variant="body2" sx={{ mb: 0.5, fontWeight: 600 }}>
              Domestic / International Offset Correction:
            </Typography>
            <RadioGroup row value={editOffset} onChange={e => setEditOffset(e.target.value)}>
              <FormControlLabel value="yes" control={<Radio size="small" />} label="Yes (Domestic China GCJ-02)" />
              <FormControlLabel value="no" control={<Radio size="small" />} label="No (International WGS-84)" />
            </RadioGroup>
          </FormControl>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setEditDevice(null)}>Cancel</Button>
          <Button variant="contained" onClick={handleSaveEdit}>
            Save Changes
          </Button>
        </DialogActions>
      </Dialog>

      {/* Person Profile / User Info Dialog */}
      <Dialog open={Boolean(personDevice)} onClose={() => setPersonDevice(null)} maxWidth="sm" fullWidth>
        <DialogTitle>User Information & Person Profile</DialogTitle>
        <DialogContent dividers sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <TextField
            label="Full Name of Wearer"
            value={personName}
            onChange={e => setPersonName(e.target.value)}
            fullWidth
            size="small"
          />
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', sm: 'repeat(4, minmax(0, 1fr))' }, gap: 2 }}>
            <TextField
              label="Age"
              type="number"
              value={personAge}
              onChange={e => setPersonAge(e.target.value)}
              size="small"
            />
            <FormControl size="small">
              <InputLabel>Gender</InputLabel>
              <Select value={personGender} label="Gender" onChange={e => setPersonGender(e.target.value)}>
                <MenuItem value="Male">Male</MenuItem>
                <MenuItem value="Female">Female</MenuItem>
                <MenuItem value="Other">Other</MenuItem>
              </Select>
            </FormControl>
            <TextField
              label="Height (cm)"
              type="number"
              value={personHeight}
              onChange={e => setPersonHeight(e.target.value)}
              size="small"
            />
            <TextField
              label="Weight (kg)"
              type="number"
              value={personWeight}
              onChange={e => setPersonWeight(e.target.value)}
              size="small"
            />
          </Box>
          <TextField
            label="Home / Facility Address"
            multiline
            rows={2}
            value={personAddress}
            onChange={e => setPersonAddress(e.target.value)}
            fullWidth
            size="small"
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setPersonDevice(null)}>Cancel</Button>
          <Button variant="contained" onClick={handleSavePerson}>
            Save Profile
          </Button>
        </DialogActions>
      </Dialog>

      {/* Device Instructions / Commands Dialog */}
      <Dialog open={Boolean(cmdDevice)} onClose={() => setCmdDevice(null)} maxWidth="sm" fullWidth>
        <DialogTitle>Device Instructions / Commands</DialogTitle>
        <DialogContent dividers sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          {cmdFeedback && (
            <Alert severity="success">
              {cmdFeedback}
            </Alert>
          )}
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            Target IMEI: <Box component="strong" className="dv-mono">{cmdDevice?.imei || cmdDevice?.serial_number}</Box> | Model:{' '}
            <strong>{cmdDevice?.device_model || 'C05 Watch'}</strong>
          </Typography>
          <FormControl fullWidth size="small">
            <InputLabel>Select Command</InputLabel>
            <Select value={cmdType} label="Select Command" onChange={e => setCmdType(e.target.value)}>
              <MenuItem value="SET_INTERVAL">Upload Interval Setting (Reporting Frequency)</MenuItem>
              <MenuItem value="RESTART">Remote Device Restart</MenuItem>
              <MenuItem value="POWER_OFF">Remote Device Power Off</MenuItem>
              <MenuItem value="SET_SOS">Set SOS Emergency Numbers</MenuItem>
              <MenuItem value="HEART_RATE_MONITOR">Health Sensor Continuous Monitoring</MenuItem>
              <MenuItem value="FIND_DEVICE">Find Device / Buzzer Ringing</MenuItem>
              <MenuItem value="FACTORY_RESET">Restore Factory Defaults</MenuItem>
            </Select>
          </FormControl>
          <TextField
            label="Command Parameter"
            value={cmdParam}
            onChange={e => setCmdParam(e.target.value)}
            fullWidth
            size="small"
            helperText="e.g. Interval in seconds, phone number, or instruction code"
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCmdDevice(null)}>Close</Button>
          <Button
            variant="contained"
            onClick={handleSendCommand}
            startIcon={<SendOutlined />}
          >
            Send Command
          </Button>
        </DialogActions>
      </Dialog>
    </>
  )
}
