import { useState, useEffect } from 'react'
import {
  Alert,
  Box,
  Button,
  Checkbox,
  CircularProgress,
  FormControlLabel,
  IconButton,
  InputAdornment,
  MenuItem,
  Select,
  TextField,
  Typography,
} from '@mui/material'
import {
  Visibility,
  VisibilityOff,
  MailOutlineRounded,
  LockOutlined,
  LanguageRounded,
  MyLocationRounded,
  ShieldOutlined,
  NotificationsActiveOutlined,
  ArrowForwardRounded,
  VerifiedUserOutlined,
} from '@mui/icons-material'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { useDispatch } from 'react-redux'
import { useNavigate } from 'react-router-dom'
import { login } from '../../store/authSlice'
import { loginApi } from '../../services/api'
import PoweredByFooter from '../../components/common/PoweredByFooter'
import './LoginPage.css'

const FEATURES = [
  {
    icon: <MyLocationRounded fontSize="small" />,
    title: 'Live GPS tracking',
    text: 'Verified position fixes for every custody band.',
  },
  {
    icon: <ShieldOutlined fontSize="small" />,
    title: 'Geofence & route compliance',
    text: 'Approved routes, zones and deviation detection.',
  },
  {
    icon: <NotificationsActiveOutlined fontSize="small" />,
    title: 'Instant incident alerts',
    text: 'Tamper, breach and deviation alarms in real time.',
  },
]

/** Decorative illustration: dotted map, glowing route, geofence ring and a live device marker. */
function BrandIllustration() {
  return (
    <svg className="lg-illustration" viewBox="0 0 560 300" aria-hidden="true" focusable="false">
      <defs>
        <pattern id="lg-dots" width="12" height="12" patternUnits="userSpaceOnUse">
          <circle cx="6" cy="6" r="1.4" fill="#3f78a8" />
        </pattern>
        <linearGradient id="lg-route-stroke" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.15" />
          <stop offset="55%" stopColor="#38bdf8" />
          <stop offset="100%" stopColor="#7dd3fc" />
        </linearGradient>
        <radialGradient id="lg-halo">
          <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#38bdf8" stopOpacity="0" />
        </radialGradient>
        <filter id="lg-blur" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="4" />
        </filter>
      </defs>
      <g fill="url(#lg-dots)" opacity="0.55">
        <path d="M20 70 120 40 210 60 240 120 200 170 150 200 90 180 40 140Z" />
        <path d="M260 40 380 30 470 50 540 90 520 150 430 170 350 150 290 110Z" />
        <path d="M150 220 230 210 260 260 220 295 170 290Z" />
        <path d="M380 200 470 190 520 240 460 280 400 265Z" />
      </g>
      <circle className="lg-fence" cx="420" cy="118" r="54" />
      <path className="lg-route-glow" d="M60 230 C 140 150, 210 210, 280 150 S 380 70, 420 118" filter="url(#lg-blur)" />
      <path className="lg-route" d="M60 230 C 140 150, 210 210, 280 150 S 380 70, 420 118" stroke="url(#lg-route-stroke)" />
      <circle cx="60" cy="230" r="5" className="lg-waypoint" />
      <circle cx="280" cy="150" r="4" className="lg-waypoint lg-waypoint--mid" />
      <circle cx="420" cy="118" r="26" fill="url(#lg-halo)" />
      <circle cx="420" cy="118" r="14" className="lg-pulse" />
      <circle cx="420" cy="118" r="7" className="lg-device" />
    </svg>
  )
}

const loginSchema = z.object({
  email: z.string().email('Enter a valid work email.'),
  password: z.string().min(1, 'Enter your password.'),
  remember: z.boolean().optional(),
})

type LoginFormValues = z.infer<typeof loginSchema>

const LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'es', label: 'Español (Spanish)' },
  { code: 'fr', label: 'Français (French)' },
  { code: 'de', label: 'Deutsch (German)' },
  { code: 'zh', label: '中文 (Chinese)' },
  { code: 'hi', label: 'हिन्दी (Hindi)' },
  { code: 'ar', label: 'العربية (Arabic)' },
  { code: 'ru', label: 'Русский (Russian)' },
]

function LoginPage() {
  const dispatch = useDispatch()
  const navigate = useNavigate()
  const [showPassword, setShowPassword] = useState(false)
  const [loginError, setLoginError] = useState('')
  const [selectedLanguage, setSelectedLanguage] = useState('en')

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '', remember: false },
  })

  // Ensure username and password are kept completely clear on initial load
  useEffect(() => {
    reset({ email: '', password: '', remember: false })
    setValue('email', '')
    setValue('password', '')

    // Wipe any aggressive browser auto-fill on load
    const clearTimer = setTimeout(() => {
      const emailInput = document.querySelector('input[type="email"]') as HTMLInputElement | null
      const passInput = document.querySelector('input[type="password"]') as HTMLInputElement | null
      if (emailInput && emailInput.value === 'awsdevopskumar2026@gmail.com') {
        emailInput.value = ''
      }
      if (passInput && passInput.value) {
        passInput.value = ''
      }
    }, 120)

    return () => clearTimeout(clearTimer)
  }, [reset, setValue])

  const onSubmit = async (values: LoginFormValues) => {
    setLoginError('')
    try {
      const user = await loginApi(values.email, values.password, values.remember ?? false)
      dispatch(
        login({
          id: user.id,
          email: user.email,
          name: user.full_name || user.email,
          role: user.role || 'user',
        }),
      )
      navigate('/admin/dashboard', { replace: true })
    } catch (error) {
      setLoginError(error instanceof Error ? error.message : 'Unable to sign in.')
    }
  }

  return (
    <Box className="lg-root">
      {/* ---------- Brand panel ---------- */}
      <Box component="section" className="lg-brand" aria-label="TrackGuard 360 platform overview">
        <Box className="lg-brand-inner">
          <img className="lg-brand-logo" src="/trackguard360-logo-light.svg" alt="TrackGuard 360 GPS & Monitoring" />

          <Box className="lg-brand-copy lg-reveal">
            <span className="lg-live-pill"><span className="lg-live-dot" />Live monitoring platform</span>
            <Typography component="h2" className="lg-headline">
              Real-time custody monitoring.
            </Typography>
            <Typography component="p" className="lg-subcopy">
              Track, verify and respond from a single secure console.
            </Typography>
          </Box>

          <Box className="lg-visual lg-reveal lg-reveal--2">
            <BrandIllustration />
            <Box className="lg-visual-card" aria-hidden="true">
              <span className="lg-visual-card-icon"><VerifiedUserOutlined sx={{ fontSize: 16 }} /></span>
              <span className="lg-visual-card-text">
                <strong>On approved route</strong>
                <span>GPS fix verified · inside geofence</span>
              </span>
            </Box>
          </Box>

          <Box component="ul" className="lg-features lg-reveal lg-reveal--3">
            {FEATURES.map(feature => (
              <li key={feature.title} className="lg-feature">
                <span className="lg-feature-icon">{feature.icon}</span>
                <span className="lg-feature-text">
                  <strong>{feature.title}</strong>
                  <span>{feature.text}</span>
                </span>
              </li>
            ))}
          </Box>

          <Typography component="p" className="lg-brand-foot">
            Authorized personnel only
          </Typography>
        </Box>
      </Box>

      {/* ---------- Form panel ---------- */}
      <Box component="main" className="lg-form-panel">
        <Box className="lg-topbar">
          <img className="lg-mobile-logo" src="/trackguard360-logo.svg" alt="TrackGuard 360 GPS & Monitoring" />
          <Select
            size="small"
            value={selectedLanguage}
            onChange={(e) => setSelectedLanguage(e.target.value)}
            className="lg-language"
            inputProps={{ 'aria-label': 'Select language' }}
            title="Select language"
            renderValue={(code) => LANGUAGES.find(lang => lang.code === code)?.label ?? code}
            startAdornment={
              <InputAdornment position="start">
                <LanguageRounded sx={{ fontSize: 18 }} />
              </InputAdornment>
            }
            MenuProps={{
              anchorOrigin: { vertical: 'bottom', horizontal: 'right' },
              transformOrigin: { vertical: 'top', horizontal: 'right' },
            }}
          >
            {LANGUAGES.map((lang) => (
              <MenuItem key={lang.code} value={lang.code} sx={{ fontSize: '0.85rem' }}>
                {lang.label}
              </MenuItem>
            ))}
          </Select>
        </Box>

        <Box className="lg-form-center">
          <Box className="lg-card lg-reveal">
            <Box className="lg-card-head">
              <span className="lg-card-badge"><LockOutlined sx={{ fontSize: 20 }} /></span>
              <Typography component="h1" className="lg-title">Welcome back</Typography>
              <Typography component="p" className="lg-subtitle">Sign in to the TrackGuard360 operations console.</Typography>
            </Box>

            <Box component="form" noValidate onSubmit={handleSubmit(onSubmit)} autoComplete="off" className="lg-form">
              {/* Invisible dummy inputs to defeat aggressive browser auto-fill */}
              <input type="text" style={{ display: 'none' }} tabIndex={-1} autoComplete="off" />
              <input type="password" style={{ display: 'none' }} tabIndex={-1} autoComplete="off" />

              {loginError && <Alert severity="error" className="lg-error">{loginError}</Alert>}

              <Box className="lg-field">
                <label htmlFor="login-email" className="lg-label">Work email</label>
                <TextField
                  id="login-email"
                  placeholder="name@agency.gov"
                  type="email"
                  fullWidth
                  autoComplete="new-password"
                  {...register('email')}
                  error={Boolean(errors.email)}
                  helperText={errors.email?.message}
                  slotProps={{
                    input: {
                      startAdornment: (
                        <InputAdornment position="start">
                          <MailOutlineRounded fontSize="small" />
                        </InputAdornment>
                      ),
                    },
                    htmlInput: {
                      'aria-label': 'Email address',
                      autoComplete: 'new-password',
                      autoCorrect: 'off',
                      spellCheck: 'false',
                    },
                  }}
                />
              </Box>

              <Box className="lg-field">
                <Box className="lg-label-row">
                  <label htmlFor="login-password" className="lg-label">Password</label>
                  <Button
                    className="lg-link"
                    size="small"
                    onClick={() => setLoginError('Contact your administrator to reset your password.')}
                  >
                    Forgot password?
                  </Button>
                </Box>
                <TextField
                  id="login-password"
                  placeholder="Enter your password"
                  type={showPassword ? 'text' : 'password'}
                  fullWidth
                  autoComplete="new-password"
                  {...register('password')}
                  error={Boolean(errors.password)}
                  helperText={errors.password?.message}
                  slotProps={{
                    htmlInput: {
                      'aria-label': 'Password',
                      autoComplete: 'new-password',
                    },
                    input: {
                      startAdornment: (
                        <InputAdornment position="start">
                          <LockOutlined fontSize="small" />
                        </InputAdornment>
                      ),
                      endAdornment: (
                        <InputAdornment position="end">
                          <IconButton
                            className="lg-eye"
                            onClick={() => setShowPassword((value) => !value)}
                            edge="end"
                            size="small"
                            aria-label={showPassword ? 'Hide password' : 'Show password'}
                          >
                            {showPassword ? <VisibilityOff fontSize="small" /> : <Visibility fontSize="small" />}
                          </IconButton>
                        </InputAdornment>
                      ),
                    },
                  }}
                />
              </Box>

              <FormControlLabel
                className="lg-remember"
                control={<Checkbox size="small" {...register('remember')} />}
                label="Keep me signed in"
              />

              <Button
                className="lg-submit"
                type="submit"
                variant="contained"
                size="large"
                fullWidth
                disabled={isSubmitting}
                endIcon={isSubmitting ? undefined : <ArrowForwardRounded />}
              >
                {isSubmitting ? (
                  <>
                    <CircularProgress size={18} color="inherit" thickness={5} />
                    <span>Signing in...</span>
                  </>
                ) : 'Sign in'}
              </Button>
            </Box>

            <Box className="lg-card-foot">
              Need access? Contact your system administrator.
            </Box>
          </Box>
        </Box>

        <PoweredByFooter />
      </Box>
    </Box>
  )
}

export default LoginPage
