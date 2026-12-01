import { DevicesOutlined, MonitorHeartOutlined, MyLocationOutlined, PeopleAltOutlined } from '@mui/icons-material'
import HeaderDropdown from '../../pages/dashboard/HeaderDropdown'

export default function ManageDropdown() {
  return <HeaderDropdown id="manage" label="Manage" icon={<PeopleAltOutlined />} width={198} items={[
    { label: 'Device Management', icon: <DevicesOutlined />, to: '/admin/device-management' },
    { label: 'Monitoring Center', icon: <MyLocationOutlined />, to: '/admin/monitoring-center' },
    { label: 'Health Data', icon: <MonitorHeartOutlined />, to: '/admin/health-data' },
  ]} />
}
