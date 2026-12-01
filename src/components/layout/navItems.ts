import type { ComponentType } from 'react'
import {
  BarChart3,
  Bell,
  FileText,
  Home,
  MapPin,
  Radio,
  Settings,
  Smartphone,
  Wrench,
} from 'lucide-react'

export type NavGroup = 'Overview' | 'Operations' | 'Fleet' | 'Administration'

export interface NavItem {
  id: string
  label: string
  /** Compact label used in the top navigation bar. */
  shortLabel: string
  to: string
  icon: ComponentType<{ size?: number; className?: string }>
  badge?: number
  subPaths?: string[]
  group: NavGroup
}

export const NAV_GROUPS: NavGroup[] = ['Overview', 'Operations', 'Fleet', 'Administration']

/** Main navigation, shared by the desktop top bar and the mobile sidebar drawer. */
export function buildNavItems(alertCount: number): NavItem[] {
  return [
    { id: 'home', group: 'Overview', label: 'Home', shortLabel: 'Home', to: '/admin/dashboard', icon: Home, subPaths: ['/admin/dashboard'] },
    {
      id: 'monitoring', group: 'Operations', label: 'Monitoring Center', shortLabel: 'Monitoring',
      to: '/admin/monitoring-center', icon: Radio,
      subPaths: ['/admin/monitoring-center', '/admin/live-people', '/admin/location-history', '/admin/journeys'],
    },
    { id: 'geofence', group: 'Operations', label: 'Geofence', shortLabel: 'Geofence', to: '/admin/geofence', icon: MapPin, subPaths: ['/admin/geofence', '/admin/geofences'] },
    { id: 'alerts', group: 'Operations', label: 'Alerts', shortLabel: 'Alerts', to: '/admin/alerts', icon: Bell, badge: alertCount, subPaths: ['/admin/alerts', '/admin/notifications'] },
    {
      id: 'device-mgmt', group: 'Fleet', label: 'Device Management', shortLabel: 'Devices',
      to: '/admin/device-management', icon: Smartphone,
      subPaths: ['/admin/device-management', '/admin/add-device', '/admin/bulk-sell', '/admin/health-data'],
    },
    {
      id: 'statistics', group: 'Fleet', label: 'Statistics Center', shortLabel: 'Statistics',
      to: '/admin/device-statistics', icon: BarChart3,
      subPaths: ['/admin/device-statistics', '/admin/alarm-statistics', '/admin/user-statistics'],
    },
    {
      id: 'self-service', group: 'Administration', label: 'Self-Service', shortLabel: 'Self-Service',
      to: '/admin/self-help-integration', icon: Wrench,
      subPaths: ['/admin/self-help-integration', '/admin/redeem-voucher'],
    },
    {
      id: 'info-center', group: 'Administration', label: 'Information Center', shortLabel: 'Info Center',
      to: '/admin/reports', icon: FileText,
      subPaths: ['/admin/reports', '/admin/users', '/admin/attendance'],
    },
    { id: 'settings', group: 'Administration', label: 'Settings', shortLabel: 'Settings', to: '/admin/settings', icon: Settings, subPaths: ['/admin/settings'] },
  ]
}

export function isNavItemActive(item: NavItem, pathname: string): boolean {
  if (pathname === item.to) return true
  return Boolean(item.subPaths?.some(path => pathname.startsWith(path)))
}
