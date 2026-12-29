import { and, eq } from 'drizzle-orm'
import { getDb } from '../../db/index'
import { passkey, paymentKeyVaults } from '../../db/schema'
import { ServiceError } from '../../services/errors'
import { paymentVaultPutSchema } from '../../services/paymentVaultSchema'
import { parseWithValidation } from '../../services/validationSchemas'
import { toH3Error } from '../../utils/httpError'
import { requireAuthUser } from '../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const validated = parseWithValidation(paymentVaultPutSchema, (await readBody(event)) ?? {})

    const db = getDb()
    // OWASP A01: 指定されたパスキーが呼び出し元ユーザー本人の所有物であることを検証
    const [ownedPasskey] = await db
      .select({ id: passkey.id })
      .from(passkey)
      .where(
        and(
          eq(passkey.userId, authUser.userId),
          eq(passkey.credentialID, validated.credentialId),
        ),
      )
      .limit(1)
    if (!ownedPasskey) {
      throw new ServiceError('FORBIDDEN', '指定されたパスキーはこのアカウントに紐づいていません。')
    }

    const [existing] = await db
      .select({ version: paymentKeyVaults.version })
      .from(paymentKeyVaults)
      .where(eq(paymentKeyVaults.userId, authUser.userId))
      .limit(1)
    const nextVersion = existing ? existing.version + 1 : 1
    const now = new Date()

    const [saved] = await db
      .insert(paymentKeyVaults)
      .values({
        userId: authUser.userId,
        credentialId: validated.credentialId,
        prfSalt: validated.prfSalt,
        iv: validated.iv,
        ciphertext: validated.ciphertext,
        hasStripeApiKey: validated.hasStripeApiKey,
        hasEtherscanApiKey: validated.hasEtherscanApiKey,
        hasDlSigningKey: validated.hasDlSigningKey,
        version: nextVersion,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: paymentKeyVaults.userId,
        set: {
          credentialId: validated.credentialId,
          prfSalt: validated.prfSalt,
          iv: validated.iv,
          ciphertext: validated.ciphertext,
          hasStripeApiKey: validated.hasStripeApiKey,
          hasEtherscanApiKey: validated.hasEtherscanApiKey,
          hasDlSigningKey: validated.hasDlSigningKey,
          version: nextVersion,
          updatedAt: now,
        },
      })
      .returning()

    return {
      vault: {
        configured: true,
        credentialId: saved!.credentialId,
        hasStripeApiKey: saved!.hasStripeApiKey,
        hasEtherscanApiKey: saved!.hasEtherscanApiKey,
        hasDlSigningKey: saved!.hasDlSigningKey,
        version: saved!.version,
        updatedAt: saved!.updatedAt.toISOString(),
      },
    }
  } catch (err) {
    throw toH3Error(err)
  }
})
