import react from '@vitejs/plugin-react'
import { createLogger, defineConfig, loadEnv } from 'vite'

// A proxied WebSocket (e.g. /api/v1/alerts/live) is dropped whenever the browser tab sleeps or
// closes, the backend restarts, or the network blips. The app reconnects on its own, but Vite logs
// each abort as a "ws proxy error" with a stack trace. Hide only those routine disconnects; every
// other proxy error (backend unreachable, bad target, ...) is still logged.
const ROUTINE_SOCKET_CODES = new Set(['ECONNABORTED', 'ECONNRESET', 'EPIPE'])

const logger = createLogger()
const logError = logger.error.bind(logger)
logger.error = (message, options) => {
  const code = (options?.error as NodeJS.ErrnoException | undefined)?.code
  if (message.includes('ws proxy') && code && ROUTINE_SOCKET_CODES.has(code)) return
  logError(message, options)
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const apiBaseUrl = env.VITE_API_BASE_URL ?? '/api/v1'
  const proxyTarget = env.VITE_API_PROXY_TARGET?.trim()
  const usesRelativeApiBase = !/^https?:\/\//i.test(apiBaseUrl)

  if (mode === 'development' && usesRelativeApiBase && !proxyTarget) {
    console.warn(
      'VITE_API_BASE_URL is relative. Set VITE_API_PROXY_TARGET to the backend laptop origin in .env.local.'
    )
  }

  return {
    customLogger: logger,
    plugins: [react()],
    server: proxyTarget && usesRelativeApiBase
      ? {
          proxy: {
            '/api': {
              target: proxyTarget,
              changeOrigin: true,
              ws: true,
            },
          },
        }
      : undefined,
  }
})
