import { Alert, Stack } from '@mui/material'
import { AssessmentOutlined } from '@mui/icons-material'
import PageHeader from '../../components/common/PageHeader'
import { EmptyState, SectionCard } from '../alerts/ui'

function ReportsPage() {
  return (
    <Stack spacing={2.5} sx={{ minWidth: 0 }}>
      <PageHeader eyebrow="Insights" icon={<AssessmentOutlined />} title="Reports" subtitle="Export and analytics" />
      <Alert severity="info">
        Report generation and export endpoints are not available in the current backend API.
      </Alert>
      <SectionCard title="Generated reports">
        <EmptyState icon={<AssessmentOutlined />} title="Nothing to show yet" text="Reports will appear here once the backend exposes report generation and export." />
      </SectionCard>
    </Stack>
  )
}

export default ReportsPage
