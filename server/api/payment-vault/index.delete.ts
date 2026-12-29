import { eq } from 'drizzle-orm'
import { getDb } from '../../db/index'
import { paymentKeyVaults } from '../../db/schema'
import { toH3Error } from '../../utils/httpError'
import { requireAuthUser } from '../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const db = getDb()
    await db.delete(paymentKeyVaults).where(eq(paymentKeyVaults.userId, authUser.userId))
    return { ok: true }
  } catch (err) {
    throw toH3Error(err)
  }
})
