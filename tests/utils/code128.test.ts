import { describe, expect, it } from 'vitest'
import { encodeCode128 } from '~/utils/code128'
import { buildPickupBarcodeCardContent } from '~/utils/pickupBarcodeImage'

describe('CODE128 エンコーダ・受け取り用バーコード画像', () => {
  describe('encodeCode128', () => {
    it('17桁の2998コードを Code Set C + Code B で最適エンコードする', () => {
      const result = encodeCode128('29980000000000015')

      expect(result.values).toEqual([105, 29, 98, 0, 0, 0, 0, 0, 1, 100, 21, 6, 106])
      expect(result.totalModules).toBe(145)
      expect(result.widths.length % 2).toBe(1)

      const widthSum = result.widths.reduce((sum, w) => sum + w, 0)
      expect(widthSum).toBe(145)
      for (const w of result.widths) {
        expect(w).toBeGreaterThanOrEqual(1)
        expect(w).toBeLessThanOrEqual(4)
      }
    })

    it('空文字・制御文字・非ASCII文字を拒否する', () => {
      expect(() => encodeCode128('')).toThrow()
      expect(() => encodeCode128('2998\n000000000015')).toThrow()
      expect(() => encodeCode128('あいうえお')).toThrow()
    })
  })

  describe('buildPickupBarcodeCardContent', () => {
    it('指定フォーマットのテキスト構成を返す', () => {
      const content = buildPickupBarcodeCardContent({
        circleName: 'てくらびよんど',
        pickupCode: '29980000000000015',
      })

      expect(content.headerLines).toEqual([
        'てくらびよんど',
        '取り置き受け取り用バーコード',
      ])
      expect(content.instructionLines).toEqual([
        '以下のバーコードを係員にご提示ください。',
        '(セルフレジではご利用いただけません)',
      ])
      expect(content.pickupCode).toBe('29980000000000015')
    })

    it('2999コードやチェックディジット不正コードを拒否する', () => {
      expect(() =>
        buildPickupBarcodeCardContent({
          circleName: 'てくらびよんど',
          pickupCode: '29990000000000012',
        }),
      ).toThrow()

      expect(() =>
        buildPickupBarcodeCardContent({
          circleName: 'てくらびよんど',
          pickupCode: '29980000000000016',
        }),
      ).toThrow()
    })
  })
})
