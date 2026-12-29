import { eq } from 'drizzle-orm'
import { createDrizzleOnboardingRepository, getDb } from '../../db'
import * as schema from '../../db/schema'
import { auth } from '../../lib/auth'
import { toH3Error } from '../../utils/httpError'

export default defineEventHandler(async (event) => {
  try {
    const session = await auth.api.getSession({ headers: event.headers })
    if (!session?.user) {
      return { cancelled: false }
    }

    const db = getDb()
    const pkRows = await db
      .select({ id: schema.passkey.id })
      .from(schema.passkey)
      .where(eq(schema.passkey.userId, session.user.id))
      .limit(1)

    // パスキー未登録の仮登録ユーザーのみ安全に削除
    if (pkRows.length === 0) {
      const repo = createDrizzleOnboardingRepository()
      await repo.deleteProvisionalUser(session.user.id)
      return { cancelled: true }
    }
    return { cancelled: false }
  } catch (err) {
    throw toH3Error(err)
  }
})
