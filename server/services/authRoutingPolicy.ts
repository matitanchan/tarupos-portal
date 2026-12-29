const ALLOWED_BETTER_AUTH_PATHS = new Set<string>([
  // 基本セッション・ヘルスチェック・JWKS
  '/api/auth/get-session',
  '/api/auth/sign-out',
  '/api/auth/ok',
  '/api/auth/jwks',
  '/api/auth/token',
  // パスキー認証・登録・管理
  '/api/auth/passkey/generate-register-options',
  '/api/auth/passkey/verify-registration',
  '/api/auth/passkey/generate-authenticate-options',
  '/api/auth/passkey/verify-authentication',
  '/api/auth/passkey/list-user-passkeys',
  '/api/auth/passkey/delete-passkey',
  '/api/auth/passkey/update-passkey',
  // Better Auth oauthProvider 公式エンドポイント（動的クライアント登録・管理系は除外）
  '/api/auth/oauth2/authorize',
  '/api/auth/oauth2/consent',
  '/api/auth/oauth2/continue',
  '/api/auth/oauth2/token',
  '/api/auth/oauth2/revoke',
  '/api/auth/oauth2/userinfo',
  '/api/auth/oauth2/end-session',
  '/api/auth/oauth2/end-session/confirm',
  '/api/auth/.well-known/openid-configuration',
  '/api/auth/.well-known/oauth-authorization-server',
])

const SESSION_COOKIE_NAMES = new Set<string>([
  'better-auth.session_token',
  '__Secure-better-auth.session_token',
])

/**
 * Better Auth エンドポイントのパスを正規化する（末尾スラッシュ除去＋小文字化）。
 */
export function normalizeAuthPath(pathname: string): string {
  const trimmed = pathname.replace(/\/+$/, '')
  return (trimmed || '/').toLowerCase()
}

/**
 * 許可リスト（Allowlist）に含まれる Better Auth エンドポイントのみ true を返す。
 */
export function isAllowedBetterAuthPath(pathname: string): boolean {
  return ALLOWED_BETTER_AUTH_PATHS.has(normalizeAuthPath(pathname))
}

/**
 * Better Auth の Set-Cookie ヘッダ群から、当該レスポンスで発行された生の session.token を抽出する。
 * Cookie 値は `<rawToken>.<signature>`（必要に応じて URL エンコード済み）の形式。
 */
export function extractSessionTokenFromSetCookie(setCookieHeaders: string[]): string | null {
  for (const header of setCookieHeaders) {
    const firstPart = header.split(';', 1)[0]?.trim()
    if (!firstPart) continue
    const eqIndex = firstPart.indexOf('=')
    if (eqIndex <= 0) continue

    const cookieName = firstPart.slice(0, eqIndex).trim()
    if (!SESSION_COOKIE_NAMES.has(cookieName)) continue

    const rawValue = firstPart.slice(eqIndex + 1).trim()
    if (!rawValue) continue

    let decoded = rawValue
    try {
      decoded = decodeURIComponent(rawValue)
    } catch {
      // 不正なエンコードの場合はそのまま扱う
    }

    const dotIndex = decoded.indexOf('.')
    const sessionToken = (dotIndex > 0 ? decoded.slice(0, dotIndex) : decoded).trim()
    if (sessionToken) {
      return sessionToken
    }
  }
  return null
}
