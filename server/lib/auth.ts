import { eq } from 'drizzle-orm'
import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { jwt } from 'better-auth/plugins'
import { passkey } from '@better-auth/passkey'
import { oauthProvider } from '@better-auth/oauth-provider'
import { getDb } from '../db'
import * as schema from '../db/schema'
import { validateAuthSecret } from '../services/authConfigPolicy'
import { ALLOWED_POS_SCOPES } from '../services/oauthPolicy'
import { hashOAuthToken } from '../utils/tokenHash'

const appUrl = process.env.BETTER_AUTH_URL || process.env.NUXT_PUBLIC_APP_URL || 'http://localhost:30505'
const rpId = new URL(appUrl).hostname
const authSecret = process.env.BETTER_AUTH_SECRET || ''
const nodeEnv = process.env.NODE_ENV || 'development'

// SEC-10: 本番環境でプレースホルダや 32 文字未満のシークレットを検出したら即座に起動を中断
validateAuthSecret(authSecret, nodeEnv)

export const auth = betterAuth({
  baseURL: appUrl,
  secret: authSecret || 'dev-secret-change-in-production-32chars',
  emailAndPassword: {
    enabled: true,
  },
  database: drizzleAdapter(getDb(), {
    provider: 'pg',
    schema,
  }),
  plugins: [
    jwt(),
    passkey({
      rpID: rpId,
      rpName: 'taruPOS Store Computer',
      origin: appUrl,
    }),
    oauthProvider({
      loginPage: '/login',
      consentPage: '/oauth/consent',
      scopes: [...ALLOWED_POS_SCOPES],
      storeTokens: {
        hash: (token: string) => hashOAuthToken(token),
      },
    }),
  ],
})

let oauthClientSeeded = false

/**
 * SEC-08 / BUG-02: taruPOS ネイティブクライアントを oauth_client テーブルへ冪等に登録する。
 */
export async function ensureTaruposOAuthClient(): Promise<void> {
  if (oauthClientSeeded) return
  const db = getDb()

  const clientValues = {
    name: 'taruPOS 端末',
    tokenEndpointAuthMethod: 'none',
    applicationType: 'native',
    requirePKCE: true,
    redirectUris: [
      'http://127.0.0.1/callback',
      'http://localhost/callback',
      'tarupos://oauth/callback',
    ],
    grantTypes: ['authorization_code', 'refresh_token'],
    responseTypes: ['code'],
    scopes: [...ALLOWED_POS_SCOPES],
  }

  await db
    .insert(schema.oauthClient)
    .values({
      id: 'tarupos-client',
      clientId: 'tarupos-client',
      ...clientValues,
    })
    .onConflictDoUpdate({
      target: schema.oauthClient.clientId,
      set: clientValues,
    })

  oauthClientSeeded = true
}
