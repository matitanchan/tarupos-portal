import { describe, expect, it } from 'vitest'
import {
  createInMemoryTerminalRepository,
  registerTerminalForUser,
} from '~/server/services/terminalService'

describe('POS端末登録・registerId自動通番採番', () => {
  it('同一アカウント内で新規端末を登録するたびに registerId が 1, 2, 3... と自動通番される', async () => {
    const repo = createInMemoryTerminalRepository()

    const t1 = await registerTerminalForUser(repo, {
      userId: 'user-a',
      deviceUid: '550e8400-e29b-41d4-a716-446655440001',
      terminalName: 'レジ1',
    })
    const t2 = await registerTerminalForUser(repo, {
      userId: 'user-a',
      deviceUid: '550e8400-e29b-41d4-a716-446655440002',
      terminalName: 'レジ2',
    })

    expect(t1.registerId).toBe(1)
    expect(t2.registerId).toBe(2)
  })

  it('同一アカウント・同一 deviceUid の再ログイン時は既存 registerId を維持する', async () => {
    const repo = createInMemoryTerminalRepository()
    const deviceUid = '550e8400-e29b-41d4-a716-446655440010'

    const first = await registerTerminalForUser(repo, {
      userId: 'user-a',
      deviceUid,
      terminalName: 'レジ1',
    })
    const second = await registerTerminalForUser(repo, {
      userId: 'user-a',
      deviceUid,
      terminalName: 'レジ1(再ログイン)',
    })

    expect(first.registerId).toBe(1)
    expect(second.registerId).toBe(1)
    expect(second.id).toBe(first.id)
  })

  it('別アカウントでは独立して registerId が 1 から自動通番される', async () => {
    const repo = createInMemoryTerminalRepository()

    const a1 = await registerTerminalForUser(repo, {
      userId: 'user-a',
      deviceUid: '550e8400-e29b-41d4-a716-446655440001',
    })
    const b1 = await registerTerminalForUser(repo, {
      userId: 'user-b',
      deviceUid: '550e8400-e29b-41d4-a716-446655440099',
    })

    expect(a1.registerId).toBe(1)
    expect(b1.registerId).toBe(1)
  })

  it('論理削除済み端末が再ログインした場合は同一 registerId で復活する', async () => {
    const repo = createInMemoryTerminalRepository()
    const deviceUid = '550e8400-e29b-41d4-a716-446655440020'

    const created = await registerTerminalForUser(repo, {
      userId: 'user-a',
      deviceUid,
    })
    await repo.softDelete(created.id, 'user-a')

    const restored = await registerTerminalForUser(repo, {
      userId: 'user-a',
      deviceUid,
    })

    expect(restored.registerId).toBe(created.registerId)
    expect(restored.deletedAt).toBeNull()
  })
})
