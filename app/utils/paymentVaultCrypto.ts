export interface PaymentVaultSecretsPayload {
  stripeApiKey: string
  etherscanApiKey: string
  dlSigningKeySeq?: number | null
  dlSigningPrivateKey?: string
  dlSiteUrl?: string
}

/**
 * ブラウザ内（Web Crypto API）で Ed25519 署名鍵ペアを生成し、
 * raw 32B 公開鍵と 32B 秘密鍵シード（Base64URL）を返す。
 */
export async function generateEd25519SigningKeyPair(): Promise<{
  publicKeyBase64Url: string
  privateSeedBase64Url: string
}> {
  const kp = (await crypto.subtle.generateKey({ name: 'Ed25519' }, true, [
    'sign',
    'verify',
  ])) as CryptoKeyPair
  const pubRaw = new Uint8Array((await crypto.subtle.exportKey('raw', kp.publicKey)) as ArrayBuffer)
  const pkcs8 = new Uint8Array((await crypto.subtle.exportKey('pkcs8', kp.privateKey)) as ArrayBuffer)
  const seed = pkcs8.slice(pkcs8.length - 32)
  return {
    publicKeyBase64Url: bytesToBase64Url(pubRaw),
    privateSeedBase64Url: bytesToBase64Url(seed),
  }
}

export interface EncryptedVaultBlob {
  prfSalt: string
  iv: string
  ciphertext: string
}

export interface VaultHandoffEnvelope {
  state: string
  webPubKey: string
  iv: string
  ciphertext: string
}

const VAULT_HKDF_SALT = new TextEncoder().encode('tarupos-vault-hkdf-salt-v1')
const VAULT_HKDF_INFO = new TextEncoder().encode('tarupos-payment-vault-v1')
const HANDOFF_HKDF_INFO = new TextEncoder().encode('tarupos-vault-handoff-v1')

export function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]!)
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function base64UrlToBytes(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4)
  const binary = atob(padded)
  const out = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i)
  }
  return out
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
}

export function buildVaultAad(userId: string, credentialId: string, prfSaltBase64Url: string): Uint8Array {
  return new TextEncoder().encode(`tarupos-vault:v1:${userId}:${credentialId}:${prfSaltBase64Url}`)
}

async function deriveVaultAesKey(prfOutput: Uint8Array, usage: 'encrypt' | 'decrypt'): Promise<CryptoKey> {
  const hkdfKey = await crypto.subtle.importKey('raw', toArrayBuffer(prfOutput), 'HKDF', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: toArrayBuffer(VAULT_HKDF_SALT),
      info: toArrayBuffer(VAULT_HKDF_INFO),
    },
    hkdfKey,
    { name: 'AES-GCM', length: 256 },
    false, // extractable: false
    [usage],
  )
}

export async function encryptVaultPayload(params: {
  prfOutput: Uint8Array
  prfSalt: Uint8Array
  userId: string
  credentialId: string
  payload: PaymentVaultSecretsPayload
}): Promise<EncryptedVaultBlob> {
  const prfSaltB64 = bytesToBase64Url(params.prfSalt)
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const key = await deriveVaultAesKey(params.prfOutput, 'encrypt')
  const aad = buildVaultAad(params.userId, params.credentialId, prfSaltB64)
  const plaintext = new TextEncoder().encode(JSON.stringify(params.payload))

  const cipherBuf = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv), additionalData: toArrayBuffer(aad) },
    key,
    toArrayBuffer(plaintext),
  )

  return {
    prfSalt: prfSaltB64,
    iv: bytesToBase64Url(iv),
    ciphertext: bytesToBase64Url(new Uint8Array(cipherBuf)),
  }
}

export async function decryptVaultPayload(params: {
  prfOutput: Uint8Array
  prfSalt: string
  iv: string
  ciphertext: string
  userId: string
  credentialId: string
}): Promise<PaymentVaultSecretsPayload> {
  const key = await deriveVaultAesKey(params.prfOutput, 'decrypt')
  const aad = buildVaultAad(params.userId, params.credentialId, params.prfSalt)
  const iv = base64UrlToBytes(params.iv)
  const ciphertext = base64UrlToBytes(params.ciphertext)

  const plainBuf = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv), additionalData: toArrayBuffer(aad) },
    key,
    toArrayBuffer(ciphertext),
  )
  const parsed = JSON.parse(new TextDecoder().decode(plainBuf)) as Partial<PaymentVaultSecretsPayload>
  return {
    stripeApiKey: typeof parsed.stripeApiKey === 'string' ? parsed.stripeApiKey : '',
    etherscanApiKey: typeof parsed.etherscanApiKey === 'string' ? parsed.etherscanApiKey : '',
    dlSigningKeySeq:
      typeof parsed.dlSigningKeySeq === 'number' && Number.isInteger(parsed.dlSigningKeySeq)
        ? parsed.dlSigningKeySeq
        : null,
    dlSigningPrivateKey:
      typeof parsed.dlSigningPrivateKey === 'string' ? parsed.dlSigningPrivateKey : '',
    dlSiteUrl: typeof parsed.dlSiteUrl === 'string' ? parsed.dlSiteUrl : '',
  }
}

/**
 * SAS 6桁確認コード (XXX-XXX):
 * uint32_be(SHA-256(posPubKeyRaw65 || ":" || state)[0..3]) % 1_000_000
 */
export async function computeHandoffSasCode(
  posPubKeyRaw: Uint8Array,
  state: string,
): Promise<string> {
  const suffix = new TextEncoder().encode(`:${state}`)
  const combined = new Uint8Array(posPubKeyRaw.byteLength + suffix.byteLength)
  combined.set(posPubKeyRaw, 0)
  combined.set(suffix, posPubKeyRaw.byteLength)

  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', toArrayBuffer(combined)))
  const view = new DataView(digest.buffer, digest.byteOffset, digest.byteLength)
  const num = view.getUint32(0, false) % 1_000_000
  const padded = String(num).padStart(6, '0')
  return `${padded.slice(0, 3)}-${padded.slice(3)}`
}

export async function encryptHandoffPayload(params: {
  posPubKeyRaw: Uint8Array
  state: string
  payload: PaymentVaultSecretsPayload
}): Promise<VaultHandoffEnvelope> {
  if (params.posPubKeyRaw.byteLength !== 65 || params.posPubKeyRaw[0] !== 0x04) {
    throw new Error('POS 公開鍵の形式が不正です。')
  }

  const posPubKey = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(params.posPubKeyRaw),
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    [],
  )
  const webKeyPair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits'],
  )
  const webPubRaw = new Uint8Array(await crypto.subtle.exportKey('raw', webKeyPair.publicKey))
  const sharedBits = await crypto.subtle.deriveBits(
    { name: 'ECDH', public: posPubKey },
    webKeyPair.privateKey,
    256,
  )

  const hkdfKey = await crypto.subtle.importKey('raw', sharedBits, 'HKDF', false, ['deriveKey'])
  const handoffKey = await crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: toArrayBuffer(new TextEncoder().encode(params.state)),
      info: toArrayBuffer(HANDOFF_HKDF_INFO),
    },
    hkdfKey,
    { name: 'AES-GCM', length: 256 },
    false, // extractable: false
    ['encrypt'],
  )

  const iv = crypto.getRandomValues(new Uint8Array(12))
  const aad = new TextEncoder().encode(`tarupos-handoff:v1:${params.state}`)
  const plaintext = new TextEncoder().encode(JSON.stringify(params.payload))

  const cipherBuf = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv), additionalData: toArrayBuffer(aad) },
    handoffKey,
    toArrayBuffer(plaintext),
  )

  return {
    state: params.state,
    webPubKey: bytesToBase64Url(webPubRaw),
    iv: bytesToBase64Url(iv),
    ciphertext: bytesToBase64Url(new Uint8Array(cipherBuf)),
  }
}

export function isAllowedVaultHandoffRedirect(redirectUrl: string): boolean {
  if (redirectUrl === 'tarupos://vault/callback') return true
  const match = /^http:\/\/127\.0\.0\.1:(\d{5})\/vault-callback$/.exec(redirectUrl)
  if (!match) return false
  const port = Number(match[1])
  return Number.isInteger(port) && port >= 49152 && port <= 65535
}

/**
 * WebAuthn PRF 拡張を評価して 32 bytes の PRF 出力を取得する（ブラウザ専用）。
 */
export async function evaluatePasskeyPrf(params: {
  rpId: string
  credentialId: string
  prfSalt: Uint8Array
}): Promise<Uint8Array> {
  if (typeof navigator === 'undefined' || !navigator.credentials?.get) {
    throw new Error('このブラウザは WebAuthn / パスキーに対応していません。')
  }
  const challenge = crypto.getRandomValues(new Uint8Array(32))
  const credIdBytes = base64UrlToBytes(params.credentialId)

  const assertion = (await navigator.credentials.get({
    publicKey: {
      challenge: toArrayBuffer(challenge),
      rpId: params.rpId,
      allowCredentials: [{ id: toArrayBuffer(credIdBytes), type: 'public-key' }],
      userVerification: 'required',
      timeout: 60_000,
      extensions: {
        prf: {
          eval: {
            first: toArrayBuffer(params.prfSalt),
          },
        },
      } as AuthenticationExtensionsClientInputs,
    },
  })) as PublicKeyCredential | null

  if (!assertion) {
    throw new Error('パスキー認証がキャンセルされました。')
  }

  const ext = assertion.getClientExtensionResults() as {
    prf?: { results?: { first?: ArrayBuffer } }
  }
  const first = ext?.prf?.results?.first
  if (!first || first.byteLength < 32) {
    throw new Error(
      'このパスキーまたはブラウザは PRF 暗号拡張に対応していません。Chrome / Edge / Safari 18+ や PRF 対応パスキーをご利用ください。',
    )
  }
  return new Uint8Array(first)
}
