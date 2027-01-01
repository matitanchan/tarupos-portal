const jstDateTimeFormatter = new Intl.DateTimeFormat('ja-JP', {
  timeZone: 'Asia/Tokyo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

const jstDateFormatter = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Tokyo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

export function formatJstDateTime(iso: string | null | undefined): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return jstDateTimeFormatter.format(date)
}

export function getTodayJstDate(now: Date = new Date()): string {
  return jstDateFormatter.format(now)
}

export type PeriodPreset = 'all' | 'thisYear' | 'lastYear' | 'custom'

export interface PeriodDateRange {
  dateFrom: string
  dateTo: string
}

export function resolvePeriodDateRange(
  preset: PeriodPreset,
  customDateFrom: string = '',
  customDateTo: string = '',
  now: Date = new Date(),
): PeriodDateRange {
  if (preset === 'all') {
    return { dateFrom: '', dateTo: '' }
  }
  if (preset === 'custom') {
    return {
      dateFrom: customDateFrom.trim(),
      dateTo: customDateTo.trim(),
    }
  }
  const today = getTodayJstDate(now)
  const currentYear = Number(today.slice(0, 4))
  const targetYear = preset === 'thisYear' ? currentYear : currentYear - 1
  return {
    dateFrom: `${targetYear}-01-01`,
    dateTo: `${targetYear}-12-31`,
  }
}
