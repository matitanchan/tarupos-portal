import { describe, expect, it } from 'vitest'
import { parseDigitalDlJournalInfo } from '../../app/utils/digitalDlJournal'
import { posTransactionSyncSchema } from '../../server/services/posTransactionSchema'

function makeSampleV2Url(params: {
  keySeq: number
  issuedAt: number
  nonce: number
  itemSeqs: number[]
}): string {
  const payload = new Uint8Array(1 + 2 + 4 + 3 + 1 + params.itemSeqs.length * 2)
  const view = new DataView(payload.buffer)
  payload[0] = 2
  view.setUint16(1, params.keySeq, false)
  view.setUint32(3, params.issuedAt, false)
  payload[7] = (params.nonce >>> 16) & 0xff
  payload[8] = (params.nonce >>> 8) & 0xff
  payload[9] = params.nonce & 0xff
  payload[10] = params.itemSeqs.length
  params.itemSeqs.forEach((seq, idx) => {
    view.setUint16(11 + idx * 2, seq, false)
  })
  const full = new Uint8Array(payload.length + 64)
  full.set(payload, 0)
  const b64 = Buffer.from(full).toString('base64url')
  return `https://dl.example.test/dl?=${b64}`
}

describe('parseDigitalDlJournalInfo', () => {
  it('digitalDl メタデータから発行書籍名・通番・Unixタイムスタンプ・6桁ランダム番号を復元する', () => {
    const raw = JSON.stringify({
      digitalDlUrl: 'https://dl.example.test/dl?=dummy',
      digitalDl: {
        keySeq: 1,
        issuedAt: 1766912345,
        nonce: '042819',
        books: [
          { seq: 5, name: '既刊総集編' },
          { seq: 1, name: 'C109 新刊' },
        ],
      },
    })

    const info = parseDigitalDlJournalInfo(raw)
    expect(info).not.toBeNull()
    expect(info!.issuedAt).toBe(1766912345)
    expect(info!.nonce).toBe('042819')
    expect(info!.books).toEqual([
      { seq: 1, name: 'C109 新刊' },
      { seq: 5, name: '既刊総集編' },
    ])
  })

  it('digitalDl メタデータが無い旧データでも digitalDlUrl (v2) から復元できる', () => {
    const url = makeSampleV2Url({
      keySeq: 3,
      issuedAt: 1766912345,
      nonce: 705,
      itemSeqs: [3, 12],
    })
    const info = parseDigitalDlJournalInfo(JSON.stringify({ digitalDlUrl: url }))
    expect(info).not.toBeNull()
    expect(info!.issuedAt).toBe(1766912345)
    expect(info!.nonce).toBe('000705')
    expect(info!.books.map(b => b.seq)).toEqual([3, 12])
  })

  it('未発行・不正な additionalInfo は null を返す', () => {
    expect(parseDigitalDlJournalInfo(null)).toBeNull()
    expect(parseDigitalDlJournalInfo(undefined)).toBeNull()
    expect(parseDigitalDlJournalInfo('')).toBeNull()
    expect(parseDigitalDlJournalInfo('{}')).toBeNull()
    expect(parseDigitalDlJournalInfo('not-json')).toBeNull()
  })

  it('複数枚 entries (3 枚 / 100 枚) を復元し、単数・旧データも 1 要素配列の entries として統一返却する', () => {
    // 3 枚の複数発行メタデータ
    const multi3Raw = JSON.stringify({
      subType: 'digital_dl_standalone',
      copies: 3,
      digitalDl: {
        keySeq: 1,
        issuedAt: 1798458463,
        nonce: '853724',
        books: [
          { seq: 5, name: '既刊総集編' },
          { seq: 1, name: 'C109 新刊' },
        ],
        entries: [
          { issuedAt: 1798458463, nonce: '853724' },
          { issuedAt: 1798458463, nonce: '192044' },
          { issuedAt: 1798458464, nonce: '000007' },
        ],
      },
    })
    const multi3 = parseDigitalDlJournalInfo(multi3Raw)
    expect(multi3).not.toBeNull()
    expect(multi3!.books).toEqual([
      { seq: 1, name: 'C109 新刊' },
      { seq: 5, name: '既刊総集編' },
    ])
    expect(multi3!.entries).toEqual([
      { issuedAt: 1798458463, nonce: '853724' },
      { issuedAt: 1798458463, nonce: '192044' },
      { issuedAt: 1798458464, nonce: '000007' },
    ])

    // 100 枚の複数発行メタデータ
    const entries100 = Array.from({ length: 100 }, (_, i) => ({
      issuedAt: 1798458463,
      nonce: String(i + 1).padStart(6, '0'),
    }))
    const multi100Raw = JSON.stringify({
      subType: 'digital_dl_standalone',
      copies: 100,
      digitalDl: {
        keySeq: 1,
        issuedAt: 1798458463,
        nonce: '000001',
        books: [{ seq: 1, name: 'C109 新刊' }],
        entries: entries100,
      },
    })
    const multi100 = parseDigitalDlJournalInfo(multi100Raw)
    expect(multi100).not.toBeNull()
    expect(multi100!.entries).toHaveLength(100)
    expect(multi100!.entries[0]).toEqual({ issuedAt: 1798458463, nonce: '000001' })
    expect(multi100!.entries[99]).toEqual({ issuedAt: 1798458463, nonce: '000100' })

    // 単数データも 1 要素配列の entries として統一返却
    const singleRaw = JSON.stringify({
      digitalDl: {
        keySeq: 1,
        issuedAt: 1766912345,
        nonce: '042819',
        books: [{ seq: 1, name: 'C109 新刊' }],
      },
    })
    const single = parseDigitalDlJournalInfo(singleRaw)
    expect(single).not.toBeNull()
    expect(single!.entries).toEqual([{ issuedAt: 1766912345, nonce: '042819' }])

    // 旧 digitalDlUrl (v2) のみのデータも 1 要素配列の entries として統一返却
    const legacyUrl = makeSampleV2Url({
      keySeq: 3,
      issuedAt: 1766912345,
      nonce: 705,
      itemSeqs: [3],
    })
    const legacy = parseDigitalDlJournalInfo(JSON.stringify({ digitalDlUrl: legacyUrl }))
    expect(legacy).not.toBeNull()
    expect(legacy!.entries).toEqual([{ issuedAt: 1766912345, nonce: '000705' }])
  })

  it('posTransactionSyncSchema は type: other（100 枚分の電子版発行メタデータ入り）を受理する', () => {
    const entries100 = Array.from({ length: 100 }, (_, i) => ({
      issuedAt: 1798458463,
      nonce: String(i + 1).padStart(6, '0'),
    }))
    const additionalInfo = JSON.stringify({
      subType: 'digital_dl_standalone',
      copies: 100,
      digitalDl: {
        keySeq: 1,
        issuedAt: 1798458463,
        nonce: '000001',
        books: [
          { seq: 1, name: 'C109 新刊' },
          { seq: 5, name: '既刊総集編' },
        ],
        entries: entries100,
      },
    })

    const result = posTransactionSyncSchema.safeParse({
      storeId: '550e8400-e29b-41d4-a716-446655440000',
      transactions: [
        {
          transactionId: '550e8400-e29b-41d4-a716-446655440001',
          type: 'other',
          status: 'completed',
          createdAt: '2026-12-28T13:45:00.000Z',
          registerId: '1',
          employeeId: 'emp-1',
          totalAmount: 0,
          subtotalAmount: 0,
          taxAmount: 0,
          taxInfo: '[]',
          additionalInfo,
          items: [],
          payments: [],
        },
      ],
    })

    expect(result.success).toBe(true)
  })
})
