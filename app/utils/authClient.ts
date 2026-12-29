import { createAuthClient } from 'better-auth/vue'
import { passkeyClient } from '@better-auth/passkey/client'

export function createPortalAuthClient(baseURL?: string) {
  return createAuthClient({
    baseURL:
      baseURL ??
      (typeof window !== 'undefined' ? window.location.origin : 'http://localhost:30505'),
    plugins: [passkeyClient()],
  })
}
