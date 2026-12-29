import { pbkdf2Sync, randomBytes, timingSafeEqual } from 'node:crypto'

const SCHEME_PREFIX = 'pbkdf2_sha256'
const DEFAULT_ITERATIONS = 100_000
const SALT_LENGTH_BYTES = 16
const DERIVED_KEY_LENGTH_BYTES = 32

/**
 * taruPOS (PasscodeHasher) と 100% 互換の PBKDF2-HMAC-SHA256 パスコードハッシュ生成。
 * 形式: `pbkdf2_sha256$100000$<salt_base64>$<derivedKey_base64>`
 */
export function hashEmployeePasscode(
  pin: string,
  iterations = DEFAULT_ITERATIONS,
  salt?: Buffer,
): string {
  const effectiveSalt = salt ?? randomBytes(SALT_LENGTH_BYTES)
  const derivedKey = pbkdf2Sync(
    Buffer.from(pin, 'utf8'),
    effectiveSalt,
    iterations,
    DERIVED_KEY_LENGTH_BYTES,
    'sha256',
  )
  return `${SCHEME_PREFIX}$${iterations}$${effectiveSalt.toString('base64')}$${derivedKey.toString('base64')}`
}

/**
 * PBKDF2-HMAC-SHA256 ハッシュの定数時間検証（空 PIN・空ハッシュはフェイルクローズ）。
 */
export function verifyEmployeePasscode(pin: string, storedHash: string): boolean {
  if (!pin || !storedHash) return false
  if (!storedHash.startsWith(`${SCHEME_PREFIX}$`)) return false

  const parts = storedHash.split('$')
  if (parts.length !== 4) return false

  const iterations = Number.parseInt(parts[1]!, 10)
  if (!Number.isFinite(iterations) || iterations < 1) return false

  try {
    const salt = Buffer.from(parts[2]!, 'base64')
    const expected = Buffer.from(parts[3]!, 'base64')
    if (salt.length === 0 || expected.length === 0) return false

    const actual = pbkdf2Sync(
      Buffer.from(pin, 'utf8'),
      salt,
      iterations,
      expected.length,
      'sha256',
    )
    if (actual.length !== expected.length) return false
    return timingSafeEqual(actual, expected)
  } catch {
    return false
  }
}
