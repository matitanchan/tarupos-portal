import { createHmac } from 'node:crypto'

const DEV_FALLBACK_PEPPER = 'dev-oauth-token-pepper-change-in-production'

function resolveTokenPepper(explicitSecret?: string): string {
  return (
    explicitSecret ||
    process.env.OAUTH_TOKEN_PEPPER ||
    process.env.BETTER_AUTH_SECRET ||
    DEV_FALLBACK_PEPPER
  )
}

/**
 * SEC-11: OAuth トークンをサーバーシークレット（ペッパー）付き HMAC-SHA256 でハッシュ化する。
 */
export function hashOAuthToken(rawToken: string, secret?: string): string {
  const pepper = resolveTokenPepper(secret)
  return createHmac('sha256', pepper).update(rawToken).digest('hex')
}
