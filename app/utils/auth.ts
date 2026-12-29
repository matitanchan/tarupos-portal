export interface AuthUserRecord {
  id?: string
  name?: string | null
  email?: string | null
  username?: string | null
  avatar?: string | null
  [key: string]: unknown
}

export function getUserDisplayName(user: AuthUserRecord | null | undefined): string {
  if (!user) return 'ユーザー'

  const name = typeof user.name === 'string' ? user.name.trim() : ''
  if (name) return name

  const email = typeof user.email === 'string' ? user.email.trim() : ''
  if (email) return email

  const username = typeof user.username === 'string' ? user.username.trim() : ''
  if (username) return username

  return 'ユーザー'
}

export function getAuthErrorMessage(err: unknown): string {
  if (err && typeof err === 'object' && 'message' in err) {
    const message = String((err as { message?: unknown }).message ?? '').trim()
    if (message.toLowerCase().includes('autocancelled')) {
      return 'ログインがキャンセルされました。'
    }
    if (message) {
      return message
    }
  }
  return 'ログインに失敗しました。再度お試しください。'
}
