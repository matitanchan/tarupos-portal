import { randomInt } from 'node:crypto'

export const RESERVATION_CODE_PREFIX = '2999'
export const PICKUP_CODE_PREFIX = '2998'
export const RESERVATION_CODE_LENGTH = 17
export const MAX_RESERVATION_QTY_PER_SKU = 99
export const MAX_RESERVATION_TOTAL_QTY = 999
export const MAX_RESERVATIONS_PER_STORE = 1000

const DIGITS_16_REGEX = /^\d{16}$/
const RESERVATION_CODE_REGEX = /^2999\d{13}$/
const PICKUP_CODE_REGEX = /^2998\d{13}$/

/**
 * 通常商品の barcodeId として禁止される 17 文字判定（案B: 文字種を問わず 17 文字すべて禁止）
 */
export function isForbiddenItemBarcodeId(barcodeId: string): boolean {
  return barcodeId.trim().length === RESERVATION_CODE_LENGTH
}

/**
 * モジュラス 10 / ウェイト 3（JIS X 0501 / GS1 準拠）で 16 桁数字からチェックディジットを算出する。
 * 右端（16桁目, index 15）から左へ向かってウェイト 3, 1, 3, 1, ... を掛けて合計する。
 */
export function computeMod10Weight3CheckDigit(digits16: string): number {
  if (!DIGITS_16_REGEX.test(digits16)) {
    throw new Error('digits16 must be exactly 16 ASCII digits.')
  }
  let sum = 0
  for (let i = 0; i < 16; i++) {
    const digit = digits16.charCodeAt(i) - 48
    const weight = i % 2 === 1 ? 3 : 1
    sum += digit * weight
  }
  return (10 - (sum % 10)) % 10
}

/**
 * 17 桁の取り置きバーコード（2999 始まり + モジュラス 10 / ウェイト 3）を検証する。
 */
export function isValidReservationCode(code: string): boolean {
  if (!RESERVATION_CODE_REGEX.test(code)) return false
  const expected = computeMod10Weight3CheckDigit(code.slice(0, 16))
  return expected === code.charCodeAt(16) - 48
}

/**
 * 17 桁の受け取り提示用バーコード（2998 始まり + モジュラス 10 / ウェイト 3）を検証する。
 */
export function isValidPickupCode(code: string): boolean {
  if (!PICKUP_CODE_REGEX.test(code)) return false
  const expected = computeMod10Weight3CheckDigit(code.slice(0, 16))
  return expected === code.charCodeAt(16) - 48
}

/**
 * 暗号学的乱数を用いて `2999` 始まり 17 桁の取り置きバーコードを生成する。
 */
export function generateReservationCode(): string {
  const randomBody = randomInt(0, 1_000_000_000_000).toString().padStart(12, '0')
  const digits16 = `${RESERVATION_CODE_PREFIX}${randomBody}`
  const checkDigit = computeMod10Weight3CheckDigit(digits16)
  return `${digits16}${checkDigit}`
}

/**
 * 暗号学的乱数を用いて `2998` 始まり 17 桁の受け取り提示用バーコードを独立生成する。
 */
export function generatePickupCode(): string {
  const randomBody = randomInt(0, 1_000_000_000_000).toString().padStart(12, '0')
  const digits16 = `${PICKUP_CODE_PREFIX}${randomBody}`
  const checkDigit = computeMod10Weight3CheckDigit(digits16)
  return `${digits16}${checkDigit}`
}
