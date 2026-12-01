import type { ReactNode } from 'react'
import { Box, Typography } from '@mui/material'

export interface PageHeaderProps {
  /** Main page title, e.g. "Device Management". */
  title: ReactNode
  /** One-line description shown under the title. */
  subtitle?: ReactNode
  /** Small uppercase label above the title, e.g. "Operations". */
  eyebrow?: ReactNode
  /** Icon rendered in a tinted tile to the left of the title. */
  icon?: ReactNode
  /** Buttons / controls aligned to the right (wraps below on small screens). */
  actions?: ReactNode
  /** Optional content under the header row (tabs, filters, chips). */
  children?: ReactNode
}

/**
 * Standard page header used across the admin console so every page starts with the
 * same title hierarchy, spacing and action placement.
 */
export default function PageHeader({ title, subtitle, eyebrow, icon, actions, children }: PageHeaderProps) {
  return (
    <Box component="header" className="tg-page-header">
      <Box className="tg-page-header-row">
        <Box className="tg-page-header-main">
          {icon && <Box className="tg-page-header-icon" aria-hidden="true">{icon}</Box>}
          <Box sx={{ minWidth: 0 }}>
            {eyebrow && <Typography component="div" className="tg-page-eyebrow">{eyebrow}</Typography>}
            <Typography component="h1" className="tg-page-title">{title}</Typography>
            {subtitle && <Typography component="p" className="tg-page-subtitle">{subtitle}</Typography>}
          </Box>
        </Box>
        {actions && <Box className="tg-page-header-actions">{actions}</Box>}
      </Box>
      {children && <Box className="tg-page-header-extra">{children}</Box>}
    </Box>
  )
}
