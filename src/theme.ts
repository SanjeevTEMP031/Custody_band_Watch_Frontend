import { alpha, createTheme, type PaletteMode } from '@mui/material/styles'

const FONT_STACK = "'Inter', 'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, Arial, sans-serif"

export const createAppTheme = (mode: PaletteMode) => {
  const light = mode === 'light'
  const border = light ? '#e4e9f0' : '#1d3954'
  const textPrimary = light ? '#0f1d2e' : '#edf4ff'
  const textSecondary = light ? '#5b6b7e' : '#b9c8d7'
  const subtleSurface = light ? '#f8fafc' : '#0c2440'

  return createTheme({
    palette: {
      mode,
      primary: {
        main: '#0b7fc7',
        light: '#4aa8e0',
        dark: '#08609a',
        contrastText: '#ffffff',
      },
      secondary: {
        main: '#102b46',
      },
      success: {
        main: '#0f9f6e',
      },
      warning: {
        main: '#d98a04',
      },
      error: {
        main: '#d92d20',
      },
      info: {
        main: '#0b7fc7',
      },
      background: {
        default: light ? '#f4f6f9' : '#071a2e',
        paper: light ? '#ffffff' : '#102b46',
      },
      text: {
        primary: textPrimary,
        secondary: textSecondary,
      },
      divider: border,
    },
    shape: {
      borderRadius: 10,
    },
    typography: {
      fontFamily: FONT_STACK,
      fontSize: 14,
      h1: { fontWeight: 700, letterSpacing: '-0.025em' },
      h2: { fontWeight: 700, letterSpacing: '-0.02em' },
      h3: { fontWeight: 700, letterSpacing: '-0.02em' },
      h4: { fontWeight: 700, letterSpacing: '-0.015em', fontSize: '1.6rem' },
      h5: { fontWeight: 700, letterSpacing: '-0.01em', fontSize: '1.25rem' },
      h6: { fontWeight: 600, letterSpacing: '-0.005em', fontSize: '1.05rem' },
      subtitle1: { fontWeight: 600 },
      subtitle2: { fontWeight: 600, letterSpacing: '0.005em' },
      body2: { lineHeight: 1.55 },
      caption: { letterSpacing: '0.01em' },
      overline: { fontWeight: 700, letterSpacing: '0.08em' },
      button: {
        textTransform: 'none',
        fontWeight: 600,
        letterSpacing: '0.005em',
      },
    },
    components: {
      MuiCssBaseline: {
        styleOverrides: {
          body: { fontFeatureSettings: "'cv11', 'ss01'" },
        },
      },
      MuiPaper: {
        styleOverrides: {
          root: { backgroundImage: 'none' },
          outlined: { borderColor: border },
        },
      },
      MuiCard: {
        defaultProps: { elevation: 0 },
        styleOverrides: {
          root: {
            border: `1px solid ${border}`,
            boxShadow: light
              ? '0 1px 2px rgba(15, 29, 46, 0.04), 0 1px 3px rgba(15, 29, 46, 0.06)'
              : 'none',
            borderRadius: 12,
          },
        },
      },
      MuiCardContent: {
        styleOverrides: {
          root: {
            padding: 20,
            '&:last-child': { paddingBottom: 20 },
          },
        },
      },
      MuiButton: {
        defaultProps: { disableElevation: true },
        styleOverrides: {
          root: {
            borderRadius: 8,
            boxShadow: 'none',
            paddingInline: 14,
            '&:hover': { boxShadow: 'none' },
          },
          sizeSmall: { paddingInline: 10, fontSize: '0.8125rem' },
          outlined: {
            borderColor: light ? '#d3dbe5' : border,
            '&:hover': { backgroundColor: subtleSurface },
          },
        },
      },
      MuiIconButton: {
        styleOverrides: {
          root: { borderRadius: 8 },
        },
      },
      MuiChip: {
        styleOverrides: {
          root: { borderRadius: 6, fontWeight: 600 },
          sizeSmall: { height: 24, fontSize: '0.75rem' },
          colorDefault: {
            backgroundColor: light ? '#eef2f6' : '#16324f',
            color: textSecondary,
          },
        },
      },
      MuiOutlinedInput: {
        styleOverrides: {
          root: {
            borderRadius: 8,
            backgroundColor: light ? '#ffffff' : 'transparent',
            '& .MuiOutlinedInput-notchedOutline': { borderColor: light ? '#d3dbe5' : border },
            '&:hover .MuiOutlinedInput-notchedOutline': { borderColor: light ? '#a9b5c3' : '#36597c' },
            '&.Mui-focused .MuiOutlinedInput-notchedOutline': { borderWidth: 1 },
            '&.Mui-focused': { boxShadow: `0 0 0 3px ${alpha('#0b7fc7', 0.18)}` },
          },
        },
      },
      MuiInputLabel: {
        styleOverrides: {
          root: { fontWeight: 500 },
        },
      },
      MuiTableHead: {
        styleOverrides: {
          root: {
            '& .MuiTableCell-head': {
              backgroundColor: subtleSurface,
              color: textSecondary,
              fontSize: '0.72rem',
              fontWeight: 700,
              letterSpacing: '0.06em',
              textTransform: 'uppercase',
            },
          },
        },
      },
      MuiTableCell: {
        styleOverrides: {
          root: { borderBottomColor: light ? '#eef2f6' : border },
        },
      },
      MuiTableRow: {
        styleOverrides: {
          root: {
            '&.MuiTableRow-hover:hover': { backgroundColor: subtleSurface },
          },
        },
      },
      MuiAlert: {
        styleOverrides: {
          root: { borderRadius: 10, alignItems: 'center' },
        },
        variants: [
          { props: { variant: 'standard', severity: 'info' }, style: { border: `1px solid ${alpha('#0b7fc7', 0.2)}` } },
          { props: { variant: 'standard', severity: 'success' }, style: { border: `1px solid ${alpha('#0f9f6e', 0.22)}` } },
          { props: { variant: 'standard', severity: 'warning' }, style: { border: `1px solid ${alpha('#d98a04', 0.25)}` } },
          { props: { variant: 'standard', severity: 'error' }, style: { border: `1px solid ${alpha('#d92d20', 0.22)}` } },
        ],
      },
      MuiDialog: {
        styleOverrides: {
          paper: { borderRadius: 14, boxShadow: '0 24px 48px -12px rgba(15, 29, 46, 0.25)' },
        },
      },
      MuiDialogTitle: {
        styleOverrides: {
          root: { fontWeight: 700, fontSize: '1.1rem', letterSpacing: '-0.01em' },
        },
      },
      MuiTooltip: {
        styleOverrides: {
          tooltip: {
            backgroundColor: '#0f1d2e',
            fontSize: '0.75rem',
            fontWeight: 500,
            borderRadius: 6,
            padding: '6px 10px',
          },
          arrow: { color: '#0f1d2e' },
        },
      },
      MuiTabs: {
        styleOverrides: {
          indicator: { height: 2.5, borderRadius: 2 },
        },
      },
      MuiTab: {
        styleOverrides: {
          root: { textTransform: 'none', fontWeight: 600, minHeight: 44 },
        },
      },
      MuiMenu: {
        styleOverrides: {
          paper: {
            borderRadius: 10,
            border: `1px solid ${border}`,
            boxShadow: '0 12px 28px -8px rgba(15, 29, 46, 0.18)',
          },
        },
      },
      MuiLinearProgress: {
        styleOverrides: {
          root: { borderRadius: 4 },
        },
      },
    },
  })
}
