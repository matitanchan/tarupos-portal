import { describe, expect, it } from 'vitest'
import {
  PRESET_EXPENSE_CATEGORY_NAMES,
  calculateDeductibleAmount,
  computeInventorySummary,
  computeInventoryTaxSummary,
  consignorCreateSchema,
  expenseCreateSchema,
  externalSaleCreateSchema,
  inventoryLocationCreateSchema,
  inventoryMovementCreateSchema,
  inventoryPurchaseCreateSchema,
} from '../../server/services/accountingSchemas'
import { detectAccountingDocumentMimeFromMagicBytes } from '../../server/services/validationSchemas'

const ITEM_OWN = '550e8400-e29b-41d4-a716-446655440010'
const ITEM_CONSIGN = '550e8400-e29b-41d4-a716-446655440011'
const LOC_HOME = '550e8400-e29b-41d4-a716-446655440020'
const LOC_MELON = '550e8400-e29b-41d4-a716-446655440021'
const CAT_ID = '550e8400-e29b-41d4-a716-446655440030'

const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00])
const PDF_BYTES = new TextEncoder().encode('%PDF-1.7\n%test')
const SVG_BYTES = new TextEncoder().encode('<svg><script>alert(1)</script></svg>')

describe('在庫管理（入荷・拠点・委託・POS外売上）＆ 経費登録 TDD テスト', () => {
  describe('証憑ファイル Magic Bytes 検証（OWASP A05 / A08）', () => {
    it('PNG / JPEG / WebP / PDF を許可し、SVG や平文テキストを拒否する', () => {
      expect(detectAccountingDocumentMimeFromMagicBytes(PNG_BYTES)).toBe('image/png')
      expect(detectAccountingDocumentMimeFromMagicBytes(PDF_BYTES)).toBe('application/pdf')
      expect(detectAccountingDocumentMimeFromMagicBytes(SVG_BYTES)).toBeNull()
      expect(detectAccountingDocumentMimeFromMagicBytes(new TextEncoder().encode('hello'))).toBeNull()
    })
  })

  describe('経費区分プリセット 18 区分', () => {
    it('指定された 18 区分がすべて含まれている', () => {
      const expected = [
        '租税公課',
        '荷造運賃',
        '水道光熱費',
        '旅費交通費',
        '通信費',
        '広告宣伝費',
        '接待交際費',
        '修繕費',
        '消耗品費',
        '減価償却費',
        '福利厚生費',
        '給料賃金',
        '外注工賃',
        '利子割引料',
        '地代家賃',
        '立退料',
        '税理士等の報酬',
        '雑費',
      ]
      expect(PRESET_EXPENSE_CATEGORY_NAMES).toEqual(expected)
    })
  })

  describe('経費計上額計算（一部除外・按分 1円未満切り捨て）＆ バリデーション', () => {
    it('一部除外・按分（1〜99%・切り捨て）が正確に計算される', () => {
      expect(calculateDeductibleAmount(10000, 0, null)).toBe(10000)
      expect(calculateDeductibleAmount(10000, 2000, null)).toBe(8000)
      expect(calculateDeductibleAmount(10001, 0, 33)).toBe(3300) // floor(3300.33)
      expect(calculateDeductibleAmount(10000, 1000, 50)).toBe(4500)
    })

    it('除外理由・按分理由の条件付き必須や境界値違反を拒否する', () => {
      // 正常（除外＋按分あり）
      expect(
        expenseCreateSchema.safeParse({
          categoryId: CAT_ID,
          paymentDate: '2026-12-28',
          payee: 'NTT東日本',
          amount: 10000,
          purpose: '自宅兼事務所のインターネット回線',
          excludedAmount: 1000,
          excludedReason: 'オプション通話料は私用',
          allocationRatio: 50,
          allocationReason: '作業時間比率 50%',
        }).success,
      ).toBe(true)

      // 除外金額 >= 金額は拒否
      expect(
        expenseCreateSchema.safeParse({
          categoryId: CAT_ID,
          paymentDate: '2026-12-28',
          payee: 'テスト',
          amount: 5000,
          purpose: 'テスト',
          excludedAmount: 5000,
          excludedReason: '全額',
        }).success,
      ).toBe(false)

      // 除外金額 > 0 なのに理由なしは拒否
      expect(
        expenseCreateSchema.safeParse({
          categoryId: CAT_ID,
          paymentDate: '2026-12-28',
          payee: 'テスト',
          amount: 5000,
          purpose: 'テスト',
          excludedAmount: 500,
          excludedReason: '',
        }).success,
      ).toBe(false)

      // 按分割合 0 / 100 は拒否（1〜99 のみ）
      expect(
        expenseCreateSchema.safeParse({
          categoryId: CAT_ID,
          paymentDate: '2026-12-28',
          payee: 'テスト',
          amount: 5000,
          purpose: 'テスト',
          allocationRatio: 0,
          allocationReason: '理由',
        }).success,
      ).toBe(false)
      expect(
        expenseCreateSchema.safeParse({
          categoryId: CAT_ID,
          paymentDate: '2026-12-28',
          payee: 'テスト',
          amount: 5000,
          purpose: 'テスト',
          allocationRatio: 100,
          allocationReason: '理由',
        }).success,
      ).toBe(false)

      // 按分割合ありなのに理由なしは拒否
      expect(
        expenseCreateSchema.safeParse({
          categoryId: CAT_ID,
          paymentDate: '2026-12-28',
          payee: 'テスト',
          amount: 5000,
          purpose: 'テスト',
          allocationRatio: 30,
          allocationReason: '',
        }).success,
      ).toBe(false)
    })
  })

  describe('入荷登録・拠点・委託元・移動・POS外売上 バリデーション', () => {
    it('入荷登録は仕入先が必須、メモは任意', () => {
      expect(
        inventoryPurchaseCreateSchema.safeParse({
          itemId: ITEM_OWN,
          locationId: LOC_HOME,
          purchaseDate: '2026-12-20',
          supplierName: '日光企画',
          quantity: 100,
          totalCost: 50000,
        }).success,
      ).toBe(true)

      expect(
        inventoryPurchaseCreateSchema.safeParse({
          itemId: ITEM_OWN,
          locationId: LOC_HOME,
          purchaseDate: '2026-12-20',
          supplierName: '',
          quantity: 100,
          totalCost: 50000,
        }).success,
      ).toBe(false)
    })

    it('委託元はサークル名必須・代表者氏名は省略可能、拠点は拠点名と取引先名が必須', () => {
      expect(consignorCreateSchema.safeParse({ circleName: '委託元サークルA' }).success).toBe(true)
      expect(
        consignorCreateSchema.safeParse({ circleName: '委託元サークルA', representativeName: '山田太郎' }).success,
      ).toBe(true)
      expect(consignorCreateSchema.safeParse({ circleName: '' }).success).toBe(false)

      expect(
        inventoryLocationCreateSchema.safeParse({ name: 'メロンブックス', partnerName: '株式会社メロンブックス' }).success,
      ).toBe(true)
      expect(inventoryLocationCreateSchema.safeParse({ name: 'メロンブックス', partnerName: '' }).success).toBe(false)
    })

    it('出荷・返本で同一拠点の移動を拒否し、廃棄は fromLocationId のみで受理する', () => {
      expect(
        inventoryMovementCreateSchema.safeParse({
          itemId: ITEM_OWN,
          movementType: 'shipment',
          fromLocationId: LOC_HOME,
          toLocationId: LOC_HOME,
          movementDate: '2026-12-21',
          quantity: 10,
        }).success,
      ).toBe(false)

      expect(
        inventoryMovementCreateSchema.safeParse({
          itemId: ITEM_OWN,
          movementType: 'disposal',
          fromLocationId: LOC_HOME,
          toLocationId: null,
          movementDate: '2026-12-25',
          quantity: 2,
          memo: '水濡れ破損のため廃棄',
        }).success,
      ).toBe(true)
    })

    it('POS外売上は販売チャネル・商品明細(1件以上)・合計販売金額を検証する', () => {
      expect(
        externalSaleCreateSchema.safeParse({
          saleDate: '2026-12-26',
          channel: 'BOOTH 通販',
          locationId: LOC_HOME,
          totalAmount: 3500,
          items: [{ itemId: ITEM_OWN, quantity: 3 }],
        }).success,
      ).toBe(true)

      expect(
        externalSaleCreateSchema.safeParse({
          saleDate: '2026-12-26',
          channel: 'BOOTH 通販',
          locationId: LOC_HOME,
          totalAmount: 3500,
          items: [],
        }).success,
      ).toBe(false)
    })
  })

  describe('拠点別在庫サマリー計算（委託品のマイナス在庫許容含む）', () => {
    it('入荷・出荷・返本・廃棄・POS販売・POS外売上から拠点別在庫と合計在庫を正しく算出する', () => {
      const summary = computeInventorySummary({
        items: [
          { id: ITEM_OWN, name: '新刊A', isConsignment: false, consignorId: null, consignorName: null },
          { id: ITEM_CONSIGN, name: '委託本B', isConsignment: true, consignorId: 'c1', consignorName: '友人サークル' },
        ],
        locations: [
          { id: LOC_HOME, name: '手元在庫', partnerName: '自社', isDefault: true },
          { id: LOC_MELON, name: 'メロンブックス', partnerName: '株式会社メロンブックス', isDefault: false },
        ],
        purchases: [
          { itemId: ITEM_OWN, locationId: LOC_HOME, quantity: 100, totalCost: 50000 },
        ],
        movements: [
          { itemId: ITEM_OWN, movementType: 'shipment', fromLocationId: LOC_HOME, toLocationId: LOC_MELON, quantity: 30 },
          { itemId: ITEM_OWN, movementType: 'return_in', fromLocationId: LOC_MELON, toLocationId: LOC_HOME, quantity: 5 },
          { itemId: ITEM_OWN, movementType: 'disposal', fromLocationId: LOC_HOME, toLocationId: null, quantity: 2 },
        ],
        posSoldByItemId: new Map([
          [ITEM_OWN, 20],
          [ITEM_CONSIGN, 12],
        ]),
        externalSales: [
          { locationId: LOC_MELON, itemId: ITEM_OWN, quantity: 10 },
        ],
      })

      const own = summary.find(s => s.itemId === ITEM_OWN)!
      expect(own.totalPurchasedQuantity).toBe(100)
      expect(own.totalPurchaseCost).toBe(50000)
      expect(own.posSoldQuantity).toBe(20)
      expect(own.externalSoldQuantity).toBe(10)
      expect(own.disposedQuantity).toBe(2)
      expect(own.byLocation[LOC_HOME]).toBe(53) // 100 - 30 + 5 - 2 - 20
      expect(own.byLocation[LOC_MELON]).toBe(15) // 30 - 5 - 10
      expect(own.totalStock).toBe(68)

      const consign = summary.find(s => s.itemId === ITEM_CONSIGN)!
      expect(consign.isConsignment).toBe(true)
      expect(consign.totalStock).toBe(-12) // 委託品はマイナス在庫許容
      expect(consign.byLocation[LOC_HOME]).toBe(-12)
    })

    it('所得税基本通達39-2準拠: 見本誌(sample)と献本・自己消費(self_consumption)を分離し、家事消費(事業主貸)と在庫由来経費を正しく算出する', () => {
      // self_consumption バリデーション受理
      expect(
        inventoryMovementCreateSchema.safeParse({
          itemId: ITEM_OWN,
          movementType: 'self_consumption',
          fromLocationId: LOC_HOME,
          toLocationId: null,
          movementDate: '2026-12-27',
          quantity: 4,
          memo: '友人へ献本',
        }).success,
      ).toBe(true)

      const ITEM_HIGH_COST = '550e8400-e29b-41d4-a716-446655440012'
      const summary = computeInventorySummary({
        items: [
          { id: ITEM_OWN, name: '新刊A', price: 1000, isConsignment: false, consignorId: null, consignorName: null },
          { id: ITEM_HIGH_COST, name: '豪華本C', price: 1000, isConsignment: false, consignorId: null, consignorName: null },
          { id: ITEM_CONSIGN, name: '委託本B', price: 1000, isConsignment: true, consignorId: 'c1', consignorName: '友人サークル' },
        ],
        locations: [
          { id: LOC_HOME, name: '手元在庫', partnerName: '自社', isDefault: true },
        ],
        purchases: [
          { itemId: ITEM_OWN, locationId: LOC_HOME, quantity: 100, totalCost: 50000 }, // 仕入単価 500 (< 700)
          { itemId: ITEM_HIGH_COST, locationId: LOC_HOME, quantity: 10, totalCost: 8000 }, // 仕入単価 800 (> 700)
        ],
        movements: [
          { itemId: ITEM_OWN, movementType: 'sample', fromLocationId: LOC_HOME, toLocationId: null, quantity: 3 },
          { itemId: ITEM_OWN, movementType: 'disposal', fromLocationId: LOC_HOME, toLocationId: null, quantity: 2 },
          { itemId: ITEM_OWN, movementType: 'self_consumption', fromLocationId: LOC_HOME, toLocationId: null, quantity: 4 },
          { itemId: ITEM_HIGH_COST, movementType: 'self_consumption', fromLocationId: LOC_HOME, toLocationId: null, quantity: 2 },
        ],
        posSoldByItemId: new Map([
          [ITEM_OWN, 20],
          [ITEM_CONSIGN, 5],
        ]),
        externalSales: [
          { locationId: LOC_HOME, itemId: ITEM_OWN, quantity: 10 },
        ],
      })

      const own = summary.find(s => s.itemId === ITEM_OWN)!
      expect(own.sampledQuantity).toBe(3)
      expect(own.selfConsumedQuantity).toBe(4)
      expect(own.totalStock).toBe(61) // 100 - 3 - 2 - 4 - 20 - 10

      const taxSummary = computeInventoryTaxSummary(summary)
      const rowA = taxSummary.items.find(i => i.itemId === ITEM_OWN)!
      // ケースA: 売価1000*70%=700 > 仕入単価500 → 家事消費単価700円 × 4 = 2800円
      expect(rowA.selfConsumptionUnitPrice).toBe(700)
      expect(rowA.selfConsumptionIncome).toBe(2800)
      expect(rowA.cogsAmount).toBe(17000) // (20 + 10 + 4) * 500
      expect(rowA.sampleCostAmount).toBe(1500) // 3 * 500
      expect(rowA.disposalCostAmount).toBe(1000) // 2 * 500

      const rowC = taxSummary.items.find(i => i.itemId === ITEM_HIGH_COST)!
      // ケースB: 仕入単価800 > 売価1000*70%=700 → 家事消費単価800円 × 2 = 1600円
      expect(rowC.selfConsumptionUnitPrice).toBe(800)
      expect(rowC.selfConsumptionIncome).toBe(1600)
      expect(rowC.cogsAmount).toBe(1600) // 2 * 800

      // ケースC: 委託品は原価・家事消費とも 0 円
      const rowB = taxSummary.items.find(i => i.itemId === ITEM_CONSIGN)!
      expect(rowB.cogsAmount).toBe(0)
      expect(rowB.selfConsumptionIncome).toBe(0)

      // 合計
      expect(taxSummary.totalCogs).toBe(18600) // 17000 + 1600
      expect(taxSummary.totalSampleCost).toBe(1500)
      expect(taxSummary.totalDisposalCost).toBe(1000)
      expect(taxSummary.totalInventoryExpenses).toBe(21100) // 18600 + 1500 + 1000
      expect(taxSummary.totalSelfConsumptionIncome).toBe(4400) // 2800 + 1600 (借方: 事業主貸 / 貸方: 家事消費)
    })
  })
})
