import { z } from 'zod'

const BASE64URL_REGEX = /^[A-Za-z0-9_-]+$/

export const paymentVaultPutSchema = z.object({
  credentialId: z
    .string()
    .trim()
    .min(1, 'パスキー ID が必要です。')
    .max(512)
    .regex(BASE64URL_REGEX, 'credentialId の形式が不正です。'),
  prfSalt: z
    .string()
    .trim()
    .min(40)
    .max(64)
    .regex(BASE64URL_REGEX, 'prfSalt の形式が不正です。'),
  iv: z
    .string()
    .trim()
    .min(16)
    .max(32)
    .regex(BASE64URL_REGEX, 'iv の形式が不正です。'),
  ciphertext: z
    .string()
    .trim()
    .min(24)
    .max(16_384)
    .regex(BASE64URL_REGEX, 'ciphertext の形式が不正です。'),
  hasStripeApiKey: z.boolean().default(false),
  hasEtherscanApiKey: z.boolean().default(false),
  hasDlSigningKey: z.boolean().default(false),
})
