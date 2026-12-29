import { describe, expect, it } from 'vitest'
import {
  commonSettingsPutSchema,
  customerDisplaySettingsPutSchema,
} from '../../server/services/masterValidationSchemas'
import {
  detectCustomerDisplayMediaMimeFromMagicBytes,
} from '../../server/services/validationSchemas'
import {
  CUSTOMER_DISPLAY_LIMITS,
  deleteCustomerDisplayMediaForUser,
  getCustomerDisplayForUser,
  updateCustomerDisplaySettingsForUser,
  uploadCustomerDisplayMediaForUser,
  type CustomerDisplayMediaRecord,
  type CustomerDisplayRepository,
  type CustomerDisplaySettingsRecord,
  type CustomerDisplayStorageAdapter,
} from '../../server/services/customerDisplayService'
import { posMasterPushSchema } from '../../server/services/posMasterPushSchema'

const STORE_A = '550e8400-e29b-41d4-a716-446655440001'
const STORE_B = '550e8400-e29b-41d4-a716-446655440002'
const USER_A = 'user-a'
const USER_B = 'user-b'

// Minimal valid magic byte headers
const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d])
const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46])
const WEBP_BYTES = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, // RIFF
  0x24, 0x00, 0x00, 0x00,
  0x57, 0x45, 0x42, 0x50, // WEBP
])
const MP4_BYTES = new Uint8Array([
  0x00, 0x00, 0x00, 0x18,
  0x66, 0x74, 0x79, 0x70, // ftyp
  0x69, 0x73, 0x6f, 0x6d, // isom
  0x00, 0x00, 0x02, 0x00,
])
const SVG_BYTES = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')

function createFakeRepo(): CustomerDisplayRepository {
  const stores = new Map<string, string>([
    [STORE_A, USER_A],
    [STORE_B, USER_B],
  ])
  const settings = new Map<string, CustomerDisplaySettingsRecord>()
  const media = new Map<string, CustomerDisplayMediaRecord>()
  let idCounter = 1

  return {
    async isStoreOwnedByUser(storeId, userId) {
      return stores.get(storeId) === userId
    },
    async getSettings(storeId) {
      return settings.get(storeId) ?? null
    },
    async upsertSettings(storeId, userId, input) {
      const prev = settings.get(storeId)
      const next: CustomerDisplaySettingsRecord = {
        storeId,
        userId,
        slideshowIntervalSeconds: input.slideshowIntervalSeconds,
        slideshowMuted: input.slideshowMuted,
        completionAutoReturnSeconds: input.completionAutoReturnSeconds,
        version: (prev?.version ?? 0) + 1,
        updatedAt: new Date().toISOString(),
      }
      settings.set(storeId, next)
      return next
    },
    async listMedia(storeId) {
      return [...media.values()]
        .filter(m => m.storeId === storeId)
        .sort((a, b) => a.sortOrder - b.sortOrder)
    },
    async findMediaById(mediaId) {
      return media.get(mediaId) ?? null
    },
    async insertMedia(record) {
      const id = `550e8400-e29b-41d4-a716-${String(idCounter++).padStart(12, '0')}`
      const saved: CustomerDisplayMediaRecord = {
        ...record,
        id,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }
      media.set(id, saved)
      return saved
    },
    async updateMediaSortOrders(storeId, category, orderedIds) {
      orderedIds.forEach((id, idx) => {
        const rec = media.get(id)
        if (rec && rec.storeId === storeId && rec.category === category) {
          rec.sortOrder = idx
          rec.updatedAt = new Date().toISOString()
        }
      })
    },
    async deleteMedia(mediaId) {
      media.delete(mediaId)
    },
  }
}

function createFakeStorage() {
  const uploaded: Array<{ key: string; bytes: Uint8Array; contentType: string }> = []
  const deleted: string[] = []
  let seq = 1
  const adapter: CustomerDisplayStorageAdapter = {
    async upload(params) {
      const key = `users/${params.userId}/stores/${params.storeId}/customer-display/${params.category}/obj-${seq++}`
      uploaded.push({ key, bytes: params.bytes, contentType: params.contentType })
      return {
        key,
        sha256: 'a'.repeat(63) + String(seq % 10),
      }
    },
    async delete(key) {
      deleted.push(key)
    },
  }
  return { adapter, uploaded, deleted }
}

describe('セルフレジ解除設定 ＆ カスタマーディスプレイ（サークル別）TDD テスト', () => {
  describe('セルフレジ解除パターン バリデーション（アカウント共通）', () => {
    it('L / R のみ 1〜20 文字を許可し、空文字はデフォルト LRL に正規化する', () => {
      const ok1 = commonSettingsPutSchema.safeParse({
        autoLogoutValue: '0',
        selfCheckoutUnlockPattern: 'LRL',
        discordNotifyReceiptDsl: false,
      })
      expect(ok1.success).toBe(true)
      if (ok1.success) {
        expect(ok1.data.selfCheckoutUnlockPattern).toBe('LRL')
      }

      const okEmpty = commonSettingsPutSchema.safeParse({
        autoLogoutValue: '0',
        selfCheckoutUnlockPattern: '',
        discordNotifyReceiptDsl: false,
      })
      expect(okEmpty.success).toBe(true)
      if (okEmpty.success) {
        expect(okEmpty.data.selfCheckoutUnlockPattern).toBe('LRL')
      }

      const ok20 = commonSettingsPutSchema.safeParse({
        autoLogoutValue: '0',
        selfCheckoutUnlockPattern: 'LR'.repeat(10),
        discordNotifyReceiptDsl: false,
      })
      expect(ok20.success).toBe(true)
    })

    it('L / R 以外の文字や 21 文字以上を拒否する', () => {
      for (const bad of ['0-1-2-3', '1234', 'LRX', 'lrl', 'L R', 'L'.repeat(21)]) {
        const res = commonSettingsPutSchema.safeParse({
          autoLogoutValue: '0',
          selfCheckoutUnlockPattern: bad,
          discordNotifyReceiptDsl: false,
        })
        expect(res.success).toBe(false)
      }
    })
  })

  describe('カスタマーディスプレイ Magic Bytes 検証（OWASP A05 / A08）', () => {
    it('待機メディア(media)では PNG / JPEG / WebP / MP4 を許可し、SVG 等を拒否する', () => {
      expect(detectCustomerDisplayMediaMimeFromMagicBytes(PNG_BYTES, 'media')).toBe('image/png')
      expect(detectCustomerDisplayMediaMimeFromMagicBytes(JPEG_BYTES, 'media')).toBe('image/jpeg')
      expect(detectCustomerDisplayMediaMimeFromMagicBytes(WEBP_BYTES, 'media')).toBe('image/webp')
      expect(detectCustomerDisplayMediaMimeFromMagicBytes(MP4_BYTES, 'media')).toBe('video/mp4')
      expect(detectCustomerDisplayMediaMimeFromMagicBytes(SVG_BYTES, 'media')).toBeNull()
    })

    it('アクセプタンス画像(acceptance)では画像 3 種のみ許可し、MP4 と SVG を拒否する', () => {
      expect(detectCustomerDisplayMediaMimeFromMagicBytes(PNG_BYTES, 'acceptance')).toBe('image/png')
      expect(detectCustomerDisplayMediaMimeFromMagicBytes(JPEG_BYTES, 'acceptance')).toBe('image/jpeg')
      expect(detectCustomerDisplayMediaMimeFromMagicBytes(WEBP_BYTES, 'acceptance')).toBe('image/webp')
      expect(detectCustomerDisplayMediaMimeFromMagicBytes(MP4_BYTES, 'acceptance')).toBeNull()
      expect(detectCustomerDisplayMediaMimeFromMagicBytes(SVG_BYTES, 'acceptance')).toBeNull()
    })
  })

  describe('カスタマーディスプレイ設定スキーマ', () => {
    it('切替間隔 2..120 秒・自動復帰 0..120 秒・ミュート真偽値を検証する', () => {
      expect(
        customerDisplaySettingsPutSchema.safeParse({
          slideshowIntervalSeconds: 8,
          slideshowMuted: true,
          completionAutoReturnSeconds: 10,
        }).success,
      ).toBe(true)

      expect(
        customerDisplaySettingsPutSchema.safeParse({
          slideshowIntervalSeconds: 1,
          slideshowMuted: true,
          completionAutoReturnSeconds: 0,
        }).success,
      ).toBe(false)

      expect(
        customerDisplaySettingsPutSchema.safeParse({
          slideshowIntervalSeconds: 121,
          slideshowMuted: true,
          completionAutoReturnSeconds: 0,
        }).success,
      ).toBe(false)

      expect(
        customerDisplaySettingsPutSchema.safeParse({
          slideshowIntervalSeconds: 8,
          slideshowMuted: true,
          completionAutoReturnSeconds: 121,
        }).success,
      ).toBe(false)
    })
  })

  describe('カスタマーディスプレイ サービス層（所有権・件数上限・サイズ上限・並び替え・削除）', () => {
    it('他ユーザーのサークルへのアクセスを拒否する（OWASP A01）', async () => {
      const repo = createFakeRepo()
      await expect(getCustomerDisplayForUser(repo, USER_A, STORE_B)).rejects.toThrow()
    })

    it('アップロード・並び替え・削除が正しく動作し、削除時にストレージからも消去される', async () => {
      const repo = createFakeRepo()
      const { adapter, deleted } = createFakeStorage()

      const m1 = await uploadCustomerDisplayMediaForUser(repo, adapter, {
        userId: USER_A,
        storeId: STORE_A,
        category: 'media',
        fileName: 'slide1.png',
        bytes: PNG_BYTES,
        declaredMime: 'image/png',
      })
      const m2 = await uploadCustomerDisplayMediaForUser(repo, adapter, {
        userId: USER_A,
        storeId: STORE_A,
        category: 'media',
        fileName: 'promo.mp4',
        bytes: MP4_BYTES,
        declaredMime: 'video/mp4',
      })
      const acc = await uploadCustomerDisplayMediaForUser(repo, adapter, {
        userId: USER_A,
        storeId: STORE_A,
        category: 'acceptance',
        fileName: 'cards.png',
        bytes: PNG_BYTES,
        declaredMime: 'image/png',
      })

      expect(m1.extension).toBe('png')
      expect(m2.extension).toBe('mp4')
      expect(acc.category).toBe('acceptance')

      // 並び替え＆秒数設定更新
      const updated = await updateCustomerDisplaySettingsForUser(repo, USER_A, STORE_A, {
        slideshowIntervalSeconds: 15,
        slideshowMuted: false,
        completionAutoReturnSeconds: 5,
        mediaOrder: [m2.id, m1.id],
      })
      expect(updated.slideshowIntervalSeconds).toBe(15)
      expect(updated.slideshowMuted).toBe(false)
      expect(updated.media.map(x => x.id)).toEqual([m2.id, m1.id])

      // 削除時にストレージキーも削除
      await deleteCustomerDisplayMediaForUser(repo, adapter, USER_A, STORE_A, m1.id)
      expect(deleted).toContain(m1.storageKey)
      const after = await getCustomerDisplayForUser(repo, USER_A, STORE_A)
      expect(after.media.map(x => x.id)).toEqual([m2.id])
    })

    it('件数上限（media 20 件 / acceptance 10 件）を超過すると拒否する（OWASP A06）', async () => {
      const repo = createFakeRepo()
      const { adapter } = createFakeStorage()

      for (let i = 0; i < CUSTOMER_DISPLAY_LIMITS.maxAcceptanceCount; i++) {
        await uploadCustomerDisplayMediaForUser(repo, adapter, {
          userId: USER_A,
          storeId: STORE_A,
          category: 'acceptance',
          fileName: `acc-${i}.png`,
          bytes: PNG_BYTES,
        })
      }
      await expect(
        uploadCustomerDisplayMediaForUser(repo, adapter, {
          userId: USER_A,
          storeId: STORE_A,
          category: 'acceptance',
          fileName: 'acc-over.png',
          bytes: PNG_BYTES,
        }),
      ).rejects.toThrow()
    })

    it('サイズ上限（画像 10MB 超）を拒否する（OWASP A06）', async () => {
      const repo = createFakeRepo()
      const { adapter } = createFakeStorage()
      const hugePng = new Uint8Array(CUSTOMER_DISPLAY_LIMITS.maxImageBytes + 1)
      hugePng.set(PNG_BYTES, 0)

      await expect(
        uploadCustomerDisplayMediaForUser(repo, adapter, {
          userId: USER_A,
          storeId: STORE_A,
          category: 'media',
          fileName: 'huge.png',
          bytes: hugePng,
        }),
      ).rejects.toThrow()
    })
  })

  describe('POS Push スキーマの storeMasters.customerDisplay 対応', () => {
    it('storeMasters.customerDisplay を受理できる', () => {
      const parsed = posMasterPushSchema.safeParse({
        storeId: STORE_A,
        accountMasters: {
          employees: [],
          departments: [],
          items: [],
          paymentGroups: [],
          paymentMethods: [],
        },
        storeMasters: {
          menuKeys: [],
          menuKeyItems: [],
          bundleDiscountRules: [],
          cashlessDiscountSetting: { isEnabled: false, discountType: 'percent', discountValue: 0 },
          customerDisplay: {
            slideshowIntervalSeconds: 12,
            slideshowMuted: false,
            completionAutoReturnSeconds: 5,
          },
        },
      })
      expect(parsed.success).toBe(true)
      if (parsed.success) {
        expect(parsed.data.storeMasters.customerDisplay?.slideshowIntervalSeconds).toBe(12)
      }
    })
  })

  describe('休止中画像 (category: suspended)', () => {
    it('PNG / JPEG / WebP を受理し、MP4 / SVG は拒否する', () => {
      expect(detectCustomerDisplayMediaMimeFromMagicBytes(PNG_BYTES, 'suspended')).toBe('image/png')
      expect(detectCustomerDisplayMediaMimeFromMagicBytes(JPEG_BYTES, 'suspended')).toBe('image/jpeg')
      expect(detectCustomerDisplayMediaMimeFromMagicBytes(WEBP_BYTES, 'suspended')).toBe('image/webp')
      expect(detectCustomerDisplayMediaMimeFromMagicBytes(MP4_BYTES, 'suspended')).toBeNull()
      expect(detectCustomerDisplayMediaMimeFromMagicBytes(SVG_BYTES, 'suspended')).toBeNull()
    })

    it('1 枚登録でき、2 枚目アップロード時は自動で旧画像を上書き置換して旧ストレージキーを削除する', async () => {
      const repo = createFakeRepo()
      const { adapter, deleted } = createFakeStorage()

      const first = await uploadCustomerDisplayMediaForUser(repo, adapter, {
        userId: USER_A,
        storeId: STORE_A,
        category: 'suspended',
        fileName: 'suspend-1.png',
        bytes: PNG_BYTES,
        declaredMime: 'image/png',
      })
      const afterFirst = await getCustomerDisplayForUser(repo, USER_A, STORE_A)
      expect(afterFirst.suspended).toHaveLength(1)
      expect(afterFirst.suspended[0]!.id).toBe(first.id)

      const second = await uploadCustomerDisplayMediaForUser(repo, adapter, {
        userId: USER_A,
        storeId: STORE_A,
        category: 'suspended',
        fileName: 'suspend-2.jpg',
        bytes: JPEG_BYTES,
        declaredMime: 'image/jpeg',
      })
      const afterSecond = await getCustomerDisplayForUser(repo, USER_A, STORE_A)
      expect(afterSecond.suspended).toHaveLength(1)
      expect(afterSecond.suspended[0]!.id).toBe(second.id)
      expect(deleted).toContain(first.storageKey)
    })

    it('10MB 超の画像・MP4 動画は拒否し、既存の休止中画像は保持する（OWASP A06 / A10）', async () => {
      const repo = createFakeRepo()
      const { adapter, deleted } = createFakeStorage()

      const existing = await uploadCustomerDisplayMediaForUser(repo, adapter, {
        userId: USER_A,
        storeId: STORE_A,
        category: 'suspended',
        fileName: 'keep.png',
        bytes: PNG_BYTES,
      })

      const hugePng = new Uint8Array(CUSTOMER_DISPLAY_LIMITS.maxImageBytes + 1)
      hugePng.set(PNG_BYTES, 0)
      await expect(
        uploadCustomerDisplayMediaForUser(repo, adapter, {
          userId: USER_A,
          storeId: STORE_A,
          category: 'suspended',
          fileName: 'huge.png',
          bytes: hugePng,
        }),
      ).rejects.toThrow()

      await expect(
        uploadCustomerDisplayMediaForUser(repo, adapter, {
          userId: USER_A,
          storeId: STORE_A,
          category: 'suspended',
          fileName: 'video.mp4',
          bytes: MP4_BYTES,
        }),
      ).rejects.toThrow()

      expect(deleted).toHaveLength(0)
      const after = await getCustomerDisplayForUser(repo, USER_A, STORE_A)
      expect(after.suspended.map(x => x.id)).toEqual([existing.id])
    })

    it('他ユーザーからのアップロード・削除を拒否する（OWASP A01 IDOR 防止）', async () => {
      const repo = createFakeRepo()
      const { adapter } = createFakeStorage()

      const existing = await uploadCustomerDisplayMediaForUser(repo, adapter, {
        userId: USER_A,
        storeId: STORE_A,
        category: 'suspended',
        fileName: 'owner.png',
        bytes: PNG_BYTES,
      })

      await expect(
        uploadCustomerDisplayMediaForUser(repo, adapter, {
          userId: USER_B,
          storeId: STORE_A,
          category: 'suspended',
          fileName: 'attacker.png',
          bytes: PNG_BYTES,
        }),
      ).rejects.toMatchObject({ code: 'NOT_FOUND' })

      await expect(
        deleteCustomerDisplayMediaForUser(repo, adapter, USER_B, STORE_A, existing.id),
      ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    })
  })
})
