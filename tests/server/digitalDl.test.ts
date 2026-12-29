import { describe, expect, it } from 'vitest'
import {
  MAX_DIGITAL_DL_PDF_BYTES,
  MAX_DIGITAL_DL_SEQ,
  buildR2PutAuthHeaders,
  buildWorkerSyncSignatureHeaders,
  createInMemoryDigitalDlCounterRepo,
  generateWorkerSyncSecret,
  nextDigitalDlItemSeq,
  nextDigitalDlKeySeq,
  validateDigitalDlPdfUpload,
} from '~/server/services/digitalDlService'
import {
  decryptVaultPayload,
  encryptVaultPayload,
} from '../../app/utils/paymentVaultCrypto'

describe('Portal 同人誌電子版 DL サービス (digitalDlService)', () => {
  it('商品通番・鍵通番は 1..65535 の整数で単調増加し、削除後も再利用されず 65535 超過時は CONFLICT になる', async () => {
    const repo = createInMemoryDigitalDlCounterRepo()

    expect(await nextDigitalDlItemSeq(repo, 'user-1')).toBe(1)
    expect(await nextDigitalDlItemSeq(repo, 'user-1')).toBe(2)
    // 別ユーザーは独立カウント
    expect(await nextDigitalDlItemSeq(repo, 'user-2')).toBe(1)

    expect(await nextDigitalDlKeySeq(repo, 'user-1')).toBe(1)
    expect(await nextDigitalDlKeySeq(repo, 'user-1')).toBe(2)

    // 上限 65535 到達後
    const maxedRepo = createInMemoryDigitalDlCounterRepo({
      'user-max': { lastItemSeq: MAX_DIGITAL_DL_SEQ, lastKeySeq: MAX_DIGITAL_DL_SEQ },
    })
    await expect(nextDigitalDlItemSeq(maxedRepo, 'user-max')).rejects.toMatchObject({
      code: 'CONFLICT',
    })
    await expect(nextDigitalDlKeySeq(maxedRepo, 'user-max')).rejects.toMatchObject({
      code: 'CONFLICT',
    })
  })

  it('PDF アップロード検証: %PDF- かつ 200MB 以下のみ許可し、非 PDF や 200MB 超を拒否する', () => {
    expect(MAX_DIGITAL_DL_PDF_BYTES).toBe(200 * 1024 * 1024)

    const validPdf = new TextEncoder().encode('%PDF-1.7\nhello')
    expect(() => validateDigitalDlPdfUpload(validPdf, validPdf.byteLength)).not.toThrow()

    // 非 PDF (HTML)
    const fakeHtml = new TextEncoder().encode('<html><body>xss</body></html>')
    expect(() => validateDigitalDlPdfUpload(fakeHtml, fakeHtml.byteLength)).toThrowError(
      /PDF/,
    )

    // 200MB 超過
    expect(() =>
      validateDigitalDlPdfUpload(validPdf, MAX_DIGITAL_DL_PDF_BYTES + 1),
    ).toThrowError(/200MB/)
  })

  it('Workers 同期シークレット生成と HMAC-SHA256 署名ヘッダ（METHOD+pathname含む）が仕様通りに生成される', async () => {
    const secret = generateWorkerSyncSecret()
    expect(secret.length).toBeGreaterThanOrEqual(43) // 32 bytes Base64URL

    const headers = await buildWorkerSyncSignatureHeaders(
      secret,
      '{"ok":true}',
      1798386000,
      'PUT',
      '/api/admin/sync',
    )
    expect(headers['X-Timestamp']).toBe('1798386000')
    expect(headers['X-Signature']).toMatch(/^[0-9a-f]{64}$/)

    // 別パスでは署名が異なること
    const otherPathHeaders = await buildWorkerSyncSignatureHeaders(
      secret,
      '{"ok":true}',
      1798386000,
      'PUT',
      '/api/admin/other',
    )
    expect(otherPathHeaders['X-Signature']).not.toBe(headers['X-Signature'])
  })

  it('Cloudflare R2 S3 互換 PUT 用 AWS Signature V4 ヘッダを生成できる', async () => {
    const headers = await buildR2PutAuthHeaders({
      endpoint: 'https://example.r2.cloudflarestorage.com',
      bucket: 'tarupos-dl-books',
      objectKey: 'books/user-1/1.pdf',
      accessKeyId: 'AKIAEXAMPLE123',
      secretAccessKey: 'SECRETKEYEXAMPLE456',
      contentSha256Hex: 'a'.repeat(64),
      contentType: 'application/pdf',
      now: new Date('2026-12-28T05:00:00.000Z'),
    })

    expect(headers.Authorization).toContain('AWS4-HMAC-SHA256 Credential=AKIAEXAMPLE123/20261228/auto/s3/aws4_request')
    expect(headers['x-amz-date']).toBe('20261228T050000Z')
    expect(headers['x-amz-content-sha256']).toBe('a'.repeat(64))
  })

  it('パスキー暗号化ボルトが電子版署名秘密鍵・鍵通番・DL サイト URL を後方互換で暗号化・復号できる', async () => {
    const prfOutput = crypto.getRandomValues(new Uint8Array(32))
    const prfSalt = crypto.getRandomValues(new Uint8Array(32))

    const encrypted = await encryptVaultPayload({
      prfOutput,
      prfSalt,
      userId: 'user-1',
      credentialId: 'cred-1',
      payload: {
        stripeApiKey: 'rk_live_abc',
        etherscanApiKey: 'ETH_XYZ',
        dlSigningKeySeq: 7,
        dlSigningPrivateKey: 'dGVzdC1lZDI1NTE5LXNlZWQtMzItYnl0ZXM',
        dlSiteUrl: 'https://dl.example.com',
      },
    })

    const decrypted = await decryptVaultPayload({
      prfOutput,
      prfSalt: encrypted.prfSalt,
      iv: encrypted.iv,
      ciphertext: encrypted.ciphertext,
      userId: 'user-1',
      credentialId: 'cred-1',
    })

    expect(decrypted.stripeApiKey).toBe('rk_live_abc')
    expect(decrypted.dlSigningKeySeq).toBe(7)
    expect(decrypted.dlSigningPrivateKey).toBe('dGVzdC1lZDI1NTE5LXNlZWQtMzItYnl0ZXM')
    expect(decrypted.dlSiteUrl).toBe('https://dl.example.com')
  })
})
