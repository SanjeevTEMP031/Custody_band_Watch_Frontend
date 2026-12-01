import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useDispatch } from 'react-redux'
import {
  LogOut,
  ChevronLeft,
  ChevronRight,
  X
} from 'lucide-react'
import { logout } from '../../store/authSlice'
import { clearAccessToken, listAlerts } from '../../services/api'
import { buildNavItems, isNavItemActive, NAV_GROUPS, type NavItem } from './navItems'
import './sidebar.css'

export interface SidebarProps {
  collapsed: boolean
  onToggleCollapse: () => void
  mobileOpen: boolean
  onCloseMobile: () => void
  alertCount?: number
}

export default function Sidebar({
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  alertCount: propAlertCount,
}: SidebarProps) {
  const location = useLocation()
  const dispatch = useDispatch()
  const navigate = useNavigate()
  const [internalAlertCount, setInternalAlertCount] = useState<number>(0)

  // Fetch or update alerts count if not provided
  useEffect(() => {
    // A count passed in by the parent is used directly (see effectiveAlertCount below).
    if (typeof propAlertCount === 'number') return
    let isMounted = true
    listAlerts(0, 100)
      .then(alerts => {
        if (!isMounted) return
        const active = (alerts || []).filter(a => (a.status || '').toLowerCase() !== 'resolved').length
        setInternalAlertCount(active)
      })
      .catch(() => {})
    return () => { isMounted = false }
  }, [propAlertCount, location.pathname])

  const effectiveAlertCount = typeof propAlertCount === 'number' ? propAlertCount : internalAlertCount

  const menuItems = buildNavItems(effectiveAlertCount)

  const handleLogout = () => {
    clearAccessToken()
    dispatch(logout())
    navigate('/admin/login', { replace: true })
  }

  const isItemActive = (item: NavItem) => isNavItemActive(item, location.pathname)

  return (
    <>
      {/* Mobile backdrop */}
      {mobileOpen && (
        <div
          className="sidebar-mobile-backdrop"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        className={'trackin-sidebar ' + (collapsed ? 'collapsed' : '') + ' ' + (mobileOpen ? 'mobile-open' : '')}
        aria-label="Main Left Sidebar Navigation"
      >
        {/* Sidebar Header & Branding */}
        <div className="sidebar-header">
          <Link to="/admin/dashboard" className="sidebar-brand" onClick={onCloseMobile}>
            <img
              className="sidebar-brand-logo"
              src={collapsed ? '/trackguard360-mark.svg' : '/trackguard360-logo-light.svg'}
              alt="TrackGuard 360 GPS & Monitoring"
            />
          </Link>

          {/* Close button for mobile */}
          <button
            type="button"
            className="sidebar-mobile-close-btn"
            onClick={onCloseMobile}
            aria-label="Close mobile menu"
          >
            <X size={20} />
          </button>
        </div>

        {/* Sidebar Navigation Items */}
        <nav className="sidebar-nav">
          {NAV_GROUPS.map(group => (
          <div className="nav-group" key={group}>
          <div className="nav-group-title" aria-hidden={collapsed}>
            {collapsed ? <span className="nav-group-rule" /> : group}
          </div>

          <ul className="nav-menu-list">
            {menuItems.filter(item => item.group === group).map(item => {
              const active = isItemActive(item)
              const IconComp = item.icon
              return (
                <li key={item.id} className="nav-menu-item">
                  <Link
                    to={item.to}
                    className={'nav-link ' + (active ? 'active' : '')}
                    onClick={onCloseMobile}
                    title={collapsed ? item.label : undefined}
                  >
                    <div className="nav-link-icon-wrap">
                      <IconComp size={19} className="nav-icon" />
                      {active && <span className="nav-active-glow" />}
                    </div>

                    {!collapsed && (
                      <span className="nav-link-label">{item.label}</span>
                    )}

                    {/* Notification badge for alerts */}
                    {item.badge !== undefined && item.badge > 0 && (
                      <span className={'nav-badge ' + (collapsed ? 'collapsed-badge' : '')}>
                        {item.badge > 99 ? '99+' : item.badge}
                      </span>
                    )}
                  </Link>
                </li>
              )
            })}
          </ul>
          </div>
          ))}
        </nav>

        {/* Sidebar Footer with Collapse Toggle & Logout */}
        <div className="sidebar-footer">
          {/* Quick collapse/expand button */}
          <button
            type="button"
            className="collapse-toggle-btn"
            onClick={onToggleCollapse}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <ChevronRight size={18} /> : (
              <>
                <ChevronLeft size={18} />
                <span className="collapse-toggle-label">Collapse sidebar</span>
              </>
            )}
          </button>

          {/* Logout button */}
          <button
            type="button"
            className="sidebar-logout-btn"
            onClick={handleLogout}
            title="Sign out from TrackGuard 360"
          >
            <LogOut size={18} className="logout-icon" />
            {!collapsed && <span className="logout-label">Sign out</span>}
          </button>
        </div>
      </aside>
    </>
  )
}
