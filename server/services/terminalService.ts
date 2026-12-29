import { randomUUID } from 'node:crypto'
import { ServiceError } from './errors'

export const MAX_TERMINALS_PER_USER = 50

export interface PosTerminalRecord {
  id: string
  userId: string
  deviceUid: string
  registerId: number
  terminalName: string | null
  currentStoreId: string | null
  currentEventId: string | null
  lastSyncedAt: string | null
  createdAt: string
  updatedAt: string
  deletedAt: string | null
}

export interface RegisterTerminalInput {
  userId: string
  deviceUid: string
  terminalName?: string | null
}

export interface TerminalRepository {
  findByUserAndDeviceUid(userId: string, deviceUid: string): Promise<PosTerminalRecord | null>
  allocateNextRegisterId(userId: string): Promise<number>
  insertTerminal(record: PosTerminalRecord): Promise<PosTerminalRecord>
  updateTerminal(record: PosTerminalRecord): Promise<PosTerminalRecord>
  listActiveByUser(userId: string): Promise<PosTerminalRecord[]>
  softDelete(id: string, userId: string): Promise<void>
}

export function createInMemoryTerminalRepository(): TerminalRepository {
  const terminals = new Map<string, PosTerminalRecord>()
  const counters = new Map<string, number>()

  return {
    async findByUserAndDeviceUid(userId, deviceUid) {
      for (const term of terminals.values()) {
        if (term.userId === userId && term.deviceUid === deviceUid) {
          return { ...term }
        }
      }
      return null
    },
    async allocateNextRegisterId(userId) {
      const next = (counters.get(userId) ?? 0) + 1
      counters.set(userId, next)
      return next
    },
    async insertTerminal(record) {
      terminals.set(record.id, { ...record })
      return { ...record }
    },
    async updateTerminal(record) {
      terminals.set(record.id, { ...record })
      return { ...record }
    },
    async listActiveByUser(userId) {
      return [...terminals.values()]
        .filter(t => t.userId === userId && t.deletedAt === null)
        .sort((a, b) => a.registerId - b.registerId)
        .map(t => ({ ...t }))
    },
    async softDelete(id, userId) {
      const target = terminals.get(id)
      if (!target || target.userId !== userId) {
        throw new ServiceError('NOT_FOUND', '端末が見つかりません。')
      }
      target.deletedAt = new Date().toISOString()
      target.updatedAt = target.deletedAt
    },
  }
}

export async function registerTerminalForUser(
  repo: TerminalRepository,
  input: RegisterTerminalInput,
): Promise<PosTerminalRecord> {
  const userId = input.userId.trim()
  const deviceUid = input.deviceUid.trim()
  if (!userId || !deviceUid) {
    throw new ServiceError('VALIDATION_ERROR', 'userId と deviceUid は必須です。')
  }

  const now = new Date().toISOString()
  const existing = await repo.findByUserAndDeviceUid(userId, deviceUid)
  if (existing) {
    const updated: PosTerminalRecord = {
      ...existing,
      terminalName: input.terminalName?.trim() || existing.terminalName,
      lastSyncedAt: now,
      updatedAt: now,
      deletedAt: null,
    }
    return repo.updateTerminal(updated)
  }

  const activeTerminals = await repo.listActiveByUser(userId)
  if (activeTerminals.length >= MAX_TERMINALS_PER_USER) {
    throw new ServiceError(
      'VALIDATION_ERROR',
      `1 アカウントあたり登録できる POS 端末の上限（${MAX_TERMINALS_PER_USER} 台）に達しています。`,
    )
  }

  const registerId = await repo.allocateNextRegisterId(userId)
  const created: PosTerminalRecord = {
    id: randomUUID(),
    userId,
    deviceUid,
    registerId,
    terminalName: input.terminalName?.trim() || `レジ${registerId}`,
    currentStoreId: null,
    currentEventId: null,
    lastSyncedAt: now,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  }
  return repo.insertTerminal(created)
}

export interface TerminalContextLookup {
  findActiveStoreByIdAndUser(
    storeId: string,
    userId: string,
  ): Promise<{ id: string; userId: string } | null>
  findActiveEventByIdAndUser(
    eventId: string,
    userId: string,
  ): Promise<{ id: string; userId: string; storeId: string } | null>
}

export async function validateTerminalContextOwnership(
  lookup: TerminalContextLookup,
  params: {
    userId: string
    currentStoreId?: string | null
    currentEventId?: string | null
  },
): Promise<void> {
  const storeId = params.currentStoreId ?? null
  const eventId = params.currentEventId ?? null

  if (storeId !== null) {
    const ownedStore = await lookup.findActiveStoreByIdAndUser(storeId, params.userId)
    if (!ownedStore) {
      throw new ServiceError('NOT_FOUND', '指定された店舗が見つかりません。')
    }
  }

  if (eventId !== null) {
    const ownedEvent = await lookup.findActiveEventByIdAndUser(eventId, params.userId)
    if (!ownedEvent) {
      throw new ServiceError('NOT_FOUND', '指定されたイベントが見つかりません。')
    }
    if (storeId !== null && ownedEvent.storeId !== storeId) {
      throw new ServiceError('VALIDATION_ERROR', '指定されたイベントは選択中の店舗に属していません。')
    }
  }
}
