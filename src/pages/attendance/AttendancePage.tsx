import { Alert, Stack } from '@mui/material'
import { EventAvailableOutlined } from '@mui/icons-material'
import PageHeader from '../../components/common/PageHeader'
import { EmptyState, SectionCard } from '../alerts/ui'

function AttendancePage() {
  return (
    <Stack spacing={2.5} sx={{ minWidth: 0 }}>
      <PageHeader eyebrow="Operations" icon={<EventAvailableOutlined />} title="Attendance" subtitle="Attendance records and time summaries" />
      <Alert severity="info">
        Attendance data is not available because the current backend API does not expose an attendance endpoint.
      </Alert>
      <SectionCard title="Attendance records">
        <EmptyState icon={<EventAvailableOutlined />} title="Nothing to show yet" text="Attendance records and time summaries will appear here once the API provides them." />
      </SectionCard>
    </Stack>
  )
}

export default AttendancePage
