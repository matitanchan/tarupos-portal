import { ServiceError } from './errors'
import type { PasskeyRole } from './passkeyPolicy'

export const MAX_ADMIN_PASSKEYS = 10

export interface PasskeyMetaRecord {
  passkeyId: string
  userId: string
  role: PasskeyRole
  label: string
}

export interface PasskeyMetaRepository {
  findPasskeyByIdAndUser(passkeyId: string, userId: string): Promise<{ id: string; userId: string } | null>
  countAdminPasskeys(userId: string): Promise<number>
  upsertMeta(record: PasskeyMetaRecord): Promise<void>
  findMetaByPasskeyId(passkeyId: string): Promise<PasskeyMetaRecord | null>
}

export function createInMemoryPasskeyMetaRepository(
  initialPasskeys: Array<{ id: string; userId: string }> = [],
  initialMetas: PasskeyMetaRecord[] = [],
): PasskeyMetaRepository {
  const passkeys = new Map(initialPasskeys.map(p => [p.id, { ...p }]))
  const metas = new Map(initialMetas.map(m => [m.passkeyId, { ...m }]))

  return {
    async findPasskeyByIdAndUser(passkeyId, userId) {
      const found = passkeys.get(passkeyId)
      if (!found || found.userId !== userId) {
        return null
      }
      return { ...found }
    },
    async countAdminPasskeys(userId) {
      let count = 0
      for (const meta of metas.values()) {
        if (meta.userId === userId && meta.role === 'admin') {
          count += 1
        }
      }
      return count
    },
    async upsertMeta(record) {
      const existing = metas.get(record.passkeyId)
      if (existing && existing.userId !== record.userId) {
        throw new ServiceError('FORBIDDEN', '他ユーザーのパスキーメタデータは更新できません。')
      }
      metas.set(record.passkeyId, { ...record })
    },
    async findMetaByPasskeyId(passkeyId) {
      const found = metas.get(passkeyId)
      return found ? { ...found } : null
    },
  }
}

export async function upsertOwnedPasskeyMeta(
  repo: PasskeyMetaRepository,
  input: {
    userId: string
    passkeyId?: string
    role?: string
    label?: string
  },
): Promise<{ passkeyId: string; role: PasskeyRole; label: string }> {
  const passkeyId = input.passkeyId?.trim()
  if (!passkeyId) {
    throw new ServiceError('VALIDATION_ERROR', 'passkeyId は必須です。')
  }

  const ownedPasskey = await repo.findPasskeyByIdAndUser(passkeyId, input.userId)
  if (!ownedPasskey) {
    throw new ServiceError('NOT_FOUND', '対象のパスキーが見つかりません。')
  }

  const role: PasskeyRole = input.role === 'pos_terminal' ? 'pos_terminal' : 'admin'
  if (role === 'admin') {
    const existingMeta = await repo.findMetaByPasskeyId(passkeyId)
    const alreadyAdmin = existingMeta?.userId === input.userId && existingMeta.role === 'admin'
    if (!alreadyAdmin) {
      const adminCount = await repo.countAdminPasskeys(input.userId)
      if (adminCount >= MAX_ADMIN_PASSKEYS) {
        throw new ServiceError(
          'CONFLICT',
          `管理者パスキーは最大 ${MAX_ADMIN_PASSKEYS} 個まで登録できます。不要な管理者パスキーを削除してから再登録してください。`,
        )
      }
    }
  }

  const label =
    input.label?.trim() || (role === 'pos_terminal' ? '子端末用パスキー' : '管理者パスキー')

  await repo.upsertMeta({
    passkeyId,
    userId: input.userId,
    role,
    label,
  })

  return { passkeyId, role, label }
}
