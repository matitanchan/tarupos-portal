import {
  checkContentLengthLimit,
  createInMemoryRateLimiter,
  resolveRateLimitTier,
} from '../services/rateLimitPolicy'

const limiter = createInMemoryRateLimiter()

export default defineEventHandler((event) => {
  const url = getRequestURL(event)
  if (!url.pathname.startsWith('/api/')) {
    return
  }

  // SEC-09: Content-Length による事前ボディサイズ制限（OOM / DoS 防止）
  const rawContentLength = getHeader(event, 'content-length')
  if (rawContentLength) {
    const parsedLength = Number.parseInt(rawContentLength, 10)
    if (Number.isFinite(parsedLength) && parsedLength >= 0) {
      const sizeCheck = checkContentLengthLimit(url.pathname, parsedLength)
      if (!sizeCheck.allowed) {
        throw createError({
          statusCode: 413,
          statusMessage: 'PAYLOAD_TOO_LARGE',
          data: {
            error: {
              code: 'PAYLOAD_TOO_LARGE',
              message: 'リクエストサイズが上限を超えています。',
            },
          },
        })
      }
    }
  }

  // SEC-09: IP ベースのレート制限
  const forwarded = getHeader(event, 'x-forwarded-for')?.split(',')[0]?.trim()
  const remoteAddr = forwarded || event.node.req.socket?.remoteAddress || 'unknown'
  const tier = resolveRateLimitTier(url.pathname)
  const key = `${remoteAddr}:${tier.name}`
  const result = limiter.consume(key, tier.maxRequests, tier.windowMs)

  setResponseHeader(event, 'X-RateLimit-Limit', String(tier.maxRequests))
  setResponseHeader(event, 'X-RateLimit-Remaining', String(result.remaining))

  if (!result.allowed) {
    setResponseHeader(event, 'Retry-After', result.retryAfterSeconds)
    throw createError({
      statusCode: 429,
      statusMessage: 'TOO_MANY_REQUESTS',
      data: {
        error: {
          code: 'TOO_MANY_REQUESTS',
          message: 'リクエスト回数が上限を超えました。しばらく待ってから再試行してください。',
        },
      },
    })
  }
})
