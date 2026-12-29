import { eq } from 'drizzle-orm'
import { createDrizzleOnboardingRepository, getDb } from '../../db'
import * as schema from '../../db/schema'
import { auth } from '../../lib/auth'
import { ServiceError } from '../../services/errors'
import {
  completeOnboardingRegistration,
  resolveOwnedPasskeyForOnboarding,
} from '../../services/onboardingService'
import { toH3Error } from '../../utils/httpError'

export default defineEventHandler(async (event) => {
  try {
    const session = await auth.api.getSession({ headers: event.headers })
    if (!session?.user) {
      throw new ServiceError('UNAUTHORIZED', '仮登録セッションが見つかりません。')
    }

    const body = await readBody<{ passkeyId?: string }>(event)
    const db = getDb()
    const pkRows = await db
      .select({ id: schema.passkey.id })
      .from(schema.passkey)
      .where(eq(schema.passkey.userId, session.user.id))

    // SEC-06: クライアント入力の passkeyId を信用せず、本人所有の passkey レコードと照合する
    const resolvedPasskeyId = resolveOwnedPasskeyForOnboarding({
      requestedPasskeyId: body?.passkeyId,
      ownedPasskeyIds: pkRows.map(r => r.id),
    })

    const repo = createDrizzleOnboardingRepository()
    const completed = await completeOnboardingRegistration(repo, {
      userId: session.user.id,
      passkeyId: resolvedPasskeyId,
      hasRegisteredPasskeyInDb: pkRows.length > 0,
    })

    // 本登録を完了した現在のセッションへ管理者ロールを紐づける
    await db
      .insert(schema.sessionPasskeyRoles)
      .values({
        sessionId: session.session.id,
        passkeyId: resolvedPasskeyId,
        role: 'admin',
      })
      .onConflictDoUpdate({
        target: schema.sessionPasskeyRoles.sessionId,
        set: { passkeyId: resolvedPasskeyId, role: 'admin' },
      })

    return {
      status: 'completed',
      ...completed,
    }
  } catch (err) {
    throw toH3Error(err)
  }
})
