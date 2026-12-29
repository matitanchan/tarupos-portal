import { ServiceError } from './errors'

export type PasskeyRole = 'admin' | 'pos_terminal'

export interface AuthenticatedSessionContext {
  userId: string
  passkeyRole: PasskeyRole | null
  passkeyRegistered: boolean
}

export function canAccessAdminEndpoint(session: AuthenticatedSessionContext): boolean {
  return session.passkeyRegistered && session.passkeyRole === 'admin'
}

export function canAuthorizePosOidc(session: AuthenticatedSessionContext): boolean {
  return (
    session.passkeyRegistered &&
    (session.passkeyRole === 'admin' || session.passkeyRole === 'pos_terminal')
  )
}

export function assertAdminAccess(session: AuthenticatedSessionContext): void {
  if (!session.passkeyRegistered) {
    throw new ServiceError('PASSKEY_REQUIRED', 'パスキーの登録を完了してください。')
  }
  if (session.passkeyRole !== 'admin') {
    throw new ServiceError('FORBIDDEN', 'この操作には管理者パスキーが必要です。')
  }
}

export function assertPosOidcAccess(session: AuthenticatedSessionContext): void {
  if (!session.passkeyRegistered) {
    throw new ServiceError('PASSKEY_REQUIRED', 'パスキーの登録を完了してください。')
  }
  if (session.passkeyRole !== 'admin' && session.passkeyRole !== 'pos_terminal') {
    throw new ServiceError('FORBIDDEN', 'POS OIDC 認可の権限がありません。')
  }
}

export interface PasskeyMutationContext {
  passkeyRegistered: boolean
  passkeyRole: PasskeyRole | null
  hasActivePendingRegistration: boolean
  passkeyCount: number
}

const PASSKEY_REGISTRATION_PATHS = new Set<string>([
  '/api/auth/passkey/generate-register-options',
  '/api/auth/passkey/verify-registration',
])

const PASSKEY_MANAGEMENT_PATHS = new Set<string>([
  '/api/auth/passkey/delete-passkey',
  '/api/auth/passkey/update-passkey',
])

export function isPasskeyRegistrationPath(normalizedPath: string): boolean {
  return PASSKEY_REGISTRATION_PATHS.has(normalizedPath)
}

export function isPasskeyManagementPath(normalizedPath: string): boolean {
  return PASSKEY_MANAGEMENT_PATHS.has(normalizedPath)
}

/**
 * 新規パスキー登録（generate-register-options / verify-registration）の許可判定。
 * - 本登録済みの管理者（admin）セッション
 * - または有効期限内の仮登録中（passkey 0 件）セッション
 * のみ許可し、pos_terminal ロール等は拒否する。
 */
export function canRegisterPasskey(ctx: PasskeyMutationContext): boolean {
  if (ctx.passkeyRegistered && ctx.passkeyRole === 'admin') {
    return true
  }
  if (!ctx.passkeyRegistered && ctx.passkeyCount === 0 && ctx.hasActivePendingRegistration) {
    return true
  }
  return false
}

/**
 * パスキー削除・更新（delete-passkey / update-passkey）の許可判定。
 * 本登録済みの管理者（admin）セッションのみ許可する。
 */
export function canManagePasskey(ctx: PasskeyMutationContext): boolean {
  return ctx.passkeyRegistered && ctx.passkeyRole === 'admin'
}
