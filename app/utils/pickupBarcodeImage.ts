import { encodeCode128 } from './code128'

const PICKUP_CODE_REGEX = /^2998\d{13}$/

export interface PickupBarcodeCardContent {
  headerLines: [string, string]
  instructionLines: [string, string]
  pickupCode: string
}

function computeMod10Weight3CheckDigit(digits16: string): number {
  let sum = 0
  for (let i = 0; i < 16; i++) {
    const digit = digits16.charCodeAt(i) - 48
    const weight = i % 2 === 1 ? 3 : 1
    sum += digit * weight
  }
  return (10 - (sum % 10)) % 10
}

function isValidPickupCodeClient(code: string): boolean {
  if (!PICKUP_CODE_REGEX.test(code)) return false
  return computeMod10Weight3CheckDigit(code.slice(0, 16)) === code.charCodeAt(16) - 48
}

/**
 * 受け取り用バーコード画像の表示テキスト構成を生成する（単体テスト可能）。
 */
export function buildPickupBarcodeCardContent(params: {
  circleName: string
  pickupCode: string
}): PickupBarcodeCardContent {
  const code = params.pickupCode.trim()
  if (!isValidPickupCodeClient(code)) {
    throw new Error('有効な受け取り用バーコード（2998始まり17桁・チェックディジット一致）ではありません。')
  }
  const circleName = params.circleName.trim() || 'サークル'

  return {
    headerLines: [
      circleName,
      '取り置き受け取り用バーコード',
    ],
    instructionLines: [
      '以下のバーコードを係員にご提示ください。',
      '(セルフレジではご利用いただけません)',
    ],
    pickupCode: code,
  }
}

/**
 * 受け取り用バーコード画像を HTML5 Canvas（PNG Blob）として生成する。
 * fillText のみを使用して HTML / SVG 組み立てを行わない（OWASP A05 対策）。
 */
export async function renderPickupBarcodeCardPngBlob(params: {
  circleName: string
  pickupCode: string
}): Promise<Blob> {
  const content = buildPickupBarcodeCardContent(params)
  const encoded = encodeCode128(content.pickupCode)

  const quietZoneModules = 10
  const moduleWidth = 4
  const barcodeWidth = (encoded.totalModules + quietZoneModules * 2) * moduleWidth
  const canvasWidth = Math.max(760, barcodeWidth + 80)
  const canvasHeight = 460
  const barcodeHeight = 128

  const canvas = document.createElement('canvas')
  canvas.width = canvasWidth
  canvas.height = canvasHeight

  const ctx = canvas.getContext('2d')
  if (!ctx) {
    throw new Error('Canvas の初期化に失敗しました。')
  }

  // 背景と枠線
  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, 0, canvasWidth, canvasHeight)
  ctx.strokeStyle = '#CBD5E1'
  ctx.lineWidth = 2
  ctx.strokeRect(12, 12, canvasWidth - 24, canvasHeight - 24)

  const centerX = canvasWidth / 2
  const fontFamily = '"Hiragino Kaku Gothic ProN", "Yu Gothic", "Noto Sans JP", sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'

  // ヘッダ
  ctx.fillStyle = '#0F172A'
  ctx.font = `bold 28px ${fontFamily}`
  ctx.fillText(content.headerLines[0], centerX, 44, canvasWidth - 64)

  ctx.font = `bold 22px ${fontFamily}`
  ctx.fillText(content.headerLines[1], centerX, 88, canvasWidth - 64)

  // 案内文
  ctx.fillStyle = '#334155'
  ctx.font = `18px ${fontFamily}`
  ctx.fillText(content.instructionLines[0], centerX, 148, canvasWidth - 64)

  ctx.fillStyle = '#B91C1C'
  ctx.font = `bold 16px ${fontFamily}`
  ctx.fillText(content.instructionLines[1], centerX, 180, canvasWidth - 64)

  // CODE128 バーコード本体
  const startX = Math.floor((canvasWidth - barcodeWidth) / 2) + quietZoneModules * moduleWidth
  const barY = 232
  let cursorX = startX
  ctx.fillStyle = '#000000'
  for (let i = 0; i < encoded.widths.length; i++) {
    const widthPx = encoded.widths[i]! * moduleWidth
    if (i % 2 === 0) {
      ctx.fillRect(cursorX, barY, widthPx, barcodeHeight)
    }
    cursorX += widthPx
  }

  // バーコード番号
  ctx.fillStyle = '#0F172A'
  ctx.font = 'bold 24px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace'
  ctx.fillText(content.pickupCode, centerX, barY + barcodeHeight + 18, canvasWidth - 64)

  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('PNG 画像の生成に失敗しました。'))
        return
      }
      resolve(blob)
    }, 'image/png')
  })
}

/**
 * 受け取り用バーコード画像をクリップボードへコピーする。
 * 非 HTTPS やブラウザ制約で Clipboard API (image/png) が使えない場合は PNG ダウンロードへフォールバックする。
 */
export async function copyPickupBarcodeImage(params: {
  circleName: string
  pickupCode: string
}): Promise<'copied' | 'downloaded'> {
  const blob = await renderPickupBarcodeCardPngBlob(params)

  if (
    typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    typeof navigator.clipboard.write === 'function' &&
    typeof ClipboardItem !== 'undefined'
  ) {
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
      return 'copied'
    } catch {
      // 権限拒否や非対応環境ではダウンロードへフォールバック
    }
  }

  const url = URL.createObjectURL(blob)
  try {
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `reservation-pickup-${params.pickupCode}.png`
    document.body.appendChild(anchor)
    anchor.click()
    document.body.removeChild(anchor)
  } finally {
    URL.revokeObjectURL(url)
  }
  return 'downloaded'
}
