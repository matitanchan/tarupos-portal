export async function hashEmployeePasscode(pin: string, employeeId: string): Promise<string> {
  const input = `${pin}${employeeId}`
  const data = new TextEncoder().encode(input)
  const digest = await globalThis.crypto.subtle.digest('SHA-256', data)
  const bytes = new Uint8Array(digest)
  return Array.from(bytes)
    .map(b => b.toString(16).padStart(2, '0'))
    .join('')
}
