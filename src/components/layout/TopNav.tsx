import { Link, useLocation } from 'react-router-dom'
import { buildNavItems, isNavItemActive } from './navItems'

/** Horizontal main navigation shown in the app header on desktop screens. */
export default function TopNav({ alertCount }: { alertCount: number }) {
  const { pathname } = useLocation()
  const items = buildNavItems(alertCount)

  return (
    <nav className="top-nav" aria-label="Main navigation">
      {items.map(item => {
        const active = isNavItemActive(item, pathname)
        const Icon = item.icon
        return (
          <Link
            key={item.id}
            to={item.to}
            className={'top-nav-link' + (active ? ' is-active' : '')}
            aria-current={active ? 'page' : undefined}
            title={item.label}
          >
            <Icon size={16} className="top-nav-icon" />
            <span className="top-nav-label">{item.shortLabel}</span>
            {item.badge !== undefined && item.badge > 0 && (
              <span className="top-nav-badge">{item.badge > 99 ? '99+' : item.badge}</span>
            )}
          </Link>
        )
      })}
    </nav>
  )
}
