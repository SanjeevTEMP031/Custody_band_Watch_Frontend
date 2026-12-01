import { useState, type FormEvent } from 'react'
import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, InputAdornment, MenuItem, Stack, Tab, Tabs, Table, TableBody, TableCell, TableHead, TableRow, TextField } from '@mui/material'
import { Add, CardGiftcardOutlined, Close, ReceiptLongOutlined, SearchOutlined } from '@mui/icons-material'
import PageHeader from '../../components/common/PageHeader'
import { filterGridSx } from '../alerts/alertUi'
import { EmptyState, SectionCard, TableScroll } from '../alerts/ui'

export default function RedeemVoucherPage() {
  const [tab, setTab] = useState(0)
  const [start, setStart] = useState(''), [end, setEnd] = useState('')
  const [orderId, setOrderId] = useState(''), [imei, setImei] = useState('')
  const [cardType, setCardType] = useState('All'), [cardState, setCardState] = useState('All')
  const [error, setError] = useState(''), [searched, setSearched] = useState(false)
  const [open, setOpen] = useState(false), [yearCards, setYearCards] = useState(''), [lifeCards, setLifeCards] = useState(''), [voucherMessage, setVoucherMessage] = useState('')
  const search = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    if (start && end && start > end) { setError('Choose an end date on or after the start date.'); return }
    if (tab === 1 && imei.trim() && !/^\d{15}$/.test(imei.trim())) { setError('Enter a valid 15-digit IMEI.'); return }
    setSearched(true)
  }
  const submitVoucher = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const quantities = [yearCards.trim(), lifeCards.trim()]
    if (quantities.some(value => value && (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)) || Number(value) > 10000))) { setVoucherMessage('Enter whole-number quantities between 0 and 10,000.'); return }
    if (!quantities.some(value => Number(value) > 0)) { setVoucherMessage('Enter a quantity for Year Card or Life Card.'); return }
    setVoucherMessage('Prepaid card purchases are not connected yet. No order or payment has been submitted.')
  }
  const field = { minWidth: 0, '& .MuiOutlinedInput-root': { bgcolor: 'var(--tg-surface)' } }
  const cell = { py: 1.25, px: 2, fontSize: 13, whiteSpace: 'nowrap' }
  return <Stack spacing={2.5} sx={{ minWidth: 0 }}>
    <PageHeader
      eyebrow="Self-service"
      icon={<CardGiftcardOutlined />}
      title="Redeem Voucher"
      subtitle="Review recharge orders and prepaid recharge cards, or buy new prepaid cards."
      actions={<Button aria-label="Buy prepaid cards" onClick={() => { setOpen(true); setVoucherMessage(''); setYearCards(''); setLifeCards('') }} variant="contained" startIcon={<Add />}>Buy prepaid cards</Button>}
    />

    <SectionCard>
      <Tabs value={tab} onChange={(_, value: number) => { setTab(value); setError(''); setSearched(false) }} aria-label="Voucher sections" sx={{ px: 2, borderBottom: '1px solid var(--tg-border)' }}>
        <Tab id="recharge-record-tab" aria-controls="recharge-panel" label="Recharge Record" /><Tab id="recharge-card-tab" aria-controls="recharge-panel" label="Recharge card" />
      </Tabs>
      <Box id="recharge-panel" role="tabpanel" aria-labelledby={tab === 0 ? 'recharge-record-tab' : 'recharge-card-tab'}>
        <Box component="form" onSubmit={search} sx={{ p: 2.5, bgcolor: 'var(--tg-surface-muted)', borderBottom: '1px solid var(--tg-border)' }}>
          <Box sx={filterGridSx}>
            <TextField type="date" size="small" label="Recharge time from" value={start} onChange={event => setStart(event.target.value)} slotProps={{ htmlInput: { 'aria-label': 'Recharge start date' }, inputLabel: { shrink: true } }} sx={field} />
            <TextField type="date" size="small" label="Recharge time to" value={end} onChange={event => setEnd(event.target.value)} slotProps={{ htmlInput: { 'aria-label': 'Recharge end date', min: start || undefined }, inputLabel: { shrink: true } }} sx={field} />
            {tab === 0 ? <TextField size="small" label="Order ID" placeholder="Order ID" value={orderId} onChange={event => setOrderId(event.target.value)} slotProps={{ htmlInput: { 'aria-label': 'Order ID' }, inputLabel: { shrink: true } }} sx={field} /> : <>
              <TextField select size="small" label="Card state" value={cardState} onChange={event => { setCardState(event.target.value); setSearched(false) }} slotProps={{ select: { inputProps: { 'aria-label': 'Recharge card state' } }, inputLabel: { shrink: true } }} sx={field}>{['All', 'No User', 'Used'].map(value => <MenuItem key={value} value={value}>{value}</MenuItem>)}</TextField>
              <TextField select size="small" label="Card type" value={cardType} onChange={event => { setCardType(event.target.value); setSearched(false) }} slotProps={{ select: { inputProps: { 'aria-label': 'Recharge card type' } }, inputLabel: { shrink: true } }} sx={field}>{['All', 'Year Card', 'Life Card'].map(value => <MenuItem key={value} value={value}>{value}</MenuItem>)}</TextField>
              <TextField size="small" label="IMEI" placeholder="Imei" value={imei} onChange={event => setImei(event.target.value)} slotProps={{ htmlInput: { 'aria-label': 'Device IMEI' }, inputLabel: { shrink: true } }} sx={{ ...field, '& input': { fontFamily: 'var(--tg-font-mono)' } }} />
            </>}
          </Box>
          <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: 2 }}>
            <Button type="submit" variant="contained" startIcon={<SearchOutlined />} sx={{ minWidth: 120 }}>Search</Button>
          </Box>
          {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
        </Box>
        {tab === 0 && <TableScroll><Table sx={{ minWidth: 1100 }}><TableHead><TableRow>{['Order ID', 'Company Name', 'UserName', 'Bill NO', 'Total Price', 'Currency', 'State', 'Create Time'].map(label => <TableCell key={label} sx={cell}>{label}</TableCell>)}</TableRow></TableHead><TableBody><TableRow><TableCell colSpan={8} sx={{ borderBottom: 0 }}><EmptyState icon={<ReceiptLongOutlined />} title="No Data" text="No recharge records to display." /></TableCell></TableRow></TableBody></Table></TableScroll>}
        {tab === 1 && searched && <Box role="status"><EmptyState icon={<CardGiftcardOutlined />} title="No Data" text="No recharge cards match the selected filters." /></Box>}
        {tab === 1 && !searched && <EmptyState icon={<SearchOutlined />} title="Search recharge cards" text="Set the filters above and click Search." />}
      </Box>
    </SectionCard>

    <Dialog open={open} onClose={() => setOpen(false)} aria-labelledby="buy-prepaid-title" fullWidth maxWidth="sm"><Box component="form" onSubmit={submitVoucher}>
      <DialogTitle id="buy-prepaid-title" sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2 }}>Buy Prepaid Cards<IconButton type="button" aria-label="Close prepaid card form" onClick={() => setOpen(false)} size="small"><Close fontSize="small" /></IconButton></DialogTitle>
      <DialogContent dividers sx={{ pt: 3 }}>
        {voucherMessage && <Alert severity="info" sx={{ mb: 2 }}>{voucherMessage}</Alert>}
        <Stack spacing={2.5}>
          {[{ id: 'year-card-qty', label: 'Year Card', value: yearCards, set: setYearCards }, { id: 'life-card-qty', label: 'Life Card', value: lifeCards, set: setLifeCards }].map(card => (
            <TextField
              key={card.id}
              id={card.id}
              type="number"
              size="small"
              label={card.label}
              placeholder="Sheets"
              value={card.value}
              onChange={event => { card.set(event.target.value); setVoucherMessage('') }}
              slotProps={{ htmlInput: { min: 0, max: 10000, step: 1 }, inputLabel: { shrink: true }, input: { endAdornment: <InputAdornment position="end">sheets</InputAdornment> } }}
              fullWidth
            />
          ))}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 2 }}>
        <Button type="button" color="inherit" onClick={() => setOpen(false)}>Cancel</Button>
        <Button type="submit" variant="contained" sx={{ minWidth: 80 }}>OK</Button>
      </DialogActions>
    </Box></Dialog>
  </Stack>
}
