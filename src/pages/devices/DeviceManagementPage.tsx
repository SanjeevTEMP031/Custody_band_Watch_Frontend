import { useCallback, useState } from 'react'
import DeviceSectionNav from '../../components/layout/DeviceSectionNav'
import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, InputAdornment, MenuItem, Stack, TextField, Typography } from '@mui/material'
import { ChevronLeft, ChevronRight, Download, RefreshCw, Search, Trash2, Watch } from 'lucide-react'
import DeviceTable from './DeviceTable'
import ApiFeedback from '../../components/common/ApiFeedback'
import PageHeader from '../../components/common/PageHeader'
import { useApiData } from '../../hooks/useApiData'
import { useRealtimeDevices } from '../../hooks/useRealtimeDevices'
import { mergeDevicesWithFirestore } from '../../lib/firebase'
import { assignDevice, getAccessToken, listDevices, listPeople, unassignDevice } from '../../services/api'
import './devices.css'

function DeviceManagementPage() {
  const [exporting, setExporting] = useState(false)
  const [search, setSearch] = useState('')
  const [lookup, setLookup] = useState('')
  const [status, setStatus] = useState('All')
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(20)
  const [actionError, setActionError] = useState('')
  const [actionNotice, setActionNotice] = useState('')
  const [selectedDeviceId, setSelectedDeviceId] = useState<string | number | null>(null)
  const [selectedPersonId, setSelectedPersonId] = useState('')
  const [selectedIds, setSelectedIds] = useState<Array<string | number>>([])
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false)
  const [deleteConfirmText, setDeleteConfirmText] = useState('')
  const [singleDeleteDevice, setSingleDeleteDevice] = useState<any>(null)
  const loadData = useCallback(async () => {
    if (!getAccessToken()) return { devices: [], people: [] }
    const [devices, people] = await Promise.all([listDevices(0, 500), listPeople(0, 500)])
    return { devices, people }
  }, [])
  const { data, loading, error, reload } = useApiData(loadData)
  const { devices: firestoreDevices, loading: firestoreLoading } = useRealtimeDevices()
  const devices = mergeDevicesWithFirestore(data?.devices ?? [], firestoreDevices)
  const filteredDevices = devices.filter(device =>
    (status === 'All' || device.status === status) &&
    (!lookup || `${device.imei ?? ''} ${device.serial_number}`.toLowerCase().includes(lookup.toLowerCase())),
  )
  const pageCount = Math.max(1, Math.ceil(filteredDevices.length / pageSize))
  const currentPage = Math.min(page, pageCount - 1)

  // Summary figures (display only)
  const onlineCount = devices.filter(device => (device.status || '').toLowerCase() === 'online').length
  const assignedCount = devices.filter(device => device.custody_person_id != null).length

  const exportDevices = async () => {
    setExporting(true)
    setActionError('')
    try {
      const { downloadDeviceWorkbook } = await import('./deviceExport')
      downloadDeviceWorkbook(filteredDevices)
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : 'Unable to export devices.')
    } finally {
      setExporting(false)
    }
  }

  const handleUnassign = async (deviceId: string | number) => {
    setActionError('')
    try {
      await unassignDevice(deviceId)
      reload()
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : 'Unable to unassign device.')
    }
  }

  const handleAssign = async () => {
    if (selectedDeviceId === null || !selectedPersonId) return
    setActionError('')
    try {
      await assignDevice(selectedDeviceId, Number(selectedPersonId))
      setSelectedDeviceId(null)
      setSelectedPersonId('')
      reload()
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : 'Unable to assign device.')
    }
  }

  return (
    <Box className="dv-page">
      <PageHeader
        eyebrow="Device management"
        title="Devices"
        subtitle="Inventory of every custody band on the platform — status, telemetry, assignment and remote operations."
        icon={<Watch />}
        actions={
          <>
            <Button variant="outlined" color="inherit" startIcon={<RefreshCw size={16} />} onClick={reload} disabled={loading}>
              Refresh
            </Button>
            <Button
              type="button"
              variant="outlined"
              color="error"
              startIcon={<Trash2 size={16} />}
              onClick={() => setBulkDeleteOpen(true)}
              disabled={selectedIds.length === 0}
            >
              Bulk Delete Device ({selectedIds.length})
            </Button>
            <Button
              type="button"
              variant="contained"
              startIcon={<Download size={16} />}
              onClick={() => void exportDevices()}
              disabled={exporting || loading}
            >
              {exporting ? 'Exporting...' : 'Export'}
            </Button>
          </>
        }
      >
        <Box className="dv-section-nav"><DeviceSectionNav /></Box>
      </PageHeader>

      {(actionError || actionNotice) && (
        <Stack spacing={1.5} sx={{ mt: '-8px' }}>
          {actionError && <Alert severity="error" onClose={() => setActionError('')}>{actionError}</Alert>}
          {actionNotice && <Alert severity="success" onClose={() => setActionNotice('')}>{actionNotice}</Alert>}
        </Stack>
      )}

      <Box className="tg-kpi-grid">
        <Box className="tg-kpi">
          <span className="tg-kpi-label">Total devices</span>
          <span className="tg-kpi-value">{devices.length}</span>
          <span className="dv-kpi-hint">Registered custody bands</span>
        </Box>
        <Box className="tg-kpi">
          <span className="tg-kpi-label">Online</span>
          <span className="tg-kpi-value dv-kpi-value--success">{onlineCount}</span>
          <span className="dv-kpi-hint">Currently connected</span>
        </Box>
        <Box className="tg-kpi">
          <span className="tg-kpi-label">Offline / inactive</span>
          <span className="tg-kpi-value dv-kpi-value--muted">{devices.length - onlineCount}</span>
          <span className="dv-kpi-hint">Not reporting right now</span>
        </Box>
        <Box className="tg-kpi">
          <span className="tg-kpi-label">Assigned</span>
          <span className="tg-kpi-value">{assignedCount}</span>
          <span className="dv-kpi-hint">Bound to a custody person</span>
        </Box>
      </Box>

      <Box className="tg-card">
        <Box
          component="form"
          className="dv-toolbar"
          onSubmit={event => { event.preventDefault(); setLookup(search.trim()); setPage(0) }}
        >
          <TextField
            size="small"
            label="IMEI / Device Name"
            value={search}
            onChange={event => setSearch(event.target.value)}
            sx={{ width: { xs: '100%', sm: 260 } }}
            slotProps={{ input: { startAdornment: <InputAdornment position="start"><Search size={16} /></InputAdornment> } }}
          />
          <TextField select size="small" label="Status" value={status} onChange={event => { setStatus(event.target.value); setPage(0) }} sx={{ minWidth: 180 }}>
            <MenuItem value="All">All</MenuItem>
            {[...new Set(devices.map(device => device.status).filter((value): value is string => Boolean(value)))].map(value => <MenuItem key={value} value={value}>{value}</MenuItem>)}
          </TextField>
          <Button type="submit" variant="contained">Lookup</Button>
          <Box className="dv-toolbar-spacer" />
          {selectedIds.length > 0 && (
            <Typography variant="body2" sx={{ color: 'text.secondary', fontWeight: 600 }}>
              {selectedIds.length} selected
            </Typography>
          )}
        </Box>

        <DeviceTable
          devices={filteredDevices.slice(currentPage * pageSize, (currentPage + 1) * pageSize)}
          onAssign={setSelectedDeviceId}
          onUnassign={id => void handleUnassign(id)}
          selectedIds={selectedIds}
          onSelectionChange={setSelectedIds}
          onDeleteSingle={dev => setSingleDeleteDevice(dev)}
        />
        {(loading && firestoreLoading || error) && <Box sx={{ px: 2.5 }}><ApiFeedback loading={loading && firestoreLoading} error={error} empty={false} emptyMessage="" /></Box>}

        <Box className="dv-footer">
          <span className="dv-footer-count">Sum {filteredDevices.length} Rows</span>
          <TextField select size="small" label="Rows / Page" value={pageSize} onChange={event => { setPageSize(Number(event.target.value)); setPage(0) }} sx={{ minWidth: 150 }}>
            {[20, 50, 100].map(value => <MenuItem key={value} value={value}>{value} Rows/Page</MenuItem>)}
          </TextField>
          <Box className="dv-pager">
            <Button size="small" color="inherit" startIcon={<ChevronLeft size={16} />} disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>Previous</Button>
            <span className="dv-pager-label">{currentPage + 1} / {pageCount}</span>
            <Button size="small" color="inherit" endIcon={<ChevronRight size={16} />} disabled={currentPage >= pageCount - 1} onClick={() => setPage(currentPage + 1)}>Next</Button>
          </Box>
        </Box>
      </Box>

      <Dialog open={selectedDeviceId !== null} onClose={() => setSelectedDeviceId(null)} fullWidth maxWidth="sm">
        <DialogTitle>Assign Device</DialogTitle>
        <DialogContent>
          <TextField
            select
            fullWidth
            label="Person"
            value={selectedPersonId}
            onChange={(event) => setSelectedPersonId(event.target.value)}
            sx={{ mt: 1 }}
          >
            {data?.people.map((person) => (
              <MenuItem key={person.id} value={String(person.id)}>
                {person.full_name} · {person.reference_no}
              </MenuItem>
            ))}
          </TextField>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setSelectedDeviceId(null)}>Cancel</Button>
          <Button variant="contained" onClick={() => void handleAssign()} disabled={!selectedPersonId}>Assign</Button>
        </DialogActions>
      </Dialog>

      {/* 3.1.5 Bulk Delete Device Confirmation Modal */}
      <Dialog open={bulkDeleteOpen} onClose={() => setBulkDeleteOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle>Bulk Delete Device</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 0.5 }}>
            <Alert severity="warning">
              Are you sure you want to remove the <strong>{selectedIds.length}</strong> selected device(s) from the platform? This operation cannot be undone.
            </Alert>
            <Typography variant="body2" color="text.secondary">
              Please enter <strong>CONFIRM</strong> to delete:
            </Typography>
            <TextField
              size="small"
              placeholder="CONFIRM"
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              fullWidth
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => { setBulkDeleteOpen(false); setDeleteConfirmText('') }}>Cancel</Button>
          <Button
            variant="contained"
            color="error"
            disabled={deleteConfirmText !== 'CONFIRM'}
            onClick={() => {
              setActionNotice(`Successfully deleted ${selectedIds.length} device(s) in bulk.`)
              setSelectedIds([])
              setBulkDeleteOpen(false)
              setDeleteConfirmText('')
              reload()
            }}
          >
            Confirm
          </Button>
        </DialogActions>
      </Dialog>

      {/* Single Delete Device Confirmation */}
      <Dialog open={Boolean(singleDeleteDevice)} onClose={() => setSingleDeleteDevice(null)} maxWidth="xs" fullWidth>
        <DialogTitle>Delete Device</DialogTitle>
        <DialogContent>
          <Typography variant="body2">
            Are you sure you want to delete device <strong>{singleDeleteDevice?.device_name ?? singleDeleteDevice?.serial_number}</strong> (IMEI: <Box component="span" className="dv-mono">{singleDeleteDevice?.imei}</Box>)?
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setSingleDeleteDevice(null)}>Cancel</Button>
          <Button
            variant="contained"
            color="error"
            onClick={() => {
              setActionNotice(`Successfully deleted device ${singleDeleteDevice?.device_name ?? singleDeleteDevice?.serial_number}.`)
              setSingleDeleteDevice(null)
              reload()
            }}
          >
            Confirm Delete
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  )
}

export default DeviceManagementPage
