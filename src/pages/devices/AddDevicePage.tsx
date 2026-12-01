import { useState, type FormEvent } from 'react'
import DeviceSectionNav from '../../components/layout/DeviceSectionNav'
import { useSearchParams } from 'react-router-dom'
import { Alert, Box, Button, FormControlLabel, Radio, RadioGroup, Tab, Tabs, TextField } from '@mui/material'
import { CloudUploadOutlined } from '@mui/icons-material'
import { Download, PlusSquare } from 'lucide-react'
import PageHeader from '../../components/common/PageHeader'
import './devices.css'
import { createDevice, getAccessToken } from '../../services/api'

export default function AddDevicePage() {
  const [params] = useSearchParams()
  const [tab, setTab] = useState(() => params.get('method') === 'excel' ? 1 : 0)
  const [imei, setImei] = useState('')
  const [excelImeis, setExcelImeis] = useState<string[]>([])
  const [fileName, setFileName] = useState('')
  const [model, setModel] = useState('2GSG加密')
  const [offset, setOffset] = useState('yes')
  const [lockCard, setLockCard] = useState('no')
  const [rangeStart, setRangeStart] = useState('')
  const [deviceQty, setDeviceQty] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const importExcel = async (file: File | undefined) => {
    if (!file) return
    setError('')
    setSuccess('')
    setExcelImeis([])
    setFileName('')
    setBusy(true)
    try {
      const { read, utils } = await import('xlsx')
      const workbook = read(await file.arrayBuffer(), { type: 'array' })
      const rows = utils.sheet_to_json<unknown[]>(workbook.Sheets[workbook.SheetNames[0]], { header: 1, raw: false })
      const index = rows[0]?.findIndex(value => String(value).trim().toLowerCase() === 'imei') ?? -1
      const values = (index >= 0 ? rows.slice(1) : rows).map(row => String(row[index >= 0 ? index : 0] ?? '').trim()).filter(Boolean)
      if (!values.length) throw new Error('The spreadsheet has no IMEI values.')
      if (values.length > 500 || values.some(value => !/^\d{15}$/.test(value))) throw new Error('Select a spreadsheet with up to 500 valid 15-digit IMEI numbers.')
      setExcelImeis(values)
      setFileName(file.name)
      setSuccess(`${values.length} IMEI values imported. Select OK to continue.`)
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to read this spreadsheet.') }
    finally { setBusy(false) }
  }

  const downloadTemplate = async () => {
    setBusy(true)
    setError('')
    try {
      const { utils, writeFile } = await import('xlsx')
      const sheet = utils.aoa_to_sheet([['Imei']])
      sheet['!cols'] = [{ wch: 24 }]
      const workbook = utils.book_new()
      utils.book_append_sheet(workbook, sheet, 'Sheet1')
      writeFile(workbook, 'Device import template.xls', { bookType: 'biff8' })
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to download the template.') }
    finally { setBusy(false) }
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    setSuccess('')
    let values = tab === 1 ? excelImeis : imei.split(/[\s,;]+/).filter(Boolean)
    if (tab === 1 && !values.length) { setError('Select an Excel file containing IMEI values.'); return }
    if (tab === 2) {
      const startNumber = rangeStart.trim()
      const quantity = deviceQty.trim()
      if (!/^\d{15}$/.test(startNumber)) { setError('Enter a 15-digit start number.'); return }
      if (!/^\d+$/.test(quantity) || Number(quantity) < 1 || Number(quantity) > 500) { setError('Device Qty must be a whole number between 1 and 500.'); return }
      const start = BigInt(startNumber)
      const count = Number(quantity)
      if (start + BigInt(count - 1) > 999999999999999n) { setError('The generated device numbers must stay within 15 digits.'); return }
      values = Array.from({ length: count }, (_, index) => String(start + BigInt(index)).padStart(15, '0'))
    }
    values = [...new Set(values)]
    if (!values.length || values.some(value => !/^\d{15}$/.test(value))) { setError('Enter valid 15-digit IMEI numbers, one per line.'); return }
    if (values.length > 500) { setError('Add at most 500 devices at a time.'); return }
    if (!getAccessToken()) { setSuccess(`${values.length} device entries are ready. Sign in to register them.`); return }
    setBusy(true)
    let saved = 0
    try {
      for (const value of values) { await createDevice({ device_id: value }); saved++ }
      setSuccess(`${saved} devices registered. Model, offset and lock-card settings have not been saved.`)
      setImei('')
      setExcelImeis([])
      setFileName('')
      setRangeStart('')
      setDeviceQty('')
    } catch (reason) {
      setImei(values.slice(saved).join('\n'))
      setTab(0)
      setError(`${saved} devices registered. ${reason instanceof Error ? reason.message : 'Unable to register the remaining devices.'}`)
    } finally { setBusy(false) }
  }

  return <Box className="dv-page">
    <PageHeader
      eyebrow="Device management"
      title="Add Device"
      subtitle="Register new custody bands by IMEI — type them in, import a spreadsheet, or generate a numbered range."
      icon={<PlusSquare />}
    >
      <Box className="dv-section-nav"><DeviceSectionNav /></Box>
    </PageHeader>

    <Box className="tg-card">
      <Box sx={{ px: { xs: 1, sm: 2.5 }, borderBottom: '1px solid var(--tg-border)' }}>
        <Tabs value={tab} onChange={(_, value: number) => { setTab(value); setError(''); setSuccess('') }} aria-label="Device import method" variant="scrollable" allowScrollButtonsMobile>
          <Tab id="add-text-tab" aria-controls="device-import-panel" label="Add text" disabled={busy} /><Tab id="excel-import-tab" aria-controls="device-import-panel" label="Excel import" disabled={busy} /><Tab id="number-import-tab" aria-controls="device-import-panel" label="Import by number section" disabled={busy} />
        </Tabs>
      </Box>
      <Box className="tg-card-body">
        <Box component="form" onSubmit={handleSubmit} className="dv-form">
          {error && <Alert severity="error">{error}</Alert>}{success && <Alert severity="success">{success}</Alert>}
          {tab === 1 && <Box className="dv-field">
            <Box className="dv-field-label">Load download<span className="dv-field-hint">Excel template with an Imei column</span></Box>
            <Box><Button type="button" variant="outlined" color="inherit" startIcon={<Download size={16} />} onClick={() => void downloadTemplate()} disabled={busy}>Download</Button></Box>
          </Box>}
          <Box className="dv-field">
            <Box component="label" htmlFor="device-model" className="dv-field-label">Device Model</Box>
            <TextField select id="device-model" size="small" value={model} onChange={event => setModel(event.target.value)} disabled={busy} fullWidth slotProps={{ select: { native: true } }}>
              <option value="2GSG加密">2GSG加密</option>
            </TextField>
          </Box>
          <Box id="device-import-panel" role="tabpanel" aria-labelledby={['add-text-tab', 'excel-import-tab', 'number-import-tab'][tab]} sx={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            {tab === 1 && <Box className="dv-field">
              <Box className="dv-field-label">Select file<span className="dv-field-hint">.xls or .xlsx, up to 500 IMEIs</span></Box>
              <Button component="label" role="button" tabIndex={0} className="dv-file-drop" onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.currentTarget.querySelector('input')?.click() } }} disabled={busy} aria-label="Select Excel import file">
                <CloudUploadOutlined sx={{ fontSize: 22, color: 'text.secondary' }} />
                <Box component="span" sx={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                  <Box component="span" sx={{ fontWeight: 600, color: 'text.primary', overflow: 'hidden', textOverflow: 'ellipsis' }}>{fileName || 'Choose a spreadsheet'}</Box>
                  <Box component="span" sx={{ fontSize: 12, color: 'text.secondary' }}>{fileName ? `${excelImeis.length} IMEI values loaded` : 'Click to browse'}</Box>
                </Box>
                <input type="file" accept=".xls,.xlsx" hidden disabled={busy} onChange={event => { void importExcel(event.target.files?.[0]); event.target.value = '' }} />
              </Button>
            </Box>}
            {tab === 2 && <>
              <Box className="dv-field">
                <Box component="label" htmlFor="start-number" className="dv-field-label">Start number<span className="dv-field-hint">15-digit first IMEI</span></Box>
                <TextField id="start-number" size="small" placeholder="Start number" value={rangeStart} onChange={event => setRangeStart(event.target.value)} disabled={busy} fullWidth slotProps={{ htmlInput: { inputMode: 'numeric', style: { fontFamily: 'var(--tg-font-mono)' } } }} />
              </Box>
              <Box className="dv-field">
                <Box component="label" htmlFor="device-qty" className="dv-field-label">Device Qty<span className="dv-field-hint">1 – 500</span></Box>
                <TextField id="device-qty" type="number" size="small" placeholder="Device Qty" value={deviceQty} onChange={event => setDeviceQty(event.target.value)} disabled={busy} sx={{ maxWidth: 200 }} slotProps={{ htmlInput: { min: 1, max: 500, step: 1 } }} />
              </Box>
            </>}
            {tab === 0 && <Box className="dv-field">
              <Box component="label" htmlFor="device-imeis" className="dv-field-label">Imei<span className="dv-field-hint">One per line, or separated by commas</span></Box>
              <TextField id="device-imeis" multiline minRows={4} value={imei} onChange={event => setImei(event.target.value)} placeholder="Imei" disabled={busy} fullWidth slotProps={{ htmlInput: { style: { fontFamily: 'var(--tg-font-mono)', fontSize: 13 } } }} />
            </Box>}
          </Box>
          <Box className="dv-field">
            <Box id="offset-label" className="dv-field-label">Is Offset</Box>
            <RadioGroup row aria-labelledby="offset-label" value={offset} onChange={event => setOffset(event.target.value)}><FormControlLabel value="yes" control={<Radio size="small" disabled={busy} />} label="Yes" /><FormControlLabel value="no" control={<Radio size="small" disabled={busy} />} label="No" /></RadioGroup>
          </Box>
          <Box className="dv-field">
            <Box id="lock-label" className="dv-field-label">Lock Card</Box>
            <RadioGroup row aria-labelledby="lock-label" value={lockCard} onChange={event => setLockCard(event.target.value)}><FormControlLabel value="no" control={<Radio size="small" disabled={busy} />} label="No" /><FormControlLabel value="yes" control={<Radio size="small" disabled={busy} />} label="Yes" /></RadioGroup>
          </Box>
          <Box className="dv-form-actions"><Button type="submit" variant="contained" disabled={busy} sx={{ minWidth: 96 }}>{busy ? 'Processing...' : 'OK'}</Button></Box>
        </Box>
      </Box>
    </Box>
  </Box>
}
