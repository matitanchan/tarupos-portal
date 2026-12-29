import type { PersistedTransactionRecord } from './transactionSyncService'

export type InspectionDisplayType = 'open' | 'check' | 'settlement' | 'deposit' | 'withdrawal'

export interface InspectionRecordDto {
  transactionId: string
  displayType: InspectionDisplayType
  rawType: string
  status: string
  createdAt: string
  registerId: string
  employeeId: string
  eventId: string | null
  amount: number
  expectedAmount: number | null
  actualAmount: number | null
  discrepancy: number | null
  reason: string | null
  message: string | null
}

export interface InspectionSummaryDto {
  totalCount: number
  checkSettlementCount: number
  discrepancyCount: number
  netDiscrepancy: number
  cashMovementCount: number
}

const INSPECTION_RAW_TYPES = new Set(['check', 'settlement', 'deposit', 'withdrawal', 'open'])

function safeParseJsonObject(raw: string | null | undefined): Record<string, unknown> {
  if (!raw || typeof raw !== 'string') return {}
  try {
    const parsed = JSON.parse(raw)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>
    }
    return {}
  } catch {
    return {}
  }
}

function asFiniteNumber(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return Math.trunc(val)
  return null
}

function asNonEmptyString(val: unknown): string | null {
  if (typeof val === 'string' && val.trim().length > 0) return val.trim()
  return null
}

export function parseInspectionTransaction(tx: PersistedTransactionRecord): InspectionRecordDto {
  const info = safeParseJsonObject(tx.additionalInfo)
  const reason = asNonEmptyString(info.reason)
  const message = asNonEmptyString(info.message)

  let displayType: InspectionDisplayType
  if (tx.type === 'deposit' && reason === 'open') {
    displayType = 'open'
  } else if (
    tx.type === 'check' ||
    tx.type === 'settlement' ||
    tx.type === 'deposit' ||
    tx.type === 'withdrawal' ||
    tx.type === 'open'
  ) {
    displayType = tx.type
  } else {
    displayType = 'check'
  }

  const isCheckOrSettlement = displayType === 'check' || displayType === 'settlement'
  const expectedAmount = isCheckOrSettlement
    ? (asFiniteNumber(info.expectedAmount) ?? tx.subtotalAmount)
    : null
  const actualAmount = isCheckOrSettlement
    ? (asFiniteNumber(info.actualAmount) ?? tx.totalAmount)
    : null
  const discrepancy =
    isCheckOrSettlement && expectedAmount !== null && actualAmount !== null
      ? (asFiniteNumber(info.discrepancy) ?? actualAmount - expectedAmount)
      : null

  return {
    transactionId: tx.transactionId,
    displayType,
    rawType: tx.type,
    status: tx.status,
    createdAt: tx.createdAt,
    registerId: tx.registerId,
    employeeId: tx.employeeId,
    eventId: tx.eventId,
    amount: tx.totalAmount,
    expectedAmount,
    actualAmount,
    discrepancy,
    reason,
    message,
  }
}

export function extractInspectionRecords(
  records: PersistedTransactionRecord[],
  displayTypeFilter?: string,
): InspectionRecordDto[] {
  return records
    .filter(tx => INSPECTION_RAW_TYPES.has(tx.type))
    .map(parseInspectionTransaction)
    .filter(rec => !displayTypeFilter || displayTypeFilter === 'all' || rec.displayType === displayTypeFilter)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

export function summarizeInspections(records: InspectionRecordDto[]): InspectionSummaryDto {
  let checkSettlementCount = 0
  let discrepancyCount = 0
  let netDiscrepancy = 0
  let cashMovementCount = 0

  for (const r of records) {
    if (r.displayType === 'check' || r.displayType === 'settlement') {
      checkSettlementCount += 1
      if (r.discrepancy !== null && r.discrepancy !== 0) {
        discrepancyCount += 1
        netDiscrepancy += r.discrepancy
      }
    } else {
      cashMovementCount += 1
    }
  }

  return {
    totalCount: records.length,
    checkSettlementCount,
    discrepancyCount,
    netDiscrepancy,
    cashMovementCount,
  }
}
