const FORBIDDEN_PLACEHOLDER_SUBSTRINGS = [
  'change-me',
  'dev-secret',
  'replace-me',
  'example-secret',
  'default-secret',
]

/**
 * 本番環境起動時に BETTER_AUTH_SECRET の強度とプレースホルダ混入を検証する。
 * 不正な場合は例外を送出して起動を中断する（フェイルクローズ）。
 */
export function validateAuthSecret(secret: string, nodeEnv: string): void {
  if (nodeEnv !== 'production') {
    return
  }

  const trimmed = secret.trim()
  if (trimmed.length < 32) {
    throw new Error('BETTER_AUTH_SECRET must be set to at least 32 characters in production.')
  }

  const lower = trimmed.toLowerCase()
  for (const placeholder of FORBIDDEN_PLACEHOLDER_SUBSTRINGS) {
    if (lower.includes(placeholder)) {
      throw new Error(
        `BETTER_AUTH_SECRET must not contain placeholder "${placeholder}" in production.`,
      )
    }
  }
}
