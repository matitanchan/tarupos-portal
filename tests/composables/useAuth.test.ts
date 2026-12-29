import { describe, expect, it, vi } from 'vitest'
import type PocketBase from 'pocketbase'
import { createAuthState } from '~/composables/useAuth'

type AuthChangeListener = () => void

function createMockPocketBase(initialRecord: Record<string, unknown> | null = null) {
  let valid = initialRecord !== null
  let record: Record<string, unknown> | null = initialRecord
  const listeners: AuthChangeListener[] = []

  const authWithOAuth2 = vi.fn(async () => {
    record = { id: 'user_123', name: 'テストユーザー', email: 'test@example.com' }
    valid = true
    listeners.forEach(fn => fn())
    return { record, token: 'mock-token' }
  })

  const clear = vi.fn(() => {
    record = null
    valid = false
    listeners.forEach(fn => fn())
  })

  const pb = {
    authStore: {
      get isValid() {
        return valid
      },
      get record() {
        return record
      },
      clear,
      onChange: vi.fn((cb: AuthChangeListener) => {
        listeners.push(cb)
        return () => {
          const idx = listeners.indexOf(cb)
          if (idx >= 0) listeners.splice(idx, 1)
        }
      }),
    },
    collection: vi.fn(() => ({
      authWithOAuth2,
    })),
  }

  return {
    pb: pb as unknown as PocketBase,
    authWithOAuth2,
    clear,
    collection: pb.collection,
  }
}

describe('createAuthState', () => {
  it('initializes as unauthenticated when authStore is invalid', () => {
    const { pb } = createMockPocketBase(null)
    const auth = createAuthState(pb)

    expect(auth.isAuthenticated.value).toBe(false)
    expect(auth.user.value).toBeNull()
    expect(auth.error.value).toBeNull()
    expect(auth.isLoading.value).toBe(false)
  })

  it('restores existing session when authStore is already valid', () => {
    const existing = { id: 'user_1', name: '既存ユーザー', email: 'existing@example.com' }
    const { pb } = createMockPocketBase(existing)
    const auth = createAuthState(pb)

    expect(auth.isAuthenticated.value).toBe(true)
    expect(auth.user.value).toEqual(existing)
    expect(auth.displayName.value).toBe('既存ユーザー')
  })

  it('authenticates with Google OAuth2 and updates state on success', async () => {
    const { pb, authWithOAuth2, collection } = createMockPocketBase(null)
    const auth = createAuthState(pb)

    const ok = await auth.loginWithGoogle()

    expect(ok).toBe(true)
    expect(collection).toHaveBeenCalledWith('users')
    expect(authWithOAuth2).toHaveBeenCalledWith({ provider: 'google' })
    expect(auth.isAuthenticated.value).toBe(true)
    expect(auth.displayName.value).toBe('テストユーザー')
    expect(auth.error.value).toBeNull()
    expect(auth.isLoading.value).toBe(false)
  })

  it('sets error and stays unauthenticated when Google OAuth2 fails', async () => {
    const { pb, authWithOAuth2 } = createMockPocketBase(null)
    authWithOAuth2.mockRejectedValueOnce(new Error('Failed to create record.'))

    const auth = createAuthState(pb)
    const ok = await auth.loginWithGoogle()

    expect(ok).toBe(false)
    expect(auth.isAuthenticated.value).toBe(false)
    expect(auth.user.value).toBeNull()
    expect(auth.error.value).toBe('Failed to create record.')
    expect(auth.isLoading.value).toBe(false)
  })

  it('clears authStore and resets state on logout', () => {
    const existing = { id: 'user_1', name: '既存ユーザー', email: 'existing@example.com' }
    const { pb, clear } = createMockPocketBase(existing)
    const auth = createAuthState(pb)

    auth.error.value = '以前のエラー'
    auth.logout()

    expect(clear).toHaveBeenCalledTimes(1)
    expect(auth.isAuthenticated.value).toBe(false)
    expect(auth.user.value).toBeNull()
    expect(auth.error.value).toBeNull()
  })
})
