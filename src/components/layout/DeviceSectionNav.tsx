import { Box, Button } from '@mui/material'
import { Link, useLocation } from 'react-router-dom'

/** Segmented-control style navigation shared by the device management section pages. */
export default function DeviceSectionNav() {
  const { pathname } = useLocation()
  return (
    <Box
      component="nav"
      aria-label="Device sections"
      sx={{
        display: 'inline-flex',
        alignSelf: 'flex-start',
        gap: 0.5,
        p: 0.5,
        mb: 1,
        maxWidth: '100%',
        overflowX: 'auto',
        bgcolor: 'var(--tg-surface-sunken)',
        border: '1px solid var(--tg-border)',
        borderRadius: '10px',
        scrollbarWidth: 'none',
      }}
    >
      {[
        ['Device', '/admin/device-management'],
        ['Add Device', '/admin/add-device'],
        ['Managing user list', '/admin/users'],
        ['Bulk Sell', '/admin/bulk-sell'],
        ['SIM Card Management', '/admin/sim-cards'],
      ].map(([label, to]) => {
        const active = pathname === to
        return (
          <Button
            key={to}
            component={Link}
            to={to}
            aria-current={active ? 'page' : undefined}
            sx={{
              flexShrink: 0,
              height: 32,
              px: 1.75,
              borderRadius: '7px',
              fontSize: 13,
              fontWeight: active ? 600 : 500,
              whiteSpace: 'nowrap',
              textTransform: 'none',
              color: active ? 'var(--tg-text)' : 'var(--tg-text-muted)',
              bgcolor: active ? 'var(--tg-surface)' : 'transparent',
              boxShadow: active ? 'var(--tg-shadow-sm)' : 'none',
              '&:hover': {
                bgcolor: active ? 'var(--tg-surface)' : 'rgba(15, 29, 46, 0.04)',
                color: 'var(--tg-text)',
              },
            }}
          >
            {label}
          </Button>
        )
      })}
    </Box>
  )
}
