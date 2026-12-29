import { eq } from 'drizzle-orm'
import { getDb } from '../../db'
import * as schema from '../../db/schema'
import { MAX_ADMIN_PASSKEYS } from '../../services/passkeyMetaService'
import { toH3Error } from '../../utils/httpError'
import { requireAuthUser } from '../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const db = getDb()
    const rows = await db
      .select({
        passkeyId: schema.passkeyMeta.passkeyId,
        role: schema.passkeyMeta.role,
        label: schema.passkeyMeta.label,
        createdAt: schema.passkeyMeta.createdAt,
      })
      .from(schema.passkeyMeta)
      .where(eq(schema.passkeyMeta.userId, authUser.userId))
    const adminCount = rows.filter(r => r.role === 'admin').length
    return {
      passkeys: rows,
      adminCount,
      maxAdminPasskeys: MAX_ADMIN_PASSKEYS,
    }
  } catch (err) {
    throw toH3Error(err)
  }
})
