import { describe, expect, it } from 'vitest'
import { getAuthErrorMessage, getUserDisplayName } from '~/utils/auth'

describe('getUserDisplayName', () => {
  it('returns name when name is present', () => {
    expect(
      getUserDisplayName({
        name: '山田 太郎',
        email: 'taro@example.com',
        username: 'taro',
      }),
    ).toBe('山田 太郎')
  })

  it('trims whitespace around name', () => {
    expect(getUserDisplayName({ name: '  Alice  ', email: 'alice@example.com' })).toBe('Alice')
  })

  it('falls back to email when name is empty or whitespace', () => {
    expect(getUserDisplayName({ name: '   ', email: 'taro@example.com', username: 'taro' })).toBe(
      'taro@example.com',
    )
    expect(getUserDisplayName({ name: '', email: 'taro@example.com' })).toBe('taro@example.com')
  })

  it('falls back to username when name and email are missing', () => {
    expect(getUserDisplayName({ name: '', email: '', username: 'circle_owner' })).toBe('circle_owner')
  })

  it('returns ユーザー when all fields are empty, null, or undefined', () => {
    expect(getUserDisplayName(null)).toBe('ユーザー')
    expect(getUserDisplayName(undefined)).toBe('ユーザー')
    expect(getUserDisplayName({ name: '', email: null, username: '   ' })).toBe('ユーザー')
  })
})

describe('getAuthErrorMessage', () => {
  it('returns message from Error instances', () => {
    expect(getAuthErrorMessage(new Error('Failed to authenticate.'))).toBe('Failed to authenticate.')
  })

  it('returns a fallback message for non-Error values', () => {
    expect(getAuthErrorMessage('something went wrong')).toBe('ログインに失敗しました。再度お試しください。')
    expect(getAuthErrorMessage(null)).toBe('ログインに失敗しました。再度お試しください。')
  })

  it('returns a friendly message for aborted/cancelled popup errors', () => {
    expect(getAuthErrorMessage({ message: 'The request was autocancelled.' })).toBe(
      'ログインがキャンセルされました。',
    )
  })
})
