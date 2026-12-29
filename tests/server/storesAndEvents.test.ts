import { describe, expect, it } from 'vitest'
import {
  createInMemoryStoreEventRepository,
  createStoreForUser,
  updateStoreForUser,
  softDeleteStoreForUser,
  updateStoreReceiptImageForUser,
  createEventForUser,
  listBootstrapForUser,
} from '~/server/services/storeEventService'

describe('サークル（店舗設定）・イベント CRUD とデータ分離・楽観ロック', () => {
  it('サークル作成・店舗設定更新で version がインクリメントされ、旧 version 指定時は 409 CONFLICT になる', async () => {
    const repo = createInMemoryStoreEventRepository()

    const created = await createStoreForUser(repo, 'user-a', {
      storeName: 'TechlaBeyond',
      website: 'https://techlabeyond.example.com',
      mailAddr: 'info@techlabeyond.example.com',
      headerMessage: 'お買い上げありがとうございます',
      footerMessage: 'またお越しください',
    })
    expect(created.version).toBe(1)

    const updated = await updateStoreForUser(repo, 'user-a', created.id, {
      storeName: 'TechlaBeyond 改',
      expectedVersion: 1,
    })
    expect(updated.version).toBe(2)
    expect(updated.storeName).toBe('TechlaBeyond 改')

    await expect(
      updateStoreForUser(repo, 'user-a', created.id, {
        storeName: '競合する更新',
        expectedVersion: 1,
      }),
    ).rejects.toThrowError(/CONFLICT/)
  })

  it('別アカウントからは他人のサークル更新・削除・イベント作成ができない', async () => {
    const repo = createInMemoryStoreEventRepository()
    const storeA = await createStoreForUser(repo, 'user-a', { storeName: 'サークルA' })

    await expect(
      updateStoreForUser(repo, 'user-b', storeA.id, {
        storeName: '乗っ取り',
        expectedVersion: 1,
      }),
    ).rejects.toThrowError(/NOT_FOUND|FORBIDDEN/)

    await expect(
      softDeleteStoreForUser(repo, 'user-b', storeA.id),
    ).rejects.toThrowError(/NOT_FOUND|FORBIDDEN/)

    await expect(
      createEventForUser(repo, 'user-b', storeA.id, { eventName: '不正イベント' }),
    ).rejects.toThrowError(/NOT_FOUND|FORBIDDEN/)
  })

  it('レシートロゴ画像更新で receiptImageKey / receiptImageSha256 と version が更新される', async () => {
    const repo = createInMemoryStoreEventRepository()
    const store = await createStoreForUser(repo, 'user-a', { storeName: 'TechlaBeyond' })

    const updated = await updateStoreReceiptImageForUser(repo, 'user-a', store.id, {
      receiptImageKey: 'users/user-a/stores/s1/receipt-logo/logo.png',
      receiptImageSha256: 'abc123sha256',
    })

    expect(updated.receiptImageKey).toBe('users/user-a/stores/s1/receipt-logo/logo.png')
    expect(updated.receiptImageSha256).toBe('abc123sha256')
    expect(updated.version).toBe(2)
  })

  it('Bootstrap 取得は自身のアカウントの未削除サークル・イベントのみ返す', async () => {
    const repo = createInMemoryStoreEventRepository()
    const s1 = await createStoreForUser(repo, 'user-a', { storeName: 'A1' })
    const s2 = await createStoreForUser(repo, 'user-a', { storeName: 'A2(削除予定)' })
    await createStoreForUser(repo, 'user-b', { storeName: 'B1' })

    await createEventForUser(repo, 'user-a', s1.id, {
      eventName: 'C109',
      eventShopName: '東A-01a',
      eventLocation: '東京ビッグサイト',
    })
    await softDeleteStoreForUser(repo, 'user-a', s2.id)

    const bootstrap = await listBootstrapForUser(repo, 'user-a')
    expect(bootstrap.stores.map(s => s.storeName)).toEqual(['A1'])
    expect(bootstrap.events.map(e => e.eventName)).toEqual(['C109'])
  })
})
