import { z } from 'zod'
import { ServiceError } from './errors'

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const DATE_YYYY_MM_DD_REGEX = /^\d{4}-\d{2}-\d{2}$/
const CONTROL_CHARS_REGEX = /[\x00-\x1f\x7f]/

const noControlChars = (val: string | null | undefined) =>
  val == null || !CONTROL_CHARS_REGEX.test(val)

export const uuidSchema = z
  .string()
  .trim()
  .regex(UUID_REGEX, '有効な UUID 形式で指定してください。')

const safeHttpUrlSchema = z
  .string()
  .trim()
  .max(500, 'Webサイト URL は 500 文字以内で入力してください。')
  .refine(
    (val) => {
      if (val === '') return true
      try {
        const parsed = new URL(val)
        return parsed.protocol === 'http:' || parsed.protocol === 'https:'
      } catch {
        return false
      }
    },
    { message: 'Webサイト URL は http:// または https:// 形式で指定してください。' },
  )

const optionalEmailSchema = z
  .string()
  .trim()
  .max(254, 'メールアドレスは 254 文字以内で入力してください。')
  .refine(
    val => val === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val),
    { message: '有効なメールアドレスを入力してください。' },
  )

const optionalDateSchema = z
  .string()
  .trim()
  .refine(
    (val) => {
      if (val === '') return true
      if (!DATE_YYYY_MM_DD_REGEX.test(val)) return false
      const [y, m, d] = val.split('-').map(Number)
      const dt = new Date(Date.UTC(y!, m! - 1, d!))
      return (
        dt.getUTCFullYear() === y &&
        dt.getUTCMonth() === m! - 1 &&
        dt.getUTCDate() === d
      )
    },
    { message: '開催日は YYYY-MM-DD 形式で入力してください。' },
  )

export const eventStatusSchema = z.enum(['scheduled', 'active', 'ended', 'closed'])

export const storeCreateSchema = z.object({
  storeName: z.string().trim().min(1, 'サークル名を入力してください。').max(100, 'サークル名は 100 文字以内で入力してください。').refine(noControlChars, '制御文字は使用できません。'),
  description: z.string().max(1000, '説明は 1000 文字以内で入力してください。').nullable().optional(),
  website: safeHttpUrlSchema.nullable().optional(),
  mailAddr: optionalEmailSchema.nullable().optional(),
  headerMessage: z.string().max(1000, 'ヘッダメッセージは 1000 文字以内で入力してください。').nullable().optional(),
  footerMessage: z.string().max(1000, 'フッタメッセージは 1000 文字以内で入力してください。').nullable().optional(),
})

export const storeUpdateSchema = z.object({
  storeName: z.string().trim().min(1, 'サークル名を入力してください。').max(100, 'サークル名は 100 文字以内で入力してください。').refine(noControlChars, '制御文字は使用できません。').optional(),
  description: z.string().max(1000, '説明は 1000 文字以内で入力してください。').nullable().optional(),
  website: safeHttpUrlSchema.nullable().optional(),
  mailAddr: optionalEmailSchema.nullable().optional(),
  headerMessage: z.string().max(1000, 'ヘッダメッセージは 1000 文字以内で入力してください。').nullable().optional(),
  footerMessage: z.string().max(1000, 'フッタメッセージは 1000 文字以内で入力してください。').nullable().optional(),
})

export const eventCreateSchema = z.object({
  eventName: z.string().trim().min(1, 'イベント名を入力してください。').max(100, 'イベント名は 100 文字以内で入力してください。').refine(noControlChars, '制御文字は使用できません。'),
  eventShopName: z.string().max(100, 'サークルスペース・屋号は 100 文字以内で入力してください。').refine(noControlChars, '制御文字は使用できません。').nullable().optional(),
  eventLocation: z.string().max(100, '会場は 100 文字以内で入力してください。').refine(noControlChars, '制御文字は使用できません。').nullable().optional(),
  eventDate: optionalDateSchema.nullable().optional(),
  status: eventStatusSchema.optional(),
})

export const eventUpdateSchema = z.object({
  eventName: z.string().trim().min(1, 'イベント名を入力してください。').max(100, 'イベント名は 100 文字以内で入力してください。').refine(noControlChars, '制御文字は使用できません。').optional(),
  eventShopName: z.string().max(100, 'サークルスペース・屋号は 100 文字以内で入力してください。').refine(noControlChars, '制御文字は使用できません。').nullable().optional(),
  eventLocation: z.string().max(100, '会場は 100 文字以内で入力してください。').refine(noControlChars, '制御文字は使用できません。').nullable().optional(),
  eventDate: optionalDateSchema.nullable().optional(),
  status: eventStatusSchema.optional(),
})

export const terminalRegisterSchema = z.object({
  deviceUid: uuidSchema,
  terminalName: z.string().trim().max(100, '端末名は 100 文字以内で入力してください。').refine(noControlChars, '制御文字は使用できません。').nullable().optional(),
})

export const terminalContextPatchSchema = z.object({
  currentStoreId: uuidSchema.nullable().optional(),
  currentEventId: uuidSchema.nullable().optional(),
})

export const passkeyMetaSchema = z.object({
  passkeyId: z.string().trim().min(1, 'passkeyId は必須です。').max(200).refine(noControlChars, '制御文字は使用できません。'),
  role: z.enum(['admin', 'pos_terminal']).optional(),
  label: z.string().trim().max(100, 'ラベルは 100 文字以内で入力してください。').refine(noControlChars, '制御文字は使用できません。').optional(),
})

export function parseWithValidation<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input)
  if (!result.success) {
    const firstIssue = result.error.issues[0]
    throw new ServiceError(
      'VALIDATION_ERROR',
      firstIssue?.message || '入力値が不正です。',
      result.error.issues.map(i => ({ path: i.path.join('.'), message: i.message })),
    )
  }
  return result.data
}

export function assertValidUuid(value: string | undefined, fieldName: string): string {
  const result = uuidSchema.safeParse(value ?? '')
  if (!result.success) {
    throw new ServiceError('VALIDATION_ERROR', `${fieldName} の UUID 形式が不正です。`)
  }
  return result.data
}

const DATE_YMD_REGEX = /^\d{4}-\d{2}-\d{2}$/

function parseStrictYmdDate(raw: unknown, fieldLabel: string): string | undefined {
  if (raw == null || raw === '') return undefined
  if (typeof raw !== 'string') {
    throw new ServiceError('VALIDATION_ERROR', `${fieldLabel}の形式が不正です。`)
  }
  const trimmed = raw.trim()
  if (!trimmed) return undefined
  if (!DATE_YMD_REGEX.test(trimmed)) {
    throw new ServiceError('VALIDATION_ERROR', `${fieldLabel}は YYYY-MM-DD 形式で指定してください。`)
  }
  const [y, m, d] = trimmed.split('-').map(Number)
  const dt = new Date(Date.UTC(y!, m! - 1, d!))
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m! - 1 ||
    dt.getUTCDate() !== d
  ) {
    throw new ServiceError('VALIDATION_ERROR', `${fieldLabel}に実在しない日付が指定されています。`)
  }
  return trimmed
}

export function parseOptionalDateRangeQuery(query: Record<string, unknown>): {
  dateFrom?: string
  dateTo?: string
} {
  const dateFrom = parseStrictYmdDate(query.dateFrom, '開始日')
  const dateTo = parseStrictYmdDate(query.dateTo, '終了日')
  if (dateFrom && dateTo && dateFrom > dateTo) {
    throw new ServiceError('VALIDATION_ERROR', '開始日は終了日以前の日付を指定してください。')
  }
  return { dateFrom, dateTo }
}

export type SupportedImageMime = 'image/png' | 'image/jpeg' | 'image/webp'

/**
 * バイナリ先頭バイト（Magic Bytes）から PNG / JPEG / WebP を厳密判定する。
 * クライアント申告 MIME Type の偽装を防止する。
 */
export function detectImageMimeFromMagicBytes(bytes: Uint8Array): SupportedImageMime | null {
  // PNG: 89 50 4E 47 0D 0A 1A 0A (8 bytes)
  if (
    bytes.byteLength >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png'
  }

  // JPEG: FF D8 FF (3 bytes)
  if (bytes.byteLength >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg'
  }

  // WebP: RIFF....WEBP (12 bytes)
  if (
    bytes.byteLength >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp'
  }

  return null
}

export type SupportedCustomerDisplayMediaMime = SupportedImageMime | 'video/mp4'
export type CustomerDisplayMediaCategory = 'media' | 'acceptance' | 'suspended'

/**
 * カスタマーディスプレイ用メディアの Magic Bytes 厳密判定。
 * - acceptance / suspended: PNG / JPEG / WebP のみ許可
 * - media: PNG / JPEG / WebP / MP4（ISO BMFF ftyp ボックス）を許可
 */
export function detectCustomerDisplayMediaMimeFromMagicBytes(
  bytes: Uint8Array,
  category: CustomerDisplayMediaCategory,
): SupportedCustomerDisplayMediaMime | null {
  const imageMime = detectImageMimeFromMagicBytes(bytes)
  if (imageMime) return imageMime

  if (category === 'media') {
    // ISO BMFF (MP4): bytes[4..7] == 'ftyp' (0x66 0x74 0x79 0x70) and >= 12 bytes
    if (
      bytes.byteLength >= 12 &&
      bytes[4] === 0x66 &&
      bytes[5] === 0x74 &&
      bytes[6] === 0x79 &&
      bytes[7] === 0x70
    ) {
      return 'video/mp4'
    }
  }

  return null
}

export type SupportedAccountingDocumentMime = SupportedImageMime | 'application/pdf'

/**
 * 証憑ファイル（請求書・領収書）の Magic Bytes 厳密判定。
 * PNG / JPEG / WebP / PDF (%PDF-) のみ許可し、SVG や HTML 等を拒否する。
 */
export function detectAccountingDocumentMimeFromMagicBytes(
  bytes: Uint8Array,
): SupportedAccountingDocumentMime | null {
  const imgMime = detectImageMimeFromMagicBytes(bytes)
  if (imgMime) return imgMime

  // PDF: 25 50 44 46 2D ("%PDF-")
  if (
    bytes.byteLength >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  ) {
    return 'application/pdf'
  }

  return null
}
