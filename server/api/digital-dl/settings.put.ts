import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { getDb } from '../../db/index'
import * as schema from '../../db/schema'
import {
  getOrInitDigitalDlSettings,
  syncDigitalDlToCloudflare,
} from '../../db/digitalDlRepository'
import { parseWithValidation } from '../../services/validationSchemas'
import { toH3Error } from '../../utils/httpError'
import { requireAuthUser } from '../../utils/requireAuth'

const optionalHttpsUrl = z
  .string()
  .trim()
  .max(500)
  .refine(
    (v) => {
      if (v === '') return true
      try {
        const u = new URL(v)
        return u.protocol === 'https:' || u.protocol === 'http:'
      } catch {
        return false
      }
    },
    { message: 'URL は http:// または https:// 形式で指定してください。' },
  )

const settingsPutSchema = z.object({
  dlSiteUrl: optionalHttpsUrl.optional(),
  expireDays: z.number().int().min(1).max(3650).optional(),
  maxDownloads: z.number().int().min(1).max(100).optional(),
  workerSyncUrl: optionalHttpsUrl.optional(),
  r2Endpoint: optionalHttpsUrl.optional(),
  r2Bucket: z.string().trim().max(128).optional(),
  r2AccessKeyId: z.string().trim().max(256).optional(),
  r2SecretAccessKey: z.string().trim().max(512).optional(),
})

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const body = parseWithValidation(settingsPutSchema, (await readBody(event)) ?? {})
    const existing = await getOrInitDigitalDlSettings(authUser.userId)
    const db = getDb()

    const [updated] = await db
      .update(schema.digitalDlSettings)
      .set({
        dlSiteUrl: body.dlSiteUrl !== undefined ? body.dlSiteUrl.replace(/\/+$/, '') : existing.dlSiteUrl,
        expireDays: body.expireDays !== undefined ? body.expireDays : existing.expireDays,
        maxDownloads: body.maxDownloads !== undefined ? body.maxDownloads : existing.maxDownloads,
        workerSyncUrl:
          body.workerSyncUrl !== undefined
            ? body.workerSyncUrl.replace(/\/+$/, '')
            : existing.workerSyncUrl,
        r2Endpoint:
          body.r2Endpoint !== undefined ? body.r2Endpoint.replace(/\/+$/, '') : existing.r2Endpoint,
        r2Bucket: body.r2Bucket !== undefined ? body.r2Bucket : existing.r2Bucket,
        r2AccessKeyId:
          body.r2AccessKeyId !== undefined ? body.r2AccessKeyId : existing.r2AccessKeyId,
        r2SecretAccessKey:
          body.r2SecretAccessKey !== undefined && body.r2SecretAccessKey !== ''
            ? body.r2SecretAccessKey
            : existing.r2SecretAccessKey,
        updatedAt: new Date(),
      })
      .where(eq(schema.digitalDlSettings.userId, authUser.userId))
      .returning()

    let syncError: string | null = null
    try {
      await syncDigitalDlToCloudflare(authUser.userId)
    } catch (err) {
      syncError = err instanceof Error ? err.message : 'Workers 同期に失敗しました。'
    }

    return {
      settings: {
        dlSiteUrl: updated!.dlSiteUrl,
        expireDays: updated!.expireDays,
        maxDownloads: updated!.maxDownloads,
        activeKeySeq: updated!.activeKeySeq,
        workerSyncUrl: updated!.workerSyncUrl,
        hasWorkerSyncSecret: Boolean(updated!.workerSyncSecret),
        r2Endpoint: updated!.r2Endpoint,
        r2Bucket: updated!.r2Bucket,
        r2AccessKeyId: updated!.r2AccessKeyId,
        hasR2SecretAccessKey: Boolean(updated!.r2SecretAccessKey),
        lastSyncedAt: updated!.lastSyncedAt ? updated!.lastSyncedAt.toISOString() : null,
      },
      syncError,
    }
  } catch (err) {
    throw toH3Error(err)
  }
})
