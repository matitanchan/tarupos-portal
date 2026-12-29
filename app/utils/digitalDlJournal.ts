export interface DigitalDlIssuedBook {
  seq: number
  name: string
}

export interface DigitalDlTokenEntry {
  issuedAt: number
  nonce: string
}

export interface DigitalDlJournalInfo {
  keySeq: number | null
  issuedAt: number
  nonce: string
  books: DigitalDlIssuedBook[]
  entries: DigitalDlTokenEntry[]
}

function decodeBase64UrlToBytes(input: string): Uint8Array {
  const base64 = input.replace(/-/g, '+').replace(/_/g, '/')
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4)
  const binary = atob(padded)
  const out = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i)
  }
  return out
}

function decodeV2Url(url: string): DigitalDlJournalInfo | null {
  const markerIdx = url.indexOf('/dl?=')
  if (markerIdx < 0) return null
  const tokenPart = url.slice(markerIdx + 5).split('&')[0]?.trim() || ''
  if (!tokenPart) return null
  try {
    const bytes = decodeBase64UrlToBytes(tokenPart)
    // v2 header = 11 bytes, at least 1 item = 2 bytes, Ed25519 signature = 64 bytes
    if (bytes.length < 11 + 2 + 64) return null
    if (bytes[0] !== 2) return null
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    const keySeq = view.getUint16(1, false)
    const issuedAt = view.getUint32(3, false)
    const nonceInt = (bytes[7]! << 16) | (bytes[8]! << 8) | bytes[9]!
    const count = bytes[10]!
    if (count < 1 || bytes.length !== 11 + count * 2 + 64) return null
    const books: DigitalDlIssuedBook[] = []
    for (let i = 0; i < count; i++) {
      const seq = view.getUint16(11 + i * 2, false)
      books.push({ seq, name: '' })
    }
    books.sort((a, b) => a.seq - b.seq)
    const nonceStr = String(nonceInt).padStart(6, '0')
    return {
      keySeq,
      issuedAt,
      nonce: nonceStr,
      books,
      entries: [{ issuedAt, nonce: nonceStr }],
    }
  } catch {
    return null
  }
}

export function formatDigitalDlSeq(seq: number): string {
  return `#${String(seq).padStart(4, '0')}`
}

export function parseDigitalDlJournalInfo(
  additionalInfo?: string | null,
): DigitalDlJournalInfo | null {
  if (!additionalInfo || !additionalInfo.trim()) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(additionalInfo)
  } catch {
    return null
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
  const map = parsed as Record<string, unknown>

  // 1. 構造化メタデータ digitalDl を優先
  const rawMeta = map.digitalDl
  if (rawMeta && typeof rawMeta === 'object' && !Array.isArray(rawMeta)) {
    const meta = rawMeta as Record<string, unknown>
    const entries: DigitalDlTokenEntry[] = []
    if (Array.isArray(meta.entries)) {
      for (const rawEntry of meta.entries) {
        if (rawEntry && typeof rawEntry === 'object' && !Array.isArray(rawEntry)) {
          const e = rawEntry as Record<string, unknown>
          const entryIssuedAt =
            typeof e.issuedAt === 'number'
              ? Math.trunc(e.issuedAt)
              : Number.parseInt(String(e.issuedAt ?? ''), 10)
          if (Number.isFinite(entryIssuedAt) && e.nonce != null) {
            const entryNonceStr =
              typeof e.nonce === 'number'
                ? String(Math.trunc(e.nonce)).padStart(6, '0')
                : String(e.nonce).trim().padStart(6, '0')
            entries.push({ issuedAt: entryIssuedAt, nonce: entryNonceStr })
          }
        }
      }
    }

    const topIssuedAt =
      typeof meta.issuedAt === 'number'
        ? Math.trunc(meta.issuedAt)
        : Number.parseInt(String(meta.issuedAt ?? ''), 10)
    const hasTopIssuedAt = Number.isFinite(topIssuedAt)
    const topNonceStr =
      meta.nonce != null
        ? typeof meta.nonce === 'number'
          ? String(Math.trunc(meta.nonce)).padStart(6, '0')
          : String(meta.nonce).trim().padStart(6, '0')
        : null

    if (entries.length === 0 && hasTopIssuedAt && topNonceStr !== null) {
      entries.push({ issuedAt: topIssuedAt, nonce: topNonceStr })
    }

    if (entries.length > 0) {
      const resolvedIssuedAt = hasTopIssuedAt ? topIssuedAt : entries[0]!.issuedAt
      const resolvedNonce = topNonceStr ?? entries[0]!.nonce
      const books: DigitalDlIssuedBook[] = []
      if (Array.isArray(meta.books)) {
        for (const entry of meta.books) {
          if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
            const b = entry as Record<string, unknown>
            const seq =
              typeof b.seq === 'number'
                ? Math.trunc(b.seq)
                : Number.parseInt(String(b.seq ?? ''), 10)
            if (Number.isFinite(seq) && seq >= 1 && seq <= 65535) {
              books.push({
                seq,
                name: typeof b.name === 'string' ? b.name : '',
              })
            }
          }
        }
      }
      books.sort((a, b) => a.seq - b.seq)
      const keySeq =
        typeof meta.keySeq === 'number'
          ? Math.trunc(meta.keySeq)
          : Number.isFinite(Number.parseInt(String(meta.keySeq ?? ''), 10))
            ? Number.parseInt(String(meta.keySeq), 10)
            : null
      return {
        keySeq,
        issuedAt: resolvedIssuedAt,
        nonce: resolvedNonce,
        books,
        entries,
      }
    }
  }

  // 2. 旧データフォールバック: digitalDlUrl (v2) をデコード
  if (typeof map.digitalDlUrl === 'string' && map.digitalDlUrl.trim()) {
    return decodeV2Url(map.digitalDlUrl.trim())
  }
  return null
}
