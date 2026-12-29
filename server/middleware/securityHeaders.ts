import { buildSecurityHeaders } from '../services/securityHeadersPolicy'

export default defineEventHandler((event) => {
  const url = getRequestURL(event)
  const headers = buildSecurityHeaders({
    nodeEnv: process.env.NODE_ENV || 'development',
    appUrl: process.env.NUXT_PUBLIC_APP_URL || process.env.BETTER_AUTH_URL || 'http://localhost:30505',
    pathname: url.pathname,
  })

  for (const [name, value] of Object.entries(headers)) {
    setResponseHeader(event, name, value)
  }
})
