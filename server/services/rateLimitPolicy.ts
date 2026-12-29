export interface RateLimitTier {
  name: 'auth' | 'pos' | 'api'
  maxRequests: number
  windowMs: number
}

export interface RateLimitConsumeResult {
  allowed: boolean
  remaining: number
  retryAfterSeconds: number
}

const AUTH_STRICT_PREFIXES = [
  '/api/onboarding/',
  '/api/auth/passkey/',
  '/api/auth/oauth2/token',
  '/api/auth/oauth2/revoke',
  '/api/terminals/register',
]

export const JSON_MAX_CONTENT_LENGTH = 256 * 1024 // 256 KB
export const POS_SYNC_MAX_CONTENT_LENGTH = 2 * 1024 * 1024 // 2 MB (マスタ / 取引同期バッチ)
export const UPLOAD_MAX_CONTENT_LENGTH = Math.floor(5.5 * 1024 * 1024) // 5.5 MB (レシートロゴ 5MB + multipart overhead)
export const PAYMENT_ICON_UPLOAD_MAX_CONTENT_LENGTH = Math.floor(10.5 * 1024 * 1024) // 10.5 MB (決済アイコン / 証憑 10MB + multipart overhead)
export const CUSTOMER_DISPLAY_MEDIA_UPLOAD_MAX_CONTENT_LENGTH = 52 * 1024 * 1024 // 52 MB (動画 50MB + multipart overhead)
export const DIGITAL_DL_PDF_UPLOAD_MAX_CONTENT_LENGTH = 202 * 1024 * 1024 // 202 MB (電子版 PDF 200MB + multipart overhead)

export function resolveRateLimitTier(pathname: string): RateLimitTier {
  const normalized = pathname.toLowerCase()
  if (AUTH_STRICT_PREFIXES.some(prefix => normalized.startsWith(prefix))) {
    return { name: 'auth', maxRequests: 20, windowMs: 60_000 }
  }
  if (normalized.startsWith('/api/pos/')) {
    return { name: 'pos', maxRequests: 300, windowMs: 60_000 }
  }
  return { name: 'api', maxRequests: 120, windowMs: 60_000 }
}

export function checkContentLengthLimit(
  pathname: string,
  contentLengthBytes: number,
): { allowed: boolean; maxBytes: number } {
  const isDigitalDlPdfUpload = /^\/api\/items\/[^/]+\/digital-pdf\/?$/i.test(pathname)
  const isCustomerDisplayMediaUpload =
    /^\/api\/stores\/[^/]+\/customer-display\/media\/?$/i.test(pathname)
  const isReceiptImageUpload = /^\/api\/stores\/[^/]+\/receipt-image\/?$/i.test(pathname)
  const isPaymentIconUpload =
    /^\/api\/payment-(?:groups|methods)\/[^/]+\/icon\/?$/i.test(pathname) ||
    /^\/api\/(?:expenses|inventory\/purchases)\/[^/]+\/documents\/?$/i.test(pathname)
  const isPosMasterPush =
    /^\/api\/pos\/masters\/sync\/?$/i.test(pathname) ||
    /^\/api\/pos\/transactions\/sync\/?$/i.test(pathname)
  const maxBytes = isDigitalDlPdfUpload
    ? DIGITAL_DL_PDF_UPLOAD_MAX_CONTENT_LENGTH
    : isCustomerDisplayMediaUpload
      ? CUSTOMER_DISPLAY_MEDIA_UPLOAD_MAX_CONTENT_LENGTH
      : isPaymentIconUpload
        ? PAYMENT_ICON_UPLOAD_MAX_CONTENT_LENGTH
        : isReceiptImageUpload
          ? UPLOAD_MAX_CONTENT_LENGTH
          : isPosMasterPush
            ? POS_SYNC_MAX_CONTENT_LENGTH
            : JSON_MAX_CONTENT_LENGTH
  return {
    allowed: contentLengthBytes <= maxBytes,
    maxBytes,
  }
}

export function createInMemoryRateLimiter() {
  const buckets = new Map<string, { count: number; resetAt: number }>()

  return {
    consume(
      key: string,
      maxRequests: number,
      windowMs: number,
      nowMs = Date.now(),
    ): RateLimitConsumeResult {
      // メモリ肥大化防止のため定期的に期限切れバケットを掃除
      if (buckets.size > 10_000) {
        for (const [k, v] of buckets.entries()) {
          if (v.resetAt <= nowMs) {
            buckets.delete(k)
          }
        }
      }

      const existing = buckets.get(key)
      if (!existing || existing.resetAt <= nowMs) {
        buckets.set(key, { count: 1, resetAt: nowMs + windowMs })
        return {
          allowed: true,
          remaining: Math.max(0, maxRequests - 1),
          retryAfterSeconds: 0,
        }
      }

      if (existing.count >= maxRequests) {
        const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAt - nowMs) / 1000))
        return {
          allowed: false,
          remaining: 0,
          retryAfterSeconds,
        }
      }

      existing.count += 1
      return {
        allowed: true,
        remaining: Math.max(0, maxRequests - existing.count),
        retryAfterSeconds: 0,
      }
    },
  }
}
