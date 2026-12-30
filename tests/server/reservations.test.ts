import { describe, expect, it } from 'vitest'
import {
  PICKUP_CODE_PREFIX,
  RESERVATION_CODE_LENGTH,
  RESERVATION_CODE_PREFIX,
  computeMod10Weight3CheckDigit,
  generatePickupCode,
  generateReservationCode,
  isForbiddenItemBarcodeId,
  isValidPickupCode,
  isValidReservationCode,
} from '../../server/services/reservationCode'
import {
  itemCreateSchema,
  itemUpdateSchema,
  reservationCreateSchema,
  reservationFulfillPushSchema,
  reservationUpdateSchema,
} from '../../server/services/masterValidationSchemas'
import { posMasterPushSchema } from '../../server/services/posMasterPushSchema'
import {
  createReservationForUser,
  fulfillReservationsForUser,
  type ReservationRecord,
  type ReservationRepository,
} from '../../server/services/reservationService'

function createInMemoryReservationRepo(): ReservationRepository & {
  records: Map<string, ReservationRecord>
  ownedEvents: Map<string, { userId: string; storeId: string }>
  ownedItems: Map<string, { userId: string; name: string }>
} {
  const records = new Map<string, ReservationRecord>()
  const ownedEvents = new Map<string, { userId: string; storeId: string }>()
  const ownedItems = new Map<string, { userId: string; name: string }>()

  return {
    records,
    ownedEvents,
    ownedItems,
    async countActiveByStore(userId, storeId) {
      let count = 0
      for (const r of records.values()) {
        if (r.userId === userId && r.storeId === storeId && !r.deletedAt) count++
      }
      return count
    },
    async findEventOwned(userId, storeId, eventId) {
      const e = ownedEvents.get(eventId)
      if (!e || e.userId !== userId || e.storeId !== storeId) return null
      return { id: eventId, storeId: e.storeId }
    },
    async findOwnedItems(userId, itemIds) {
      const result: Array<{ id: string; name: string }> = []
      for (const id of itemIds) {
        const item = ownedItems.get(id)
        if (item && item.userId === userId) {
          result.push({ id, name: item.name })
        }
      }
      return result
    },
    async existsByCode(code) {
      for (const r of records.values()) {
        if (r.reservationCode === code) return true
      }
      return false
    },
    async existsByPickupCode(code) {
      for (const r of records.values()) {
        if (r.pickupCode === code) return true
      }
      return false
    },
    async insertReservation(record) {
      records.set(record.id, structuredClone(record))
      return structuredClone(record)
    },
    async findByIdOwned(userId, storeId, reservationId) {
      const r = records.get(reservationId)
      if (!r || r.userId !== userId || r.storeId !== storeId || r.deletedAt) return null
      return structuredClone(r)
    },
    async updateReservation(record) {
      records.set(record.id, structuredClone(record))
      return structuredClone(record)
    },
    async listActiveByStore(userId, storeId, eventId) {
      return [...records.values()]
        .filter(
          r =>
            r.userId === userId &&
            r.storeId === storeId &&
            !r.deletedAt &&
            (!eventId || r.eventId === eventId),
        )
        .map(r => structuredClone(r))
    },
    async softDeleteOwned(userId, storeId, reservationId) {
      const r = records.get(reservationId)
      if (!r || r.userId !== userId || r.storeId !== storeId || r.deletedAt) return false
      r.deletedAt = new Date().toISOString()
      r.version += 1
      return true
    },
    async fulfillOwned({ userId, storeId, reservationId, reservationCode, fulfilledAt, transactionId }) {
      const r = records.get(reservationId)
      if (
        !r ||
        r.userId !== userId ||
        r.storeId !== storeId ||
        r.deletedAt ||
        r.reservationCode !== reservationCode
      ) {
        return false
      }
      if (r.status === 'fulfilled') return true
      r.status = 'fulfilled'
      r.fulfilledAt = fulfilledAt
      r.fulfilledTransactionId = transactionId ?? null
      r.version += 1
      r.updatedAt = new Date().toISOString()
      return true
    },
  }
}

const USER_A = 'user-a'
const USER_B = 'user-b'
const STORE_1 = '550e8400-e29b-41d4-a716-446655440001'
const STORE_2 = '550e8400-e29b-41d4-a716-446655440002'
const EVENT_1 = '550e8400-e29b-41d4-a716-446655440101'

function makeItemUuid(index: number): string {
  return `550e8400-e29b-41d4-a716-${String(100000000000 + index)}`
}

describe('取り置き機能 (Reservations) TDD テスト', () => {
  describe('17桁バーコード生成・モジュラス10/ウェイト3検証', () => {
    it('既知の16桁番号から正しいチェックディジットを算出し、17桁番号を検証できる', () => {
      expect(RESERVATION_CODE_PREFIX).toBe('2999')
      expect(RESERVATION_CODE_LENGTH).toBe(17)

      expect(computeMod10Weight3CheckDigit('2999000000000001')).toBe(2)
      expect(isValidReservationCode('29990000000000012')).toBe(true)

      expect(computeMod10Weight3CheckDigit('2999000000000002')).toBe(9)
      expect(isValidReservationCode('29990000000000029')).toBe(true)

      // 改ざん・桁数違い・プレフィックス違い・英字混入を拒否
      expect(isValidReservationCode('29990000000000013')).toBe(false)
      expect(isValidReservationCode('2999000000000001')).toBe(false)
      expect(isValidReservationCode('299900000000000120')).toBe(false)
      expect(isValidReservationCode('29980000000000011')).toBe(false)
      expect(isValidReservationCode('299900000000000A2')).toBe(false)
    })

    it('generateReservationCode() が常に2999始まり17桁の有効なコードを返す', () => {
      const generated = new Set<string>()
      for (let i = 0; i < 30; i++) {
        const code = generateReservationCode()
        expect(code).toMatch(/^2999\d{13}$/)
        expect(isValidReservationCode(code)).toBe(true)
        generated.add(code)
      }
      expect(generated.size).toBe(30)
    })

    it('2998始まりの受け取り提示用バーコード（pickupCode）を検証・独立採番できる', () => {
      expect(PICKUP_CODE_PREFIX).toBe('2998')

      expect(computeMod10Weight3CheckDigit('2998000000000001')).toBe(5)
      expect(isValidPickupCode('29980000000000015')).toBe(true)

      expect(computeMod10Weight3CheckDigit('2998000000000002')).toBe(2)
      expect(isValidPickupCode('29980000000000022')).toBe(true)

      // 改ざん・桁不足・2999プレフィックス・英字混入を拒否
      expect(isValidPickupCode('29980000000000016')).toBe(false)
      expect(isValidPickupCode('2998000000000001')).toBe(false)
      expect(isValidPickupCode('29990000000000012')).toBe(false)
      expect(isValidPickupCode('299800000000000A5')).toBe(false)

      const generated = new Set<string>()
      for (let i = 0; i < 30; i++) {
        const code = generatePickupCode()
        expect(code).toMatch(/^2998\d{13}$/)
        expect(isValidPickupCode(code)).toBe(true)
        generated.add(code)
      }
      expect(generated.size).toBe(30)
    })
  })

  describe('通常商品の17文字バーコードID禁止（案B）', () => {
    it('itemCreateSchema / itemUpdateSchema / posMasterPushSchema は文字種問わず17文字を拒否する', () => {
      expect(isForbiddenItemBarcodeId('29990000000000012')).toBe(true)
      expect(isForbiddenItemBarcodeId('ABCD1234567890123')).toBe(true)
      expect(isForbiddenItemBarcodeId('4901234567894')).toBe(false)
      expect(isForbiddenItemBarcodeId('1234567890123456')).toBe(false)
      expect(isForbiddenItemBarcodeId('123456789012345678')).toBe(false)

      for (const forbidden of ['29990000000000012', 'ABCD1234567890123']) {
        expect(
          itemCreateSchema.safeParse({
            name: 'テスト商品',
            barcodeId: forbidden,
            price: 500,
          }).success,
        ).toBe(false)

        expect(
          itemUpdateSchema.safeParse({
            barcodeId: forbidden,
          }).success,
        ).toBe(false)

        expect(
          posMasterPushSchema.safeParse({
            storeId: STORE_1,
            accountMasters: {
              employees: [],
              departments: [],
              items: [
                {
                  id: makeItemUuid(1),
                  barcodeId: forbidden,
                  name: 'テスト商品',
                  price: 500,
                },
              ],
              paymentGroups: [],
              paymentMethods: [],
            },
            storeMasters: {
              menuKeys: [],
              menuKeyItems: [],
              bundleDiscountRules: [],
              cashlessDiscountSetting: {
                isEnabled: false,
                discountType: 'percent',
                discountValue: 0,
              },
            },
          }).success,
        ).toBe(false)
      }

      // 13桁 JAN・16文字・18文字・空文字は許可
      for (const allowed of ['4901234567894', '1234567890123456', '123456789012345678', '']) {
        expect(
          itemCreateSchema.safeParse({
            name: 'テスト商品',
            barcodeId: allowed,
            price: 500,
          }).success,
        ).toBe(true)
      }
    })
  })

  describe('取り置き作成・更新バリデーション（1 SKU 1〜99 / 合計999以下）', () => {
    it('合計999個は受理し、0個・100個・重複SKU・空items・合計1000個・不正な受取者名を拒否する', () => {
      const items999 = [
        ...Array.from({ length: 10 }, (_, i) => ({ itemId: makeItemUuid(i + 1), quantity: 99 })),
        { itemId: makeItemUuid(11), quantity: 9 },
      ]
      expect(
        reservationCreateSchema.safeParse({
          eventId: EVENT_1,
          customerName: '山田太郎',
          items: items999,
        }).success,
      ).toBe(true)

      expect(
        reservationUpdateSchema.safeParse({
          customerName: '佐藤花子',
          items: items999,
        }).success,
      ).toBe(true)

      // 合計1000個は拒否
      const items1000 = [
        ...Array.from({ length: 10 }, (_, i) => ({ itemId: makeItemUuid(i + 1), quantity: 99 })),
        { itemId: makeItemUuid(11), quantity: 10 },
      ]
      expect(
        reservationCreateSchema.safeParse({
          eventId: EVENT_1,
          customerName: '山田太郎',
          items: items1000,
        }).success,
      ).toBe(false)

      // 1 SKU が 0 個 / 100 個
      expect(
        reservationCreateSchema.safeParse({
          eventId: EVENT_1,
          customerName: '山田太郎',
          items: [{ itemId: makeItemUuid(1), quantity: 0 }],
        }).success,
      ).toBe(false)
      expect(
        reservationCreateSchema.safeParse({
          eventId: EVENT_1,
          customerName: '山田太郎',
          items: [{ itemId: makeItemUuid(1), quantity: 100 }],
        }).success,
      ).toBe(false)

      // 重複 SKU / 空 items
      expect(
        reservationCreateSchema.safeParse({
          eventId: EVENT_1,
          customerName: '山田太郎',
          items: [
            { itemId: makeItemUuid(1), quantity: 1 },
            { itemId: makeItemUuid(1), quantity: 2 },
          ],
        }).success,
      ).toBe(false)
      expect(
        reservationCreateSchema.safeParse({
          eventId: EVENT_1,
          customerName: '山田太郎',
          items: [],
        }).success,
      ).toBe(false)

      // 受取者名の不正値
      for (const badName of ['', '   ', 'あ'.repeat(101), '山田\n太郎']) {
        expect(
          reservationCreateSchema.safeParse({
            eventId: EVENT_1,
            customerName: badName,
            items: [{ itemId: makeItemUuid(1), quantity: 1 }],
          }).success,
        ).toBe(false)
      }
    })
  })

  describe('受け渡し済み同期（IDOR 防止・冪等性）', () => {
    it('所有者一致の取り置きのみ fulfilled へ冪等更新し、他ユーザー・他サークルの予約は無視する', async () => {
      const repo = createInMemoryReservationRepo()
      repo.ownedEvents.set(EVENT_1, { userId: USER_A, storeId: STORE_1 })
      repo.ownedItems.set(makeItemUuid(1), { userId: USER_A, name: '新刊セット' })

      const created = await createReservationForUser(repo, USER_A, STORE_1, {
        eventId: EVENT_1,
        customerName: 'テスト受け取り者',
        items: [{ itemId: makeItemUuid(1), quantity: 2 }],
      })

      expect(isValidReservationCode(created.reservationCode)).toBe(true)
      expect(isValidPickupCode(created.pickupCode)).toBe(true)
      expect(created.pickupCode.slice(4, 16)).not.toBe(created.reservationCode.slice(4, 16))
      expect(created.status).toBe('pending')

      const payloadOk = reservationFulfillPushSchema.safeParse({
        storeId: STORE_1,
        fulfillments: [
          {
            reservationId: created.id,
            reservationCode: created.reservationCode,
            fulfilledAt: '2026-12-30T12:00:00.000Z',
            transactionId: 'tx-1234',
          },
        ],
      })
      expect(payloadOk.success).toBe(true)

      // 他ユーザーからの更新は無視される (OWASP A01)
      const byOtherUser = await fulfillReservationsForUser(repo, USER_B, STORE_1, [
        {
          reservationId: created.id,
          reservationCode: created.reservationCode,
          fulfilledAt: '2026-12-30T12:00:00.000Z',
          transactionId: 'tx-evil',
        },
      ])
      expect(byOtherUser.updatedCount).toBe(0)
      expect(repo.records.get(created.id)?.status).toBe('pending')

      // 別サークル指定も無視される
      const byOtherStore = await fulfillReservationsForUser(repo, USER_A, STORE_2, [
        {
          reservationId: created.id,
          reservationCode: created.reservationCode,
          fulfilledAt: '2026-12-30T12:00:00.000Z',
          transactionId: 'tx-wrong-store',
        },
      ])
      expect(byOtherStore.updatedCount).toBe(0)
      expect(repo.records.get(created.id)?.status).toBe('pending')

      // 正当な所有者・サークルからは fulfilled へ更新される
      const byOwner = await fulfillReservationsForUser(repo, USER_A, STORE_1, [
        {
          reservationId: created.id,
          reservationCode: created.reservationCode,
          fulfilledAt: '2026-12-30T12:00:00.000Z',
          transactionId: 'tx-ok-1',
        },
      ])
      expect(byOwner.updatedCount).toBe(1)
      expect(repo.records.get(created.id)?.status).toBe('fulfilled')
      expect(repo.records.get(created.id)?.fulfilledTransactionId).toBe('tx-ok-1')

      // 再送（冪等性）しても安全に成功する
      const duplicate = await fulfillReservationsForUser(repo, USER_A, STORE_1, [
        {
          reservationId: created.id,
          reservationCode: created.reservationCode,
          fulfilledAt: '2026-12-30T12:05:00.000Z',
          transactionId: 'tx-ok-2',
        },
      ])
      expect(duplicate.updatedCount).toBe(1)
      expect(repo.records.get(created.id)?.fulfilledTransactionId).toBe('tx-ok-1')
    })
  })
})
