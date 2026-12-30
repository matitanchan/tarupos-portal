import { and, asc, eq, isNull } from 'drizzle-orm'
import { getDb } from './index'
import { commonSettings, taxRates } from './schema'
import { ServiceError } from '../services/errors'

export interface TaxRateDto {
  id: string
  name: string
  taxRate: number
  symbol: string
  isDefault: boolean
  version: number
  updatedAt: string
}

export interface CommonSettingsDto {
  autoLogoutValue: string
  selfCheckoutUnlockPattern: string
  discordWebhookStaffCall: string | null
  discordWebhookError: string | null
  discordWebhookTransaction: string | null
  discordWebhookInspection: string | null
  discordWebhookOther: string | null
  discordNotifyReceiptDsl: boolean
  paymentServerEndpoint: string | null
  digitalDlExpireDays?: number
  digitalDlMaxDownloads?: number
  version: number
  updatedAt: string
}

export const DEFAULT_COMMON_SETTINGS: Omit<CommonSettingsDto, 'updatedAt'> = {
  autoLogoutValue: '0',
  selfCheckoutUnlockPattern: 'LRL',
  discordWebhookStaffCall: null,
  discordWebhookError: null,
  discordWebhookTransaction: null,
  discordWebhookInspection: null,
  discordWebhookOther: null,
  discordNotifyReceiptDsl: false,
  paymentServerEndpoint: null,
  version: 1,
}

export function resolvePaymentServerEndpointForUpsert(params: {
  existingValue: string | null
  incomingValue: string | null | undefined
  preserveIfNull: boolean
}): string | null {
  if (params.incomingValue === undefined) {
    return params.existingValue
  }
  if (params.incomingValue === null) {
    return params.preserveIfNull ? params.existingValue : null
  }
  return params.incomingValue
}

export async function listActiveTaxRatesForUser(userId: string): Promise<TaxRateDto[]> {
  const db = getDb()
  const rows = await db
    .select()
    .from(taxRates)
    .where(and(eq(taxRates.userId, userId), isNull(taxRates.deletedAt)))
    .orderBy(asc(taxRates.createdAt))
  return rows.map(r => ({
    id: r.id,
    name: r.name,
    taxRate: r.taxRate,
    symbol: r.symbol,
    isDefault: r.isDefault,
    version: r.version,
    updatedAt: r.updatedAt.toISOString(),
  }))
}

export async function createTaxRateForUser(
  userId: string,
  input: { name: string; taxRate: number; symbol: string; isDefault?: boolean },
): Promise<TaxRateDto> {
  const db = getDb()
  const existing = await listActiveTaxRatesForUser(userId)
  if (existing.length >= 50) {
    throw new ServiceError('VALIDATION_ERROR', '税率マスタの上限（50 件）に達しています。')
  }
  const [inserted] = await db
    .insert(taxRates)
    .values({
      userId,
      name: input.name,
      taxRate: input.taxRate,
      symbol: input.symbol,
      isDefault: input.isDefault ?? false,
    })
    .returning()
  return {
    id: inserted!.id,
    name: inserted!.name,
    taxRate: inserted!.taxRate,
    symbol: inserted!.symbol,
    isDefault: inserted!.isDefault,
    version: inserted!.version,
    updatedAt: inserted!.updatedAt.toISOString(),
  }
}

export async function updateTaxRateForUser(
  userId: string,
  taxId: string,
  input: { name?: string; taxRate?: number; symbol?: string; isDefault?: boolean },
): Promise<TaxRateDto> {
  const db = getDb()
  const [existing] = await db
    .select()
    .from(taxRates)
    .where(and(eq(taxRates.id, taxId), eq(taxRates.userId, userId), isNull(taxRates.deletedAt)))
    .limit(1)
  if (!existing) {
    throw new ServiceError('NOT_FOUND', '対象の税率が見つかりません。')
  }
  const [updated] = await db
    .update(taxRates)
    .set({
      name: input.name ?? existing.name,
      taxRate: input.taxRate ?? existing.taxRate,
      symbol: input.symbol ?? existing.symbol,
      isDefault: input.isDefault ?? existing.isDefault,
      version: existing.version + 1,
      updatedAt: new Date(),
    })
    .where(eq(taxRates.id, taxId))
    .returning()
  return {
    id: updated!.id,
    name: updated!.name,
    taxRate: updated!.taxRate,
    symbol: updated!.symbol,
    isDefault: updated!.isDefault,
    version: updated!.version,
    updatedAt: updated!.updatedAt.toISOString(),
  }
}

export async function softDeleteTaxRateForUser(userId: string, taxId: string): Promise<void> {
  const db = getDb()
  const [existing] = await db
    .select()
    .from(taxRates)
    .where(and(eq(taxRates.id, taxId), eq(taxRates.userId, userId), isNull(taxRates.deletedAt)))
    .limit(1)
  if (!existing) {
    throw new ServiceError('NOT_FOUND', '対象の税率が見つかりません。')
  }
  await db
    .update(taxRates)
    .set({ deletedAt: new Date(), updatedAt: new Date(), version: existing.version + 1 })
    .where(eq(taxRates.id, taxId))
}

export async function replaceTaxRatesFromPosPush(
  userId: string,
  incoming: Array<{ id: string; name: string; taxRate: number; symbol: string; isDefault: boolean }>,
): Promise<void> {
  if (incoming.length === 0) return
  const db = getDb()
  const now = new Date()
  const existing = await listActiveTaxRatesForUser(userId)
  const incomingIds = new Set(incoming.map(t => t.id))

  for (const old of existing) {
    if (!incomingIds.has(old.id)) {
      await db
        .update(taxRates)
        .set({ deletedAt: now, updatedAt: now, version: old.version + 1 })
        .where(and(eq(taxRates.id, old.id), eq(taxRates.userId, userId)))
    }
  }

  for (const item of incoming) {
    await db
      .insert(taxRates)
      .values({
        id: item.id,
        userId,
        name: item.name,
        taxRate: item.taxRate,
        symbol: item.symbol,
        isDefault: item.isDefault,
        version: 1,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      })
      .onConflictDoUpdate({
        target: taxRates.id,
        set: {
          name: item.name,
          taxRate: item.taxRate,
          symbol: item.symbol,
          isDefault: item.isDefault,
          updatedAt: now,
          deletedAt: null,
        },
      })
  }
}

export async function getCommonSettingsForUser(userId: string): Promise<CommonSettingsDto> {
  const db = getDb()
  const [row] = await db
    .select()
    .from(commonSettings)
    .where(eq(commonSettings.userId, userId))
    .limit(1)
  if (!row) {
    return {
      ...DEFAULT_COMMON_SETTINGS,
      updatedAt: new Date().toISOString(),
    }
  }
  return {
    autoLogoutValue: row.autoLogoutValue,
    selfCheckoutUnlockPattern: row.selfCheckoutUnlockPattern,
    discordWebhookStaffCall: row.discordWebhookStaffCall,
    discordWebhookError: row.discordWebhookError,
    discordWebhookTransaction: row.discordWebhookTransaction,
    discordWebhookInspection: row.discordWebhookInspection,
    discordWebhookOther: row.discordWebhookOther,
    discordNotifyReceiptDsl: row.discordNotifyReceiptDsl,
    paymentServerEndpoint: row.paymentServerEndpoint ?? null,
    version: row.version,
    updatedAt: row.updatedAt.toISOString(),
  }
}

export async function upsertCommonSettingsForUser(
  userId: string,
  input: {
    autoLogoutValue: string
    selfCheckoutUnlockPattern: string
    discordWebhookStaffCall: string | null
    discordWebhookError: string | null
    discordWebhookTransaction: string | null
    discordWebhookInspection: string | null
    discordWebhookOther: string | null
    discordNotifyReceiptDsl: boolean
    paymentServerEndpoint?: string | null
  },
  options?: {
    preservePaymentServerEndpointIfNull?: boolean
  },
): Promise<CommonSettingsDto> {
  const db = getDb()
  const now = new Date()
  const [existing] = await db
    .select()
    .from(commonSettings)
    .where(eq(commonSettings.userId, userId))
    .limit(1)
  const nextVersion = existing ? existing.version + 1 : 1
  const nextPaymentServerEndpoint = resolvePaymentServerEndpointForUpsert({
    existingValue: existing?.paymentServerEndpoint ?? null,
    incomingValue: input.paymentServerEndpoint,
    preserveIfNull: options?.preservePaymentServerEndpointIfNull ?? false,
  })

  const [saved] = await db
    .insert(commonSettings)
    .values({
      userId,
      autoLogoutValue: input.autoLogoutValue,
      selfCheckoutUnlockPattern: input.selfCheckoutUnlockPattern,
      discordWebhookStaffCall: input.discordWebhookStaffCall,
      discordWebhookError: input.discordWebhookError,
      discordWebhookTransaction: input.discordWebhookTransaction,
      discordWebhookInspection: input.discordWebhookInspection,
      discordWebhookOther: input.discordWebhookOther,
      discordNotifyReceiptDsl: input.discordNotifyReceiptDsl,
      paymentServerEndpoint: nextPaymentServerEndpoint,
      version: nextVersion,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: commonSettings.userId,
      set: {
        autoLogoutValue: input.autoLogoutValue,
        selfCheckoutUnlockPattern: input.selfCheckoutUnlockPattern,
        discordWebhookStaffCall: input.discordWebhookStaffCall,
        discordWebhookError: input.discordWebhookError,
        discordWebhookTransaction: input.discordWebhookTransaction,
        discordWebhookInspection: input.discordWebhookInspection,
        discordWebhookOther: input.discordWebhookOther,
        discordNotifyReceiptDsl: input.discordNotifyReceiptDsl,
        paymentServerEndpoint: nextPaymentServerEndpoint,
        version: nextVersion,
        updatedAt: now,
      },
    })
    .returning()

  return {
    autoLogoutValue: saved!.autoLogoutValue,
    selfCheckoutUnlockPattern: saved!.selfCheckoutUnlockPattern,
    discordWebhookStaffCall: saved!.discordWebhookStaffCall,
    discordWebhookError: saved!.discordWebhookError,
    discordWebhookTransaction: saved!.discordWebhookTransaction,
    discordWebhookInspection: saved!.discordWebhookInspection,
    discordWebhookOther: saved!.discordWebhookOther,
    discordNotifyReceiptDsl: saved!.discordNotifyReceiptDsl,
    paymentServerEndpoint: saved!.paymentServerEndpoint ?? null,
    version: saved!.version,
    updatedAt: saved!.updatedAt.toISOString(),
  }
}
