export function buildSecurityHeaders(options: {
  nodeEnv: string
  appUrl: string
  pathname?: string
}): Record<string, string> {
  const normalizedPath = (options.pathname || '').replace(/\/+$/, '').toLowerCase()
  const cspDirectives = [
    "default-src 'self'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
    "img-src 'self' data: blob:",
    "style-src 'self' 'unsafe-inline'",
    "script-src 'self' 'unsafe-inline'",
  ]
  if (normalizedPath === '/vault/handoff') {
    cspDirectives.push("connect-src 'self' http://127.0.0.1:*")
  }

  const headers: Record<string, string> = {
    'X-Frame-Options': 'DENY',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    'Content-Security-Policy': cspDirectives.join('; '),
  }

  if (options.nodeEnv === 'production' && options.appUrl.startsWith('https://')) {
    headers['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains'
  }

  return headers
}
