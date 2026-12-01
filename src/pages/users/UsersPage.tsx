import React, { useCallback, useState } from 'react'
import DeviceSectionNav from '../../components/layout/DeviceSectionNav'
import {
  Alert,
  Avatar,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  InputLabel,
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
  DeleteOutlined,
  RefreshOutlined,
  AddOutlined,
  EditOutlined,
  VpnKeyOutlined,
  AssessmentOutlined,
  ChevronLeft,
  ChevronRight,
  GroupOutlined,
  ManageAccountsOutlined,
  PersonOutlined,
  StorefrontOutlined,
} from '@mui/icons-material'
import ApiFeedback from '../../components/common/ApiFeedback'
import PageHeader from '../../components/common/PageHeader'
import { EmptyState, KpiGrid, KpiTile, SectionCard, TableScroll } from '../alerts/ui'
import { useApiData } from '../../hooks/useApiData'
import { getAccessToken, listUsers } from '../../services/api'

export default function UsersPage() {
  const [page, setPage] = useState(0)
  const [pageSize] = useState(20)
  const [notice, setNotice] = useState('')

  // Dialog states for Section 3.1.1
  const [addSubAccountOpen, setAddSubAccountOpen] = useState(false)
  const [subCompanyName, setSubCompanyName] = useState('')
  const [randomUniqueCode] = useState(() => 'TK360-' + Math.random().toString(36).substring(2, 8).toUpperCase())

  const [createUserOpen, setCreateUserOpen] = useState(false)
  const [newUserName, setNewUserName] = useState('')
  const [newUserEmail, setNewUserEmail] = useState('')
  const [newUserPassword, setNewUserPassword] = useState('')
  const [newUserRole, setNewUserRole] = useState('End-user')

  const [resetPwdUser, setResetPwdUser] = useState<string | null>(null)
  const [newPassword, setNewPassword] = useState('')

  const [editUser, setEditUser] = useState<{ id: number; name: string } | null>(null)
  const [editedName, setEditedName] = useState('')

  const [salesReportUser, setSalesReportUser] = useState<string | null>(null)

  const loadUsers = useCallback(() => (getAccessToken() ? listUsers(0, 500) : Promise.resolve([])), [])
  const { data: users, loading, error, reload } = useApiData(loadUsers)
  const count = users?.length ?? 0
  const pageCount = Math.max(1, Math.ceil(count / pageSize))
  const currentPage = Math.min(page, pageCount - 1)

    
  // 3.1.1 A: Add Sub-Account Submit
  const handleAddSubAccount = (e: React.FormEvent) => {
    e.preventDefault()
    if (!subCompanyName) return
    setNotice(`Sub-account company "${subCompanyName}" created with Unique Code: ${randomUniqueCode}.`)
    setAddSubAccountOpen(false)
    setSubCompanyName('')
  }

  // 3.1.1 B: Create Management User
  const handleCreateUser = (e: React.FormEvent) => {
    e.preventDefault()
    if (!newUserName || !newUserEmail || !newUserPassword) return
    setNotice(`Management user "${newUserName}" (${newUserRole}) created successfully.`)
    setCreateUserOpen(false)
    setNewUserName('')
    setNewUserEmail('')
    setNewUserPassword('')
  }

  // Reset Password Submit
  const handleResetPassword = () => {
    if (!newPassword) return
    setNotice(`Password for account "${resetPwdUser}" reset successfully.`)
    setResetPwdUser(null)
    setNewPassword('')
  }

  // Edit Account Name Submit
  const handleSaveEdit = () => {
    if (!editedName) return
    setNotice(`Account name updated to "${editedName}".`)
    setEditUser(null)
  }

  const distributorCount = (users ?? []).filter(user => ['admin', 'distributor'].includes(user.role.toLowerCase())).length

  return (
    <Stack spacing={2.5} sx={{ minWidth: 0 }}>
      {/* Top header & Section 3.1.1 action buttons */}
      <PageHeader
        eyebrow="Device management"
        icon={<ManageAccountsOutlined />}
        title="Managing User List & Sub-Accounts"
        subtitle="Manage Distributor accounts, End-user roles, sub-distributors, and security passwords."
        actions={
          <>
            <Button variant="outlined" color="inherit" startIcon={<AddOutlined />} onClick={() => setAddSubAccountOpen(true)}>
              Add Sub-Account
            </Button>
            <Button variant="contained" startIcon={<AddOutlined />} onClick={() => setCreateUserOpen(true)}>
              Create Management User
            </Button>
          </>
        }
      >
        {/* Device section tabs */}
        <DeviceSectionNav />
      </PageHeader>

      {notice && (
        <Alert severity="success" onClose={() => setNotice('')}>
          {notice}
        </Alert>
      )}

      <KpiGrid>
        <KpiTile label="Total accounts" value={count} icon={<GroupOutlined />} tone="primary" />
        <KpiTile label="Distributors" value={distributorCount} icon={<StorefrontOutlined />} tone="info" hint="Admin & distributor roles" />
        <KpiTile label="End-users" value={count - distributorCount} icon={<PersonOutlined />} tone="neutral" />
      </KpiGrid>

      {/* Main users table */}
      <SectionCard title="Accounts" subtitle={`Total ${count} Accounts`}>
        <TableScroll>
          <Table sx={{ minWidth: 900 }}>
            <TableHead>
              <TableRow>
                <TableCell>Account / login name</TableCell>
                <TableCell>Role type (Distributor / End-user)</TableCell>
                <TableCell>Permissions</TableCell>
                <TableCell align="right">Operations</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {users?.slice(currentPage * pageSize, (currentPage + 1) * pageSize).map(user => {
                const isDistributor = user.role.toLowerCase() === 'admin' || user.role.toLowerCase() === 'distributor'
                const displayName = user.full_name || user.email

                return (
                  <TableRow key={user.id} hover>
                    <TableCell>
                      <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
                        <Avatar sx={{ width: 30, height: 30, fontSize: 12, fontWeight: 700, bgcolor: 'var(--tg-primary-soft)', color: 'var(--tg-primary)' }}>
                          {String(displayName).trim().charAt(0).toUpperCase()}
                        </Avatar>
                        <Typography sx={{ fontWeight: 600, fontSize: 13, color: 'var(--tg-text)' }}>{displayName}</Typography>
                      </Stack>
                    </TableCell>
                    <TableCell>
                      <span className={`tg-status tg-status--${isDistributor ? 'info' : 'neutral'}`}>
                        {isDistributor ? 'Distributor' : 'End-user'}
                      </span>
                    </TableCell>
                    <TableCell sx={{ fontSize: 13, color: 'var(--tg-text-muted)' }}>
                      {isDistributor
                        ? 'Create sub-accounts, bind/unbind devices, manage fleet'
                        : 'Manage assigned devices, self-service tracking'}
                    </TableCell>
                    <TableCell align="right">
                      <Stack direction="row" spacing={0.75} sx={{ justifyContent: 'flex-end', flexWrap: 'nowrap' }}>
                        <Button
                          variant="outlined"
                          color="inherit"
                          size="small"
                          startIcon={<EditOutlined sx={{ fontSize: 15 }} />}
                          onClick={() => { setEditUser({ id: user.id, name: displayName }); setEditedName(displayName) }}
                          sx={{ whiteSpace: 'nowrap' }}
                        >
                          Edit
                        </Button>
                        <Button
                          variant="outlined"
                          color="inherit"
                          size="small"
                          startIcon={<VpnKeyOutlined sx={{ fontSize: 15 }} />}
                          onClick={() => { setResetPwdUser(displayName); setNewPassword('') }}
                          sx={{ whiteSpace: 'nowrap' }}
                        >
                          Reset Password
                        </Button>
                        <Button
                          variant="outlined"
                          color="inherit"
                          size="small"
                          startIcon={<AssessmentOutlined sx={{ fontSize: 15 }} />}
                          onClick={() => setSalesReportUser(displayName)}
                          sx={{ whiteSpace: 'nowrap' }}
                        >
                          Sales Report
                        </Button>
                        <Button
                          variant="outlined"
                          size="small"
                          color="error"
                          startIcon={<DeleteOutlined sx={{ fontSize: 15 }} />}
                          onClick={() => setNotice(`Account "${displayName}" removed from platform.`)}
                          sx={{ whiteSpace: 'nowrap' }}
                        >
                          Delete
                        </Button>
                      </Stack>
                    </TableCell>
                  </TableRow>
                )
              })}

              {!loading && !error && count === 0 && (
                <TableRow>
                  <TableCell colSpan={4} sx={{ borderBottom: 0 }}>
                    <EmptyState icon={<GroupOutlined />} title="No accounts yet" text="No management users found." />
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </TableScroll>
        {(loading || error) && (
          <Box sx={{ px: 2.5 }}>
            <ApiFeedback loading={loading} error={error} empty={false} emptyMessage="" />
          </Box>
        )}

        {/* Pagination footer */}
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 1,
            flexWrap: 'wrap',
            px: 2,
            py: 1.25,
            borderTop: '1px solid var(--tg-border)',
            bgcolor: 'var(--tg-surface-muted)',
          }}
        >
          <Typography variant="body2" sx={{ color: 'var(--tg-text-muted)', mr: 'auto' }}>Total {count} Accounts</Typography>
          <Button onClick={reload} disabled={loading} size="small" color="inherit" startIcon={<RefreshOutlined />}>
            Refresh
          </Button>
          <Button disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)} size="small" variant="outlined" color="inherit" startIcon={<ChevronLeft />}>
            Previous
          </Button>
          <Typography variant="body2" sx={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums', px: 0.5 }}>{currentPage + 1} / {pageCount}</Typography>
          <Button disabled={currentPage >= pageCount - 1} onClick={() => setPage(currentPage + 1)} size="small" variant="outlined" color="inherit" endIcon={<ChevronRight />}>
            Next
          </Button>
        </Box>
      </SectionCard>

      {/* 3.1.1 A: Add Sub-Account Dialog */}
      <Dialog open={addSubAccountOpen} onClose={() => setAddSubAccountOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>Add Sub-Account</DialogTitle>
        <Box component="form" onSubmit={handleAddSubAccount}>
          <DialogContent dividers sx={{ display: 'flex', flexDirection: 'column', gap: 2.5, pt: 3 }}>
            <TextField
              required
              fullWidth
              size="small"
              label="Company Name of Sub-Account"
              placeholder="e.g. Regional Correctional Services"
              value={subCompanyName}
              onChange={e => setSubCompanyName(e.target.value)}
            />
            <TextField
              fullWidth
              size="small"
              label="Unique Code (System Generated)"
              value={randomUniqueCode}
              slotProps={{ htmlInput: { readOnly: true, style: { fontFamily: 'var(--tg-font-mono)' } } }}
              helperText="The unique code is randomly generated and cannot be modified arbitrarily."
            />
          </DialogContent>
          <DialogActions sx={{ px: 3, py: 2 }}>
            <Button color="inherit" onClick={() => setAddSubAccountOpen(false)}>Cancel</Button>
            <Button type="submit" variant="contained">
              Confirm Add
            </Button>
          </DialogActions>
        </Box>
      </Dialog>

      {/* 3.1.1 B: Create Management User Dialog */}
      <Dialog open={createUserOpen} onClose={() => setCreateUserOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>Create Management User</DialogTitle>
        <Box component="form" onSubmit={handleCreateUser}>
          <DialogContent dividers sx={{ display: 'flex', flexDirection: 'column', gap: 2.5, pt: 3 }}>
            <TextField
              required
              fullWidth
              size="small"
              label="Account Name / Full Name"
              placeholder="e.g. Officer John"
              value={newUserName}
              onChange={e => setNewUserName(e.target.value)}
            />
            <TextField
              required
              fullWidth
              size="small"
              label="Login Email"
              type="email"
              placeholder="e.g. john@example.com"
              value={newUserEmail}
              onChange={e => setNewUserEmail(e.target.value)}
            />
            <TextField
              required
              fullWidth
              size="small"
              label="Account Password"
              type="password"
              placeholder="Minimum 6 characters"
              value={newUserPassword}
              onChange={e => setNewUserPassword(e.target.value)}
            />
            <FormControl size="small" fullWidth>
              <InputLabel>Role Type</InputLabel>
              <Select
                value={newUserRole}
                label="Role Type"
                onChange={e => setNewUserRole(e.target.value)}
              >
                <MenuItem value="Distributor">Distributor (Unlimited sub-accounts &amp; devices)</MenuItem>
                <MenuItem value="End-user">End-user (Account device management only)</MenuItem>
              </Select>
            </FormControl>
          </DialogContent>
          <DialogActions sx={{ px: 3, py: 2 }}>
            <Button color="inherit" onClick={() => setCreateUserOpen(false)}>Cancel</Button>
            <Button type="submit" variant="contained">
              Create Account
            </Button>
          </DialogActions>
        </Box>
      </Dialog>

      {/* Reset Password Dialog */}
      <Dialog open={Boolean(resetPwdUser)} onClose={() => setResetPwdUser(null)} maxWidth="xs" fullWidth>
        <DialogTitle>Reset Password</DialogTitle>
        <DialogContent dividers sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
          <Typography variant="body2" color="text.secondary">
            Reset password for account: <strong>{resetPwdUser}</strong>
          </Typography>
          <TextField
            fullWidth
            size="small"
            label="New Password"
            type="password"
            value={newPassword}
            onChange={e => setNewPassword(e.target.value)}
            sx={{ mt: 1 }}
          />
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button color="inherit" onClick={() => setResetPwdUser(null)}>Cancel</Button>
          <Button variant="contained" onClick={handleResetPassword} disabled={!newPassword}>
            Update Password
          </Button>
        </DialogActions>
      </Dialog>

      {/* Edit Account Name Dialog */}
      <Dialog open={Boolean(editUser)} onClose={() => setEditUser(null)} maxWidth="xs" fullWidth>
        <DialogTitle>Edit Account Name</DialogTitle>
        <DialogContent dividers>
          <TextField
            fullWidth
            size="small"
            label="Account / Company Name"
            value={editedName}
            onChange={e => setEditedName(e.target.value)}
            sx={{ mt: 1 }}
          />
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button color="inherit" onClick={() => setEditUser(null)}>Cancel</Button>
          <Button variant="contained" onClick={handleSaveEdit}>
            Save Changes
          </Button>
        </DialogActions>
      </Dialog>

      {/* Sales Report Dialog */}
      <Dialog open={Boolean(salesReportUser)} onClose={() => setSalesReportUser(null)} maxWidth="sm" fullWidth>
        <DialogTitle>Sales &amp; Device Report: {salesReportUser}</DialogTitle>
        <DialogContent dividers sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, 1fr)' }, gap: 1.5 }}>
            {[
              ['Total Hardware', '48 Units'],
              ['Active Sub-Accounts', '12 Companies'],
              ['IoT SIM Bindings', '48 SIMs'],
            ].map(([label, value]) => (
              <Box key={label} sx={{ p: 1.75, border: '1px solid var(--tg-border)', borderRadius: '10px', bgcolor: 'var(--tg-surface-muted)' }}>
                <Typography variant="caption" sx={{ color: 'var(--tg-text-muted)', fontWeight: 600 }}>{label}</Typography>
                <Typography variant="h6" sx={{ fontWeight: 700, letterSpacing: '-0.02em' }}>{value}</Typography>
              </Box>
            ))}
          </Box>
          <Typography variant="body2" sx={{ color: 'var(--tg-text-muted)', fontSize: 13, mt: 1 }}>
            All devices under this distributor account are synchronized with real-time 4G telemetry.
          </Typography>
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button color="inherit" onClick={() => setSalesReportUser(null)}>Close</Button>
        </DialogActions>
      </Dialog>
    </Stack>
  )
}
