import { Alert, Stack } from '@mui/material'
import { SettingsOutlined } from '@mui/icons-material'
import PageHeader from '../../components/common/PageHeader'
import { EmptyState, SectionCard } from '../alerts/ui'

function SettingsPage() {
  return (
    <Stack spacing={2.5} sx={{ minWidth: 0 }}>
      <PageHeader eyebrow="Administration" icon={<SettingsOutlined />} title="Settings" subtitle="Platform configuration" />
      <Alert severity="info">
        The current backend API does not expose configuration settings. Settings are not shown as editable until a persistence endpoint is available.
      </Alert>
      <SectionCard title="Configuration">
        <EmptyState icon={<SettingsOutlined />} title="Nothing to show yet" text="Editable settings will appear here once a persistence endpoint is available." />
      </SectionCard>
    </Stack>
  )
}

export default SettingsPage
