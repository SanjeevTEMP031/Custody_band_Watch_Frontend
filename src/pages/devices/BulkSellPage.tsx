import { useState, type FormEvent } from 'react'
import { Alert, Box, Button, TextField } from '@mui/material'
import { ArrowRightLeft } from 'lucide-react'
import DeviceSectionNav from '../../components/layout/DeviceSectionNav'
import PageHeader from '../../components/common/PageHeader'
import './devices.css'

export default function BulkSellPage() {
  const [company, setCompany] = useState('')
  const [imeis, setImeis] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    setNotice('')
    if (!company.trim()) { setError('Enter the destination company name.'); return }
    const numbers = imeis.split(/\r?\n/).map(value => value.trim()).filter(Boolean)
    if (!numbers.length || numbers.some(value => !/^\d{15}$/.test(value))) { setError('Enter valid 15-digit IMEI numbers, one per line.'); return }
    if (new Set(numbers).size !== numbers.length) { setError('Remove duplicate IMEI numbers.'); return }
    setNotice(`${numbers.length} devices selected for ${company.trim()}. Bulk Sell is not connected yet; no devices have been transferred.`)
  }
  return <Box className="dv-page">
    <PageHeader
      eyebrow="Device management"
      title="Bulk Sell"
      subtitle="Transfer a batch of devices from the current company to another account."
      icon={<ArrowRightLeft />}
    >
      <Box className="dv-section-nav"><DeviceSectionNav /></Box>
    </PageHeader>

    <Box className="tg-card">
      <Box className="tg-card-header">
        <Box>
          <h2 className="tg-card-title">Transfer devices</h2>
          <p className="tg-card-subtitle">Devices must belong to the current company and already be on the platform.</p>
        </Box>
      </Box>
      <Box className="tg-card-body">
        <Box component="form" className="dv-form" onSubmit={submit}>
          {error && <Alert severity="error">{error}</Alert>}{notice && <Alert severity="info">{notice}</Alert>}
          <Box className="dv-field">
            <Box component="label" htmlFor="bulk-company" className="dv-field-label">Company Name<span className="dv-field-hint">Destination account</span></Box>
            <Box>
              <TextField id="bulk-company" size="small" placeholder="Company Name" value={company} onChange={event => setCompany(event.target.value)} fullWidth slotProps={{ htmlInput: { list: 'bulk-company-options' } }} />
              <datalist id="bulk-company-options" />
            </Box>
          </Box>
          <Box className="dv-field">
            <Box component="label" htmlFor="bulk-imeis" className="dv-field-label">Imei<span className="dv-field-hint">One per line</span></Box>
            <TextField id="bulk-imeis" multiline minRows={5} value={imeis} onChange={event => setImeis(event.target.value)} placeholder="Multiple lines are separated by line breaks, and must be the IMEI of the current company and on the platform" fullWidth slotProps={{ htmlInput: { style: { fontFamily: 'var(--tg-font-mono)', fontSize: 13 } } }} />
          </Box>
          <Box className="dv-form-actions"><Button type="submit" variant="contained" sx={{ minWidth: 96 }}>OK</Button></Box>
        </Box>
      </Box>
    </Box>
  </Box>
}
