/**
 * SEC-12: Open Redirect 防止のための同一オリジン相対パス検証。
 * `/` で始まり、`//`・`\`・制御文字（CR/LF/NUL）を含まないパスのみ許可する。
 */
export function resolveSafeRedirectTarget(rawRedirect: unknown, fallback = '/stores'): string {
  if (typeof rawRedirect !== 'string') {
    return fallback
  }
  if (
    !rawRedirect.startsWith('/') ||
    rawRedirect.startsWith('//') ||
    rawRedirect.includes('\\') ||
    /[\r\n\0]/.test(rawRedirect)
  ) {
    return fallback
  }
  return rawRedirect
}
