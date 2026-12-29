import { describe, expect, it } from 'vitest'
import { ServiceError } from '~/server/services/errors'
import {
  MAX_ADMIN_PASSKEYS,
  createInMemoryPasskeyMetaRepository,
  upsertOwnedPasskeyMeta,
} from '~/server/services/passkeyMetaService'
import {
  createInMemoryPasskeyRevocationRepository,
  revokePasskeyForUser,
} from '~/server/services/passkeyRevocationService'

describe('管理者パスキー複数登録（最大 10 個）', () => {
  it('上限定数 MAX_ADMIN_PASSKEYS が 10 であること', () => {
    expect(MAX_ADMIN_PASSKEYS).toBe(10)
  })

  it('2 つ目〜10 個目の管理者パスキーを登録でき、11 個目は CONFLICT で拒否される', async () => {
    const initialPasskeys = Array.from({ length: 11 }, (_, i) => ({
      id: `pk-admin-${i + 1}`,
      userId: 'user-1',
    }))
    const repo = createInMemoryPasskeyMetaRepository(initialPasskeys)

    for (let i = 1; i <= 10; i++) {
      const res = await upsertOwnedPasskeyMeta(repo, {
        userId: 'user-1',
        passkeyId: `pk-admin-${i}`,
        role: 'admin',
        label: `管理者パスキー #${i}`,
      })
      expect(res.role).toBe('admin')
      expect(res.label).toBe(`管理者パスキー #${i}`)
    }

    await expect(
      upsertOwnedPasskeyMeta(repo, {
        userId: 'user-1',
        passkeyId: 'pk-admin-11',
        role: 'admin',
        label: '11個目',
      }),
    ).rejects.toMatchObject({
      code: 'CONFLICT',
    } satisfies Partial<ServiceError>)
  })

  it('管理者パスキーが 10 個登録済みでも、既存管理者パスキーのラベル更新は許可される', async () => {
    const initialPasskeys = Array.from({ length: 10 }, (_, i) => ({
      id: `pk-admin-${i + 1}`,
      userId: 'user-1',
    }))
    const initialMetas = initialPasskeys.map((p, i) => ({
      passkeyId: p.id,
      userId: 'user-1',
      role: 'admin' as const,
      label: `Admin ${i + 1}`,
    }))
    const repo = createInMemoryPasskeyMetaRepository(initialPasskeys, initialMetas)

    const updated = await upsertOwnedPasskeyMeta(repo, {
      userId: 'user-1',
      passkeyId: 'pk-admin-3',
      role: 'admin',
      label: 'MacBook Pro (更新)',
    })
    expect(updated.role).toBe('admin')
    expect(updated.label).toBe('MacBook Pro (更新)')
  })

  it('管理者パスキーが 10 個登録済みでも、子端末用パスキー（pos_terminal）の登録は許可される', async () => {
    const initialPasskeys = [
      ...Array.from({ length: 10 }, (_, i) => ({
        id: `pk-admin-${i + 1}`,
        userId: 'user-1',
      })),
      { id: 'pk-terminal-1', userId: 'user-1' },
    ]
    const initialMetas = Array.from({ length: 10 }, (_, i) => ({
      passkeyId: `pk-admin-${i + 1}`,
      userId: 'user-1',
      role: 'admin' as const,
      label: `Admin ${i + 1}`,
    }))
    const repo = createInMemoryPasskeyMetaRepository(initialPasskeys, initialMetas)

    const termRes = await upsertOwnedPasskeyMeta(repo, {
      userId: 'user-1',
      passkeyId: 'pk-terminal-1',
      role: 'pos_terminal',
      label: 'レジ1スマホ',
    })
    expect(termRes.role).toBe('pos_terminal')
  })

  it('管理者パスキーが 10 個登録済みのとき、pos_terminal から admin への昇格は CONFLICT で拒否される', async () => {
    const initialPasskeys = [
      ...Array.from({ length: 10 }, (_, i) => ({
        id: `pk-admin-${i + 1}`,
        userId: 'user-1',
      })),
      { id: 'pk-terminal-1', userId: 'user-1' },
    ]
    const initialMetas = [
      ...Array.from({ length: 10 }, (_, i) => ({
        passkeyId: `pk-admin-${i + 1}`,
        userId: 'user-1',
        role: 'admin' as const,
        label: `Admin ${i + 1}`,
      })),
      {
        passkeyId: 'pk-terminal-1',
        userId: 'user-1',
        role: 'pos_terminal' as const,
        label: 'レジ1スマホ',
      },
    ]
    const repo = createInMemoryPasskeyMetaRepository(initialPasskeys, initialMetas)

    await expect(
      upsertOwnedPasskeyMeta(repo, {
        userId: 'user-1',
        passkeyId: 'pk-terminal-1',
        role: 'admin',
        label: '昇格試行',
      }),
    ).rejects.toMatchObject({
      code: 'CONFLICT',
    } satisfies Partial<ServiceError>)
  })

  it('2 個以上の管理者パスキーがあれば 1 つ失効でき、最後の 1 つは CONFLICT で保護される', async () => {
    const repo = createInMemoryPasskeyRevocationRepository({
      passkeys: [
        { id: 'pk-admin-1', userId: 'user-1', role: 'admin' },
        { id: 'pk-admin-2', userId: 'user-1', role: 'admin' },
      ],
      sessions: [{ id: 'sess-2', userId: 'user-1', passkeyId: 'pk-admin-2' }],
    })

    // 2 つ目の管理者パスキーを削除 → 成功 & セッション連鎖削除
    await revokePasskeyForUser(repo, { userId: 'user-1', passkeyId: 'pk-admin-2' })
    expect(repo.snapshot().passkeys.map(p => p.id)).toEqual(['pk-admin-1'])
    expect(repo.snapshot().sessions).toEqual([])

    // 最後の 1 つは削除不可
    await expect(
      revokePasskeyForUser(repo, { userId: 'user-1', passkeyId: 'pk-admin-1' }),
    ).rejects.toMatchObject({
      code: 'CONFLICT',
    } satisfies Partial<ServiceError>)
  })
})
