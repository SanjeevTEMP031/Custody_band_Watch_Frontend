import { useCallback, useState } from 'react'
import { Alert, Box, Button, FormControlLabel, Stack, Switch, TextField } from '@mui/material'
import { DeleteSweepOutlined, PlayArrowOutlined, SendOutlined, StopOutlined, TerminalOutlined } from '@mui/icons-material'
import PageHeader from '../../components/common/PageHeader'
import { SectionCard } from '../alerts/ui'
import { useApiData } from '../../hooks/useApiData'
import { getAccessToken, listDevices } from '../../services/api'

export default function SelfHelpIntegrationPage() {
  const [imei, setImei] = useState('')
  const [command, setCommand] = useState('')
  const [hexView, setHexView] = useState(false)
  const [error, setError] = useState('')
  const [output, setOutput] = useState<string[]>([])
  const loadDevices = useCallback(() => getAccessToken() ? listDevices(0, 500) : Promise.resolve([]), [])
  const { data: devices, loading, error: devicesError } = useApiData(loadDevices)
  const append = (message: string) => setOutput(current => [...current.slice(-199), message])
  const startDebug = () => {
    setError('')
    const normalizedImei = imei.trim()
    if (!/^\d{15}$/.test(normalizedImei)) { setError('Enter a valid 15-digit IMEI.'); return }
    if (!devices?.some(device => device.imei === normalizedImei)) {
      setError(loading ? 'Wait for the device list to finish loading.' : devicesError || 'No registered device was found with this IMEI.')
      return
    }
    const message = `Debug session not started for ${normalizedImei}: the backend does not provide a device-debug session endpoint.`
    setError(message)
    append(message)
  }
  const send = () => {
    setError('')
    const normalizedImei = imei.trim()
    if (!/^\d{15}$/.test(normalizedImei)) { setError('Enter a valid 15-digit IMEI before sending a command.'); return }
    if (!devices?.some(device => device.imei === normalizedImei)) {
      setError(loading ? 'Wait for the device list to finish loading.' : devicesError || 'No registered device was found with this IMEI.')
      return
    }
    const hex = command.replace(/\s/g, '').toUpperCase()
    if (!hex || !/^[0-9A-F]+$/.test(hex) || hex.length % 2 !== 0) { setError('Enter a hexadecimal command with complete byte pairs, such as 01 AF 20.'); return }
    const message = `Command ${hex.match(/.{2}/g)?.join(' ')} was not sent to ${normalizedImei}: the backend does not provide a device-command endpoint.`
    setError(message)
    append(message)
  }
  const outputText = output.join('\n')
  const displayOutput = hexView ? Array.from(new TextEncoder().encode(outputText), byte => byte.toString(16).padStart(2, '0').toUpperCase()).join(' ') : outputText
  const mono = { '& input': { fontFamily: 'var(--tg-font-mono)' } }
  return <Stack spacing={2.5} sx={{ minWidth: 0 }}>
    <PageHeader
      eyebrow="Self-service"
      icon={<TerminalOutlined />}
      title="Self-help Integration"
      subtitle="Validate a registered device IMEI and hexadecimal command payloads for device debugging."
    />
    <Alert severity="info">
      Device debugging and command sending require backend endpoints that are not available in the current API. This screen validates registered IMEIs and command format, but cannot start a remote session or send commands.
    </Alert>

    <SectionCard title="Debug session" subtitle="Start a session for a device, then send hex-encoded commands.">
      <Box sx={{ p: 2.5, display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', md: 'minmax(0, 260px) minmax(0, 1fr)' }, alignItems: 'start' }}>
        <Stack spacing={1.25}>
          <TextField size="small" label="Device IMEI" placeholder="IMEI" value={imei} onChange={event => setImei(event.target.value)} slotProps={{ htmlInput: { 'aria-label': 'Device IMEI', inputMode: 'numeric', maxLength: 15 }, inputLabel: { shrink: true } }} sx={mono} fullWidth />
          <Stack direction="row" spacing={1}>
            <Button type="button" variant="contained" disabled={loading || Boolean(devicesError)} onClick={startDebug} startIcon={<PlayArrowOutlined />} sx={{ flex: 1 }}>Start Debug</Button>
            <Button type="button" variant="outlined" color="inherit" disabled startIcon={<StopOutlined />} sx={{ flex: 1 }}>End Debug</Button>
          </Stack>
        </Stack>
        <Stack spacing={1.25}>
          <TextField size="small" label="Command" placeholder="send command, hex string only" value={command} onChange={event => setCommand(event.target.value)} slotProps={{ htmlInput: { 'aria-label': 'Hexadecimal command' }, inputLabel: { shrink: true } }} sx={mono} fullWidth />
          <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
            <Button type="button" variant="contained" onClick={send} startIcon={<SendOutlined />} sx={{ minWidth: 120 }}>Send</Button>
          </Box>
        </Stack>
      </Box>
    </SectionCard>

    {error && <Alert severity="error" onClose={() => setError('')}>{error}</Alert>}
    {devicesError && <Alert severity="error">{devicesError}</Alert>}

    <SectionCard
      title="Output"
      subtitle={`${output.length} ${output.length === 1 ? 'entry' : 'entries'}`}
      actions={<>
        <FormControlLabel
          control={<Switch size="small" checked={hexView} onChange={event => setHexView(event.target.checked)} slotProps={{ input: { 'aria-label': 'Hex View' } }} />}
          label="Hex View"
          sx={{ mr: 0.5, '& .MuiFormControlLabel-label': { fontSize: 13, fontWeight: 500, color: 'var(--tg-text-secondary)' } }}
        />
        <Button type="button" size="small" color="inherit" variant="outlined" startIcon={<DeleteSweepOutlined />} onClick={() => { setOutput([]); setError('') }}>Clear</Button>
      </>}
    >
      <Box component="textarea" aria-label="Debug output" placeholder="No debug output yet." readOnly value={displayOutput} sx={{ display: 'block', width: '100%', minHeight: 'max(330px, calc(100dvh - 520px))', resize: 'vertical', border: 0, outline: 0, p: 2.5, m: 0, bgcolor: '#0f1d2e', color: '#d6e2ef', font: '13px/1.6 var(--tg-font-mono)', '&::placeholder': { color: '#6b7a8c' } }} />
    </SectionCard>
  </Stack>
}
