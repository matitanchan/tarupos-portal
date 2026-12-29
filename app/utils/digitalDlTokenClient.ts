import { base64UrlToBytes, bytesToBase64Url } from './paymentVaultCrypto'

const TOKEN_VERSION = 2
const MIN_SEQ = 1
const MAX_SEQ = 65535
const MIN_NONCE = 0
const MAX_NONCE = 999999
const DOMAIN_PREFIX = new TextEncoder().encode('tarupos-dl-token:v2:')
const ED25519_PKCS8_PREFIX = new Uint8Array([
  0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06,
  0x03, 0x2b, 0x65, 0x70, 0x04, 0x22, 0x04, 0x20,
])

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
}

function concatBytes(a: Uint8Array, b: Uint8Array): Uint8Array {
  const out = new Uint8Array(a.byteLength + b.byteLength)
  out.set(a, 0)
  out.set(b, a.byteLength)
  return out
}

function generateSixDigitNonce(): number {
  const buf = new Uint32Array(1)
  crypto.getRandomValues(buf)
  return buf[0]! % 1000000
}

/**
 * ブラウザ内（Web Crypto API）で taruPOS / Cloudflare Workers 完全互換の
 * v2 Ed25519 署名付き電子版 DL URL (`<dlSiteUrl>/dl?=<token>`) を生成する。
 */
export async function buildSignedDigitalDlUrl(params: {
  dlSiteUrl: string
  keySeq: number
  issuedAtSec?: number
  nonce?: number
  itemSeqs: number[]
  privateSeedBase64Url: string
}): Promise<string> {
  const baseUrl = params.dlSiteUrl.trim().replace(/\/+$/, '')
  if (!baseUrl) {
    throw new Error('公開 DL サイト URL が未設定です。')
  }
  if (!Number.isInteger(params.keySeq) || params.keySeq < MIN_SEQ || params.keySeq > MAX_SEQ) {
    throw new Error('署名鍵の通番 (keySeq) が範囲外です。')
  }

  const nonce = params.nonce ?? generateSixDigitNonce()
  if (!Number.isInteger(nonce) || nonce < MIN_NONCE || nonce > MAX_NONCE) {
    throw new Error('nonce は 0〜999999 の 6 桁整数で指定してください。')
  }

  const uniqueSorted = Array.from(new Set(params.itemSeqs)).sort((a, b) => a - b)
  if (uniqueSorted.length === 0 || uniqueSorted.length > 255) {
    throw new Error('対象商品を 1 件以上選択してください。')
  }
  for (const seq of uniqueSorted) {
    if (!Number.isInteger(seq) || seq < MIN_SEQ || seq > MAX_SEQ) {
      throw new Error('商品通番 (itemSeq) が範囲外です。')
    }
  }

  const issuedAtSec = params.issuedAtSec ?? Math.floor(Date.now() / 1000)
  if (!Number.isInteger(issuedAtSec) || issuedAtSec < 0 || issuedAtSec > 0xffffffff) {
    throw new Error('issuedAtSec が不正です。')
  }

  const seed = base64UrlToBytes(params.privateSeedBase64Url)
  if (seed.byteLength !== 32) {
    throw new Error('Ed25519 秘密鍵シードは 32 バイトである必要があります。')
  }

  // v2 layout: ver(1B) + keySeq(2B) + issuedAt(4B) + nonce(3B uint24 BE) + count(1B) + itemSeqs(2*N)
  const payload = new Uint8Array(1 + 2 + 4 + 3 + 1 + uniqueSorted.length * 2)
  const view = new DataView(payload.buffer)
  payload[0] = TOKEN_VERSION
  view.setUint16(1, params.keySeq, false)
  view.setUint32(3, issuedAtSec, false)
  payload[7] = (nonce >> 16) & 0xff
  payload[8] = (nonce >> 8) & 0xff
  payload[9] = nonce & 0xff
  payload[10] = uniqueSorted.length
  for (let i = 0; i < uniqueSorted.length; i++) {
    view.setUint16(11 + i * 2, uniqueSorted[i]!, false)
  }

  const pkcs8 = concatBytes(ED25519_PKCS8_PREFIX, seed)
  const privateKey = await crypto.subtle.importKey(
    'pkcs8',
    toArrayBuffer(pkcs8),
    { name: 'Ed25519' },
    false,
    ['sign'],
  )

  const signingInput = concatBytes(DOMAIN_PREFIX, payload)
  const sigBuf = await crypto.subtle.sign(
    { name: 'Ed25519' },
    privateKey,
    toArrayBuffer(signingInput),
  )
  const token = bytesToBase64Url(concatBytes(payload, new Uint8Array(sigBuf)))
  return `${baseUrl}/dl?=${token}`
}
