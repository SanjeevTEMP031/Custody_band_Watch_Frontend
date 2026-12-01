import { CardGiftcardOutlined, PersonOutlined, TerminalOutlined } from '@mui/icons-material'
import HeaderDropdown from '../../pages/dashboard/HeaderDropdown'

export default function SelfServiceDropdown() {
  return <HeaderDropdown id="self-service" label="Self-service" icon={<PersonOutlined />} width={186} items={[
    { label: 'Self-help integration', icon: <TerminalOutlined />, to: '/admin/self-help-integration' },
    { label: 'Redeem Voucher', icon: <CardGiftcardOutlined />, to: '/admin/redeem-voucher' },
  ]} />
}
