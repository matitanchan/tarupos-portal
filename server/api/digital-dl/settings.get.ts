import { asc, eq } from 'drizzle-orm'
import { getDb } from '../../db/index'
import * as schema from '../../db/schema'
import { getOrInitDigitalDlSettings } from '../../db/digitalDlRepository'
import { toH3Error } from '../../utils/httpError'
import { requireAuthUser } from '../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const db = getDb()
    const [settings, keys] = await Promise.all([
      getOrInitDigitalDlSettings(authUser.userId),
      db
        .select()
        .from(schema.digitalDlSigningKeys)
        .where(eq(schema.digitalDlSigningKeys.userId, authUser.userId))
        .orderBy(asc(schema.digitalDlSigningKeys.keySeq)),
    ])

    return {
      settings: {
        dlSiteUrl: settings.dlSiteUrl,
        expireDays: settings.expireDays,
        maxDownloads: settings.maxDownloads,
        activeKeySeq: settings.activeKeySeq,
        workerSyncUrl: settings.workerSyncUrl,
        hasWorkerSyncSecret: Boolean(settings.workerSyncSecret),
        r2Endpoint: settings.r2Endpoint,
        r2Bucket: settings.r2Bucket,
        r2AccessKeyId: settings.r2AccessKeyId,
        hasR2SecretAccessKey: Boolean(settings.r2SecretAccessKey),
        lastSyncedAt: settings.lastSyncedAt ? settings.lastSyncedAt.toISOString() : null,
      },
      signingKeys: keys.map(k => ({
        id: k.id,
        keySeq: k.keySeq,
        publicKey: k.publicKey,
        label: k.label,
        status: k.status,
        createdAt: k.createdAt.toISOString(),
        revokedAt: k.revokedAt ? k.revokedAt.toISOString() : null,
      })),
    }
  } catch (err) {
    throw toH3Error(err)
  }
})
