import { describe, expect, it } from 'vitest'
import { argbIntToHex, hexToArgbInt } from '~/utils/argbColor'
import { recalculateWeights, reorderByIndex } from '~/utils/menuKeys'

describe('reorderByIndex', () => {
  it('moves item forward and backward without mutating original array', () => {
    const original = ['a', 'b', 'c', 'd']
    expect(reorderByIndex(original, 0, 2)).toEqual(['b', 'c', 'a', 'd'])
    expect(reorderByIndex(original, 3, 1)).toEqual(['a', 'd', 'b', 'c'])
    expect(original).toEqual(['a', 'b', 'c', 'd'])
  })

  it('returns shallow copy when indices are equal or out of range', () => {
    const original = ['a', 'b']
    expect(reorderByIndex(original, 1, 1)).toEqual(['a', 'b'])
    expect(reorderByIndex(original, -1, 1)).toEqual(['a', 'b'])
    expect(reorderByIndex(original, 0, 5)).toEqual(['a', 'b'])
  })
})

describe('recalculateWeights', () => {
  it('assigns sequential weights in steps of 10', () => {
    const items = [
      { id: '1', weight: 99 },
      { id: '2', weight: 5 },
      { id: '3', weight: 200 },
    ]
    expect(recalculateWeights(items)).toEqual([
      { id: '1', weight: 10 },
      { id: '2', weight: 20 },
      { id: '3', weight: 30 },
    ])
  })
})

describe('ARGB color conversion', () => {
  it('converts between hex string and ARGB integer', () => {
    expect(hexToArgbInt('#0f172a')).toBe(0xff0f172a)
    expect(argbIntToHex(0xff0f172a)).toBe('#0f172a')
    expect(argbIntToHex(0xffe11d48)).toBe('#e11d48')
  })
})
