import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { getDb } from '../../../db/index'
import * as schema from '../../../db/schema'
import {
  allocateNextKeySeqInDb,
  getOrInitDigitalDlSettings,
  syncDigitalDlToCloudflare,
} from '../../../db/digitalDlRepository'
import { parseWithValidation } from '../../../services/validationSchemas'
import { toH3Error } from '../../../utils/httpError'
import { requireAuthUser } from '../../../utils/requireAuth'

const createKeySchema = z.object({
  publicKey: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9_-]{40,64}$/, '公開鍵の形式が不正です（Ed25519 raw Base64URL）。'),
  label: z.string().trim().min(1, 'ラベルを入力してください。').max(100),
})

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const body = parseWithValidation(createKeySchema, (await readBody(event)) ?? {})

    await getOrInitDigitalDlSettings(authUser.userId)
    const keySeq = await allocateNextKeySeqInDb(authUser.userId)
    const db = getDb()

    const [created] = await db
      .insert(schema.digitalDlSigningKeys)
      .values({
        userId: authUser.userId,
        keySeq,
        publicKey: body.publicKey,
        label: body.label,
        status: 'active',
      })
      .returning()

    await db
      .update(schema.digitalDlSettings)
      .set({ activeKeySeq: keySeq, updatedAt: new Date() })
      .where(eq(schema.digitalDlSettings.userId, authUser.userId))

    let syncError: string | null = null
    try {
      await syncDigitalDlToCloudflare(authUser.userId)
    } catch (err) {
      syncError = err instanceof Error ? err.message : 'Workers 同期に失敗しました。'
    }

    return {
      signingKey: {
        id: created!.id,
        keySeq: created!.keySeq,
        publicKey: created!.publicKey,
        label: created!.label,
        status: created!.status,
        createdAt: created!.createdAt.toISOString(),
        revokedAt: null,
      },
      syncError,
    }
  } catch (err) {
    throw toH3Error(err)
  }
})
