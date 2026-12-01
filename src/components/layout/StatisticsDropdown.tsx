import { DevicesOutlined, GroupOutlined, InsightsOutlined, NotificationsActiveOutlined } from '@mui/icons-material'
import HeaderDropdown from '../../pages/dashboard/HeaderDropdown'

export default function StatisticsDropdown() {
  return <HeaderDropdown id="statistics" label="Statistical management" icon={<InsightsOutlined />} items={[
    { label: 'Alarm statistics', icon: <NotificationsActiveOutlined />, to: '/admin/alarm-statistics' },
    { label: 'Device statistics', icon: <DevicesOutlined />, to: '/admin/device-statistics' },
    { label: 'User statistics', icon: <GroupOutlined />, to: '/admin/user-statistics' },
  ]} />
}
