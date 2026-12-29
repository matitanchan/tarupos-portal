import { eq } from 'drizzle-orm'
import { getDb } from '../../db/index'
import * as schema from '../../db/schema'
import { getOrInitDigitalDlSettings } from '../../db/digitalDlRepository'
import { generateWorkerSyncSecret } from '../../services/digitalDlService'
import { toH3Error } from '../../utils/httpError'
import { requireAuthUser } from '../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    await getOrInitDigitalDlSettings(authUser.userId)

    const secret = generateWorkerSyncSecret()
    const db = getDb()
    await db
      .update(schema.digitalDlSettings)
      .set({
        workerSyncSecret: secret,
        updatedAt: new Date(),
      })
      .where(eq(schema.digitalDlSettings.userId, authUser.userId))

    // 生成直後のこの 1 回のみ平文返却（Cloudflare Workers の SYNC_API_SECRET へ設定する用）
    return {
      workerSyncSecret: secret,
    }
  } catch (err) {
    throw toH3Error(err)
  }
})
