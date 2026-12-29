const PUBLIC_ROUTE_PATHS = new Set<string>(['/login', '/register'])
const POS_TERMINAL_ALLOWED_PATHS = new Set<string>(['/login', '/register', '/oauth/consent', '/account'])

export interface RouteGuardInput {
  path: string
  fullPath: string
  user: { passkeyRegistered: boolean; passkeyRole?: 'admin' | 'pos_terminal' | null } | null
}

/**
 * REQ-01 + OWASP A01: グローバルルート認証・認可ガードの遷移先判定。
 * - 未ログイン: 公開ルート以外は /login?redirect=...
 * - 仮登録: /register 以外は /register
 * - 子端末パスキー (pos_terminal): /oauth/consent・/account 以外の管理画面は /login?error=admin_required
 */
export function resolveRouteGuardRedirect(input: RouteGuardInput): string | null {
  const normalizedPath = input.path.replace(/\/+$/, '') || '/'

  if (!input.user) {
    if (PUBLIC_ROUTE_PATHS.has(normalizedPath)) {
      return null
    }
    return `/login?redirect=${encodeURIComponent(input.fullPath || normalizedPath)}`
  }

  if (!input.user.passkeyRegistered) {
    if (normalizedPath === '/register') {
      return null
    }
    return '/register'
  }

  if (input.user.passkeyRole !== 'admin' && !POS_TERMINAL_ALLOWED_PATHS.has(normalizedPath)) {
    return '/login?error=admin_required'
  }

  return null
}
