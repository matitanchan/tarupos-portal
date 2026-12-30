/**
 * ISO/IEC 15417 CODE128 純 TypeScript エンコーダ（外部依存なし / OWASP A03 対策）
 *
 * 各パターンはバー・スペース交互の幅（1〜4 モジュール）。
 * 0〜105 は 6 要素（合計 11 モジュール）、106 (STOP) は 7 要素（合計 13 モジュール）。
 */
const CODE128_PATTERNS: readonly string[] = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213', // 0..9
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132', // 10..19
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211', // 20..29
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313', // 30..39
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331', // 40..49
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111', // 50..59
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214', // 60..69
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111', // 70..79
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141', // 80..89
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141', // 90..99
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112', // 100..106
]

const CODE_C_LATCH = 99
const CODE_B_LATCH = 100
const START_B = 104
const START_C = 105
const STOP = 106

export interface Code128Encoded {
  values: number[]
  widths: number[]
  totalModules: number
}

function isDigitChar(ch: string, index: number): boolean {
  const code = ch.charCodeAt(index)
  return code >= 48 && code <= 57
}

function countConsecutiveDigits(data: string, start: number): number {
  let count = 0
  while (start + count < data.length && isDigitChar(data, start + count)) {
    count++
  }
  return count
}

/**
 * 印刷可能 ASCII (32..126) 文字列を CODE128（Code Set C 最適圧縮併用）へエンコードする。
 */
export function encodeCode128(data: string): Code128Encoded {
  if (data.length === 0) {
    throw new Error('CODE128 data must not be empty.')
  }
  for (let i = 0; i < data.length; i++) {
    const code = data.charCodeAt(i)
    if (code < 32 || code > 126) {
      throw new Error(`Unsupported character for CODE128 at index ${i}.`)
    }
  }

  const values: number[] = []
  let i = 0
  const initialDigits = countConsecutiveDigits(data, 0)
  let inCodeC = initialDigits >= 4 || (initialDigits === data.length && initialDigits >= 2)

  values.push(inCodeC ? START_C : START_B)

  while (i < data.length) {
    const runDigits = countConsecutiveDigits(data, i)
    if (inCodeC) {
      if (runDigits >= 2) {
        const pair = Number(data.slice(i, i + 2))
        values.push(pair)
        i += 2
      } else {
        values.push(CODE_B_LATCH)
        inCodeC = false
      }
    } else if (runDigits >= 4 && runDigits % 2 === 0) {
      values.push(CODE_C_LATCH)
      inCodeC = true
    } else if (runDigits >= 5) {
      // 奇数桁の長い数字列では 1 文字だけ Code B で出力し、残りを偶数ペアで Code C へ
      values.push(data.charCodeAt(i) - 32)
      i += 1
      values.push(CODE_C_LATCH)
      inCodeC = true
    } else {
      values.push(data.charCodeAt(i) - 32)
      i += 1
    }
  }

  let checksum = values[0]!
  for (let pos = 1; pos < values.length; pos++) {
    checksum += values[pos]! * pos
  }
  values.push(checksum % 103)
  values.push(STOP)

  const widths: number[] = []
  let totalModules = 0
  for (const v of values) {
    const pattern = CODE128_PATTERNS[v]
    if (!pattern) {
      throw new Error(`Invalid CODE128 symbol value: ${v}`)
    }
    for (let p = 0; p < pattern.length; p++) {
      const w = pattern.charCodeAt(p) - 48
      widths.push(w)
      totalModules += w
    }
  }

  return { values, widths, totalModules }
}
