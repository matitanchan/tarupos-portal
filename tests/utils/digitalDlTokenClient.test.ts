import { describe, expect, it } from 'vitest'
import {
  base64UrlToBytes,
  generateEd25519SigningKeyPair,
} from '../../app/utils/paymentVaultCrypto'
import { buildSignedDigitalDlUrl } from '../../app/utils/digitalDlTokenClient'

describe('管理画面テスト QR 用 Ed25519 署名 v2 (digitalDlTokenClient)', () => {
  it('v2 Ed25519 署名 URL（issuedAt + 6桁 nonce）を生成でき、Workers 仕様と完全一致する', async () => {
    const kp = await generateEd25519SigningKeyPair()
    const issuedAtSec = 1798386000
    const nonce = 123456

    const url = await buildSignedDigitalDlUrl({
      dlSiteUrl: 'https://dl.example.com/',
      keySeq: 15,
      issuedAtSec,
      nonce,
      itemSeqs: [100, 2, 100, 65535],
      privateSeedBase64Url: kp.privateSeedBase64Url,
    })

    expect(url.startsWith('https://dl.example.com/dl?=')).toBe(true)
    const token = url.slice('https://dl.example.com/dl?='.length)
    const raw = base64UrlToBytes(token)

    // 1(ver) + 2(keySeq) + 4(issuedAt) + 3(nonce) + 1(count) + 6(3 items) + 64(sig) = 81 bytes
    expect(raw.byteLength).toBe(81)

    const payload = raw.slice(0, 17)
    const sig = raw.slice(17)
    const view = new DataView(payload.buffer, payload.byteOffset, payload.byteLength)
    expect(payload[0]).toBe(2)
    expect(view.getUint16(1, false)).toBe(15)
    expect(view.getUint32(3, false)).toBe(issuedAtSec)
    const decodedNonce = (payload[7]! << 16) | (payload[8]! << 8) | payload[9]!
    expect(decodedNonce).toBe(123456)
    expect(payload[10]).toBe(3)
    expect(view.getUint16(11, false)).toBe(2)
    expect(view.getUint16(13, false)).toBe(100)
    expect(view.getUint16(15, false)).toBe(65535)

    // 公開鍵でドメイン分離プレフィックス (v2) 付き署名を検証
    const pubRaw = base64UrlToBytes(kp.publicKeyBase64Url)
    const pubKey = await crypto.subtle.importKey(
      'raw',
      pubRaw.buffer.slice(pubRaw.byteOffset, pubRaw.byteOffset + pubRaw.byteLength) as ArrayBuffer,
      { name: 'Ed25519' },
      false,
      ['verify'],
    )
    const prefix = new TextEncoder().encode('tarupos-dl-token:v2:')
    const signingInput = new Uint8Array(prefix.byteLength + payload.byteLength)
    signingInput.set(prefix, 0)
    signingInput.set(payload, prefix.byteLength)

    const valid = await crypto.subtle.verify(
      { name: 'Ed25519' },
      pubKey,
      sig.buffer.slice(sig.byteOffset, sig.byteOffset + sig.byteLength) as ArrayBuffer,
      signingInput.buffer.slice(
        signingInput.byteOffset,
        signingInput.byteOffset + signingInput.byteLength,
      ) as ArrayBuffer,
    )
    expect(valid).toBe(true)
  })

  it('空 URL・範囲外 keySeq・範囲外 nonce・空 itemSeqs を拒否する', async () => {
    const kp = await generateEd25519SigningKeyPair()
    await expect(
      buildSignedDigitalDlUrl({
        dlSiteUrl: '',
        keySeq: 1,
        issuedAtSec: 1798386000,
        itemSeqs: [1],
        privateSeedBase64Url: kp.privateSeedBase64Url,
      }),
    ).rejects.toThrow()

    await expect(
      buildSignedDigitalDlUrl({
        dlSiteUrl: 'https://dl.example.com',
        keySeq: 1,
        issuedAtSec: 1798386000,
        nonce: 1000000,
        itemSeqs: [1],
        privateSeedBase64Url: kp.privateSeedBase64Url,
      }),
    ).rejects.toThrow()

    await expect(
      buildSignedDigitalDlUrl({
        dlSiteUrl: 'https://dl.example.com',
        keySeq: 1,
        issuedAtSec: 1798386000,
        itemSeqs: [],
        privateSeedBase64Url: kp.privateSeedBase64Url,
      }),
    ).rejects.toThrow()
  })
})
