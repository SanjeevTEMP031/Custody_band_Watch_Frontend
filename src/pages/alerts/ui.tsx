import type { ReactNode } from 'react'
import { Box } from '@mui/material'
import type { SxProps, Theme } from '@mui/material/styles'
import type { StatusTone } from './alertUi'

/**
 * Small presentational building blocks shared by the alerts, notifications, statistics,
 * users and self-service pages. They only wrap the shared classes from src/styles/ui.css.
 */

const toneColor: Record<StatusTone | 'primary', string> = {
  primary: 'var(--tg-primary)',
  info: 'var(--tg-primary)',
  success: 'var(--tg-success)',
  warning: 'var(--tg-warning)',
  danger: 'var(--tg-danger)',
  neutral: 'var(--tg-neutral)',
}

const toneSoft: Record<StatusTone | 'primary', string> = {
  primary: 'var(--tg-primary-soft)',
  info: 'var(--tg-primary-soft)',
  success: 'var(--tg-success-soft)',
  warning: 'var(--tg-warning-soft)',
  danger: 'var(--tg-danger-soft)',
  neutral: 'var(--tg-surface-sunken)',
}

export function StatusBadge({ tone, children }: { tone: StatusTone; children: ReactNode }) {
  return <span className={`tg-status tg-status--${tone}`}>{children}</span>
}

export function KpiGrid({ children, min = 180 }: { children: ReactNode; min?: number }) {
  return (
    <Box className="tg-kpi-grid" sx={{ gridTemplateColumns: `repeat(auto-fit, minmax(min(100%, ${min}px), 1fr))`, gap: 1.5 }}>
      {children}
    </Box>
  )
}

export function KpiTile({
  label,
  value,
  hint,
  icon,
  tone = 'primary',
}: {
  label: ReactNode
  value: ReactNode
  hint?: ReactNode
  icon?: ReactNode
  tone?: StatusTone | 'primary'
}) {
  return (
    <Box className="tg-kpi" sx={{ gap: 1, py: 2, px: 2.25, minWidth: 0 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
        <span className="tg-kpi-label">{label}</span>
        {icon && (
          <Box
            aria-hidden="true"
            sx={{
              width: 28,
              height: 28,
              borderRadius: '8px',
              display: 'grid',
              placeItems: 'center',
              color: toneColor[tone],
              bgcolor: toneSoft[tone],
              '& svg': { fontSize: 16 },
            }}
          >
            {icon}
          </Box>
        )}
      </Box>
      <span className="tg-kpi-value">{value}</span>
      {hint && <Box sx={{ fontSize: '0.75rem', color: 'var(--tg-text-muted)' }}>{hint}</Box>}
    </Box>
  )
}

export function SectionCard({
  title,
  subtitle,
  actions,
  children,
  sx,
}: {
  title?: ReactNode
  subtitle?: ReactNode
  actions?: ReactNode
  children: ReactNode
  sx?: SxProps<Theme>
}) {
  return (
    <Box className="tg-card" sx={[{ minWidth: 0 }, ...(Array.isArray(sx) ? sx : [sx])]}>
      {(title || actions) && (
        <Box className="tg-card-header">
          <Box sx={{ minWidth: 0 }}>
            {title && <h2 className="tg-card-title">{title}</h2>}
            {subtitle && <p className="tg-card-subtitle">{subtitle}</p>}
          </Box>
          {actions && <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>{actions}</Box>}
        </Box>
      )}
      {children}
    </Box>
  )
}

export function EmptyState({ icon, title, text }: { icon?: ReactNode; title: ReactNode; text?: ReactNode }) {
  return (
    <Box className="tg-empty">
      {icon && <Box className="tg-empty-icon" aria-hidden="true">{icon}</Box>}
      <span className="tg-empty-title">{title}</span>
      {text && <span className="tg-empty-text">{text}</span>}
    </Box>
  )
}

/** Horizontal scroll container so wide tables never cause page-level horizontal scroll. */
export function TableScroll({ children, sx }: { children: ReactNode; sx?: SxProps<Theme> }) {
  return <Box sx={[{ width: '100%', overflowX: 'auto' }, ...(Array.isArray(sx) ? sx : [sx])]}>{children}</Box>
}
