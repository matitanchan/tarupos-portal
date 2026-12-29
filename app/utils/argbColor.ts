const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/

/**
 * 32bit ARGB 整数（例: 0xFF1E88E5）を HTML input[type=color] 用の #rrggbb 文字列へ変換する。
 */
export function argbIntToHex(argb: number): string {
  const rgb = (argb >>> 0) & 0x00ffffff
  return `#${rgb.toString(16).padStart(6, '0')}`
}

/**
 * #rrggbb 文字列を 32bit ARGB 整数（アルファ 0xFF 固定）へ変換する。不正形式は黒へフォールバック。
 */
export function hexToArgbInt(hex: string): number {
  const trimmed = hex.trim()
  if (!HEX_COLOR_REGEX.test(trimmed)) {
    return 0xff000000
  }
  const rgb = Number.parseInt(trimmed.slice(1), 16)
  return (0xff000000 | rgb) >>> 0
}
