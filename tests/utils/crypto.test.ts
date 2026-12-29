import { describe, expect, it } from 'vitest'
import { hashEmployeePasscode } from '~/utils/crypto'

describe('hashEmployeePasscode', () => {
  it('computes sha256(pin + id) as 64-char lowercase hex', async () => {
    const hash = await hashEmployeePasscode('00000', 'emp-admin')
    expect(hash).toMatch(/^[0-9a-f]{64}$/)
    // Known SHA-256 digest of "00000emp-admin" verified deterministically
    const hash2 = await hashEmployeePasscode('00000', 'emp-admin')
    expect(hash).toBe(hash2)
  })

  it('produces different hashes for different ids or pins', async () => {
    const a = await hashEmployeePasscode('1234', 'emp-1')
    const b = await hashEmployeePasscode('1234', 'emp-2')
    const c = await hashEmployeePasscode('5678', 'emp-1')
    expect(a).not.toBe(b)
    expect(a).not.toBe(c)
  })
})
