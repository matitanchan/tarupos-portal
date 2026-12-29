import { randomBytes } from 'node:crypto'
import { eq, lt } from 'drizzle-orm'
import { createDrizzleOnboardingRepository, getDb } from '../../db'
import * as schema from '../../db/schema'
import { auth } from '../../lib/auth'
import { ServiceError } from '../../services/errors'
import { validateOnboardingInput } from '../../services/onboardingService'
import { toH3Error } from '../../utils/httpError'

async function cleanupExpiredProvisionalUsers() {
  const db = getDb()
  const expiredRows = await db
    .select({ userId: schema.pendingRegistrations.userId })
    .from(schema.pendingRegistrations)
    .where(lt(schema.pendingRegistrations.expiresAt, new Date()))

  for (const row of expiredRows) {
    const pkRows = await db
      .select({ id: schema.passkey.id })
      .from(schema.passkey)
      .where(eq(schema.passkey.userId, row.userId))
      .limit(1)
    if (pkRows.length === 0) {
      await db.delete(schema.users).where(eq(schema.users.id, row.userId))
    } else {
      await db
        .delete(schema.pendingRegistrations)
        .where(eq(schema.pendingRegistrations.userId, row.userId))
    }
  }
}

export default defineEventHandler(async (event) => {
  try {
    const body = await readBody<{
      circleName?: string
      email?: string
      adminName?: string
    }>(event)

    const validated = validateOnboardingInput({
      circleName: body?.circleName ?? '',
      email: body?.email ?? '',
      adminName: body?.adminName ?? '',
    })

    // SEC-06: 期限切れの仮登録ユーザーを定期的にクリーンアップ
    await cleanupExpiredProvisionalUsers()

    const onboardingRepo = createDrizzleOnboardingRepository()
    const existing = await onboardingRepo.findUserByEmail(validated.email)
    if (existing) {
      if (existing.passkeyRegistered) {
        throw new ServiceError('CONFLICT', 'このメールアドレスはすでに本登録されています。')
      }
      // 仮登録（パスキー未登録）のまま放置されていた場合はクリーンアップしてやり直す
      await onboardingRepo.deleteProvisionalUser(existing.id)
    }

    // Better Auth 経由で仮ユーザー作成＋パスキー登録用セッション Cookie を発行
    const signUpResponse = await auth.api.signUpEmail({
      body: {
        email: validated.email,
        name: validated.adminName,
        password: randomBytes(32).toString('hex'),
      },
      headers: event.headers,
      asResponse: true,
    })

    if (!signUpResponse.ok) {
      const errText = await signUpResponse.text()
      if (signUpResponse.status === 422 || errText.includes('already exists')) {
        throw new ServiceError('CONFLICT', 'このメールアドレスはすでに登録されています。')
      }
      throw new ServiceError('VALIDATION_ERROR', `仮登録に失敗しました: ${errText}`)
    }

    const setCookies =
      typeof signUpResponse.headers.getSetCookie === 'function'
        ? signUpResponse.headers.getSetCookie()
        : [signUpResponse.headers.get('set-cookie')].filter((v): v is string => Boolean(v))

    for (const cookie of setCookies) {
      appendResponseHeader(event, 'set-cookie', cookie)
    }

    const signUpData = (await signUpResponse.json()) as {
      user: { id: string; email: string; name: string; createdAt?: string }
    }

    const expiresAt = new Date(Date.now() + 15 * 60 * 1000)
    await getDb().insert(schema.pendingRegistrations).values({
      userId: signUpData.user.id,
      circleName: validated.circleName,
      email: validated.email,
      adminName: validated.adminName,
      expiresAt,
    })

    setResponseStatus(event, 201)
    return {
      status: 'pending_passkey',
      user: {
        id: signUpData.user.id,
        email: signUpData.user.email,
        name: signUpData.user.name,
        passkeyRegistered: false,
        createdAt: signUpData.user.createdAt ?? new Date().toISOString(),
      },
      pendingCircleName: validated.circleName,
    }
  } catch (err) {
    throw toH3Error(err)
  }
})
