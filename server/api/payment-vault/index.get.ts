import { eq } from 'drizzle-orm'
import { getDb } from '../../db/index'
import { digitalDlSettings, passkey, paymentKeyVaults } from '../../db/schema'
import { toH3Error } from '../../utils/httpError'
import { requireAuthUser } from '../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const db = getDb()
    const [vaultRows, passkeyRows, dlSettingsRows] = await Promise.all([
      db
        .select()
        .from(paymentKeyVaults)
        .where(eq(paymentKeyVaults.userId, authUser.userId))
        .limit(1),
      db
        .select({
          id: passkey.id,
          name: passkey.name,
          credentialId: passkey.credentialID,
          deviceType: passkey.deviceType,
          createdAt: passkey.createdAt,
        })
        .from(passkey)
        .where(eq(passkey.userId, authUser.userId)),
      db
        .select({ dlSiteUrl: digitalDlSettings.dlSiteUrl })
        .from(digitalDlSettings)
        .where(eq(digitalDlSettings.userId, authUser.userId))
        .limit(1),
    ])

    const reqUrl = getRequestURL(event)
    const rpId = process.env.PASSKEY_RP_ID || reqUrl.hostname
    const vault = vaultRows[0]
    const dlSiteUrl = dlSettingsRows[0]?.dlSiteUrl?.trim() || ''

    return {
      userId: authUser.userId,
      rpId,
      dlSiteUrl,
      passkeys: passkeyRows.map(p => ({
        id: p.id,
        name: p.name || 'パスキー',
        credentialId: p.credentialId,
        deviceType: p.deviceType,
        createdAt: p.createdAt?.toISOString() ?? null,
      })),
      vault: vault
        ? {
            configured: true,
            credentialId: vault.credentialId,
            prfSalt: vault.prfSalt,
            iv: vault.iv,
            ciphertext: vault.ciphertext,
            hasStripeApiKey: vault.hasStripeApiKey,
            hasEtherscanApiKey: vault.hasEtherscanApiKey,
            hasDlSigningKey: vault.hasDlSigningKey,
            version: vault.version,
            updatedAt: vault.updatedAt.toISOString(),
          }
        : {
            configured: false,
            credentialId: null,
            prfSalt: null,
            iv: null,
            ciphertext: null,
            hasStripeApiKey: false,
            hasEtherscanApiKey: false,
            hasDlSigningKey: false,
            version: 0,
            updatedAt: null,
          },
    }
  } catch (err) {
    throw toH3Error(err)
  }
})
