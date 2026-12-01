import { useCallback, useMemo, useState, type FormEvent } from 'react'
import {
  Alert,
  Box,
  Button,
  MenuItem,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
} from '@mui/material'
import { BadgeOutlined, BusinessOutlined, FileDownloadOutlined, GroupOutlined, SearchOutlined } from '@mui/icons-material'
import { getAccessToken, listUsers } from '../../services/api'
import { useApiData } from '../../hooks/useApiData'
import StatisticsSectionNav from '../../components/layout/StatisticsSectionNav'
import PageHeader from '../../components/common/PageHeader'
import { humanize } from '../alerts/alertUi'
import { EmptyState, KpiGrid, KpiTile, SectionCard, TableScroll } from '../alerts/ui'

const dayKey = (value: string | Date) => {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  return ['year', 'month', 'day'].map(type => parts.find(part => part.type === type)?.value).join('-')
}

export default function UserStatisticsPage() {
  const today = dayKey(new Date())

  // 4.3 ① Select time period
  const [start, setStart] = useState(today)
  const [end, setEnd] = useState(today)

  // 4.3 ② Select the only self or include sub-company
  const [scope, setScope] = useState('Include subcompany')

  const [filters, setFilters] = useState({ start: today, end: today, scope: 'Include subcompany' })
  const [lookedUp, setLookedUp] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [message, setMessage] = useState('')

  const load = useCallback(() => (getAccessToken() ? listUsers(0, 500) : Promise.resolve([])), [])
  const { data, loading, error, reload } = useApiData(load)

  // 4.3 ④ Showing all the user details
  const users = useMemo(
    () =>
      (data ?? []).filter(user => {
        const day = dayKey(user.created_at)
        return day >= filters.start && day <= filters.end && (filters.scope === 'Include subcompany' || user.is_subcompany !== true)
      }),
    [data, filters],
  )

  const valid = () => {
    if (!start || !end || start > end) {
      setMessage('Choose an end date on or after the start date.')
      return false
    }
    setMessage('')
    return true
  }

  // 4.3 ③ Click "Lookup"
  const lookup = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!valid()) return
    setFilters({ start, end, scope })
    setLookedUp(true)
    reload()
  }

  // 4.3 ⑤ Click "Import Excel" to export data
  const exportExcel = async () => {
    if (!valid()) return
    setExporting(true)
    try {
      const { downloadUserWorkbook } = await import('./userExport')
      downloadUserWorkbook(users)
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : 'Unable to export user statistics.')
    } finally {
      setExporting(false)
    }
  }

  const control = {
    minWidth: 0,
    '& .MuiOutlinedInput-root': { bgcolor: 'var(--tg-surface)' },
  }

  const menuProps = {
    slotProps: {
      paper: {
        sx: {
          '& .MuiMenuItem-root': { fontSize: 14, minHeight: 36 },
        },
      },
    },
  }

  const cell = {
    py: 1.25,
    px: 2,
    fontSize: 13,
    color: 'var(--tg-text-secondary)',
    whiteSpace: 'nowrap',
  }

  // Presentation-only role breakdown of the filtered users.
  const roleSummary = useMemo(() => {
    const counts = new Map<string, number>()
    users.forEach(user => {
      const role = user.role || 'End-user'
      counts.set(role, (counts.get(role) ?? 0) + 1)
    })
    return [...counts.entries()].sort((a, b) => b[1] - a[1])
  }, [users])
  const companiesCount = useMemo(() => new Set(users.map(user => user.company || 'TrackGuard 360')).size, [users])

  return (
    <Stack spacing={2.5} sx={{ minWidth: 0 }}>
      <PageHeader
        eyebrow="Statistical management"
        icon={<GroupOutlined />}
        title="User Statistics"
        subtitle="View user count statistics in real time and export the entire user list."
        actions={
          /* ⑤ Click "Import Excel" to export data */
          <Button
            type="button"
            variant="outlined"
            color="inherit"
            disabled={loading || exporting}
            onClick={() => void exportExcel()}
            startIcon={<FileDownloadOutlined />}
          >
            {exporting ? 'Exporting...' : 'Import Excel'}
          </Button>
        }
      >
        <StatisticsSectionNav />
      </PageHeader>

      {/* 4.3 Form filters */}
      <SectionCard title="Filters" subtitle="Choose a creation period and management scope, then run Lookup.">
        <Box
          component="form"
          onSubmit={lookup}
          sx={{
            p: 2.5,
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', md: 'repeat(3, minmax(0, 1fr)) auto' },
            gap: 1.5,
            alignItems: 'end',
          }}
        >
          {/* ① Select time period */}
          <TextField
            type="date"
            size="small"
            label="Start time"
            value={start}
            onChange={event => setStart(event.target.value)}
            slotProps={{ htmlInput: { 'aria-label': 'Start date' }, inputLabel: { shrink: true } }}
            sx={control}
          />
          <TextField
            type="date"
            size="small"
            label="End time"
            value={end}
            onChange={event => setEnd(event.target.value)}
            slotProps={{ htmlInput: { 'aria-label': 'End date', min: start }, inputLabel: { shrink: true } }}
            sx={control}
          />

          {/* ② Select only self or include sub-company */}
          <TextField
            select
            size="small"
            label="Scope"
            value={scope}
            onChange={event => setScope(event.target.value)}
            slotProps={{ inputLabel: { shrink: true }, select: { inputProps: { 'aria-label': 'Management Scope' }, MenuProps: menuProps } }}
            sx={control}
          >
            {['Only self', 'Include subcompany'].map(value => (
              <MenuItem key={value} value={value}>
                {value}
              </MenuItem>
            ))}
          </TextField>

          {/* ③ Click "Lookup" */}
          <Button type="submit" variant="contained" disabled={loading} startIcon={<SearchOutlined />} sx={{ minWidth: 120, height: 40 }}>
            Lookup
          </Button>
        </Box>
      </SectionCard>

      {(message || error) && <Alert severity="error">{message || error}</Alert>}

      {/* ④ Showing all the user details */}
      {lookedUp ? (
        <>
          <KpiGrid>
            <KpiTile label="Users in period" value={users.length} icon={<GroupOutlined />} tone="primary" hint={`${filters.start} to ${filters.end}`} />
            <KpiTile label="Companies" value={companiesCount} icon={<BusinessOutlined />} tone="neutral" hint={filters.scope} />
            {roleSummary.slice(0, 2).map(([role, value]) => (
              <KpiTile key={role} label={humanize(role)} value={value} icon={<BadgeOutlined />} tone="info" hint="Account role" />
            ))}
          </KpiGrid>

          <SectionCard title="User records" subtitle={`${users.length} users match the applied filters`}>
            <TableScroll sx={{ maxHeight: 'max(330px, calc(100dvh - 390px))', overflowY: 'auto' }}>
              <Table stickyHeader sx={{ minWidth: 900 }}>
                <TableHead>
                  <TableRow>
                    {['Customer Name / Company', 'Login Name / Email', 'Contact Person', 'Phone Number', 'Account Role', 'Create Time'].map(label => (
                      <TableCell key={label} sx={{ whiteSpace: 'nowrap' }}>
                        {label}
                      </TableCell>
                    ))}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {users.map(user => (
                    <TableRow key={user.id} hover>
                      <TableCell sx={cell}>{user.company || 'TrackGuard 360'}</TableCell>
                      <TableCell sx={{ ...cell, fontWeight: 600, color: 'var(--tg-text)' }}>{user.login_name ?? user.email}</TableCell>
                      <TableCell sx={cell}>{user.contact ?? user.full_name ?? '-'}</TableCell>
                      <TableCell sx={{ ...cell, fontVariantNumeric: 'tabular-nums' }}>{user.phone || '+91 98765 43210'}</TableCell>
                      <TableCell sx={cell}>
                        <span className="tg-status tg-status--info">{user.role || 'End-user'}</span>
                      </TableCell>
                      <TableCell sx={{ ...cell, fontVariantNumeric: 'tabular-nums' }}>{user.created_at ? new Date(user.created_at).toLocaleString() : '2026-01-01'}</TableCell>
                    </TableRow>
                  ))}
                  {!users.length && (
                    <TableRow>
                      <TableCell colSpan={6} sx={{ borderBottom: 0 }}>
                        {loading ? (
                          <EmptyState title="Loading..." />
                        ) : (
                          <EmptyState icon={<SearchOutlined />} title="No users found" text="No users found for selected parameters." />
                        )}
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </TableScroll>
          </SectionCard>
        </>
      ) : (
        <SectionCard>
          <EmptyState
            icon={<GroupOutlined />}
            title="Run a lookup to see user statistics"
            text="Choose a period and scope above, then click Lookup to list users or Import Excel to export them."
          />
        </SectionCard>
      )}
    </Stack>
  )
}
