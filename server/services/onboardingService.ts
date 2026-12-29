import { randomUUID } from 'node:crypto'
import { ServiceError } from './errors'
import type { StoreRecord } from './storeEventService'

export interface OnboardingInput {
  circleName: string
  email: string
  adminName: string
}

export interface OnboardingUserRecord {
  id: string
  email: string
  name: string
  passkeyRegistered: boolean
  createdAt: string
}

export interface PendingRegistrationRecord {
  userId: string
  circleName: string
  email: string
  adminName: string
  expiresAt: string
}

export interface OnboardingRepository {
  findUserByEmail(normalizedEmail: string): Promise<OnboardingUserRecord | null>
  deleteProvisionalUser(userId: string): Promise<void>
  createProvisionalUser(params: {
    user: OnboardingUserRecord
    pending: PendingRegistrationRecord
  }): Promise<{ user: OnboardingUserRecord; pending: PendingRegistrationRecord }>
  findPendingByUserId(userId: string): Promise<PendingRegistrationRecord | null>
  completeRegistration(params: {
    userId: string
    passkeyId: string
    initialStore: StoreRecord
  }): Promise<{ user: OnboardingUserRecord; initialStore: StoreRecord }>
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function validateOnboardingInput(input: OnboardingInput): {
  circleName: string
  email: string
  adminName: string
} {
  const circleName = input.circleName.trim()
  const email = input.email.trim().toLowerCase()
  const adminName = input.adminName.trim()

  if (!circleName) {
    throw new ServiceError('VALIDATION_ERROR', 'サークル名を入力してください。')
  }
  if (!email || !EMAIL_PATTERN.test(email)) {
    throw new ServiceError('VALIDATION_ERROR', '有効なメールアドレスを入力してください。')
  }
  if (!adminName) {
    throw new ServiceError('VALIDATION_ERROR', '管理者の名前を入力してください。')
  }
  return { circleName, email, adminName }
}

export function createInMemoryOnboardingRepository(): OnboardingRepository {
  const users = new Map<string, OnboardingUserRecord>()
  const pendings = new Map<string, PendingRegistrationRecord>()
  const stores = new Map<string, StoreRecord>()

  return {
    async findUserByEmail(normalizedEmail) {
      for (const u of users.values()) {
        if (u.email.toLowerCase() === normalizedEmail) {
          return { ...u }
        }
      }
      return null
    },
    async deleteProvisionalUser(userId) {
      users.delete(userId)
      pendings.delete(userId)
    },
    async createProvisionalUser({ user, pending }) {
      users.set(user.id, { ...user })
      pendings.set(user.id, { ...pending })
      return { user: { ...user }, pending: { ...pending } }
    },
    async findPendingByUserId(userId) {
      const p = pendings.get(userId)
      return p ? { ...p } : null
    },
    async completeRegistration({ userId, initialStore }) {
      const user = users.get(userId)
      if (!user) {
        throw new ServiceError('NOT_FOUND', '仮登録ユーザーが見つかりません。')
      }
      const updatedUser: OnboardingUserRecord = { ...user, passkeyRegistered: true }
      users.set(userId, updatedUser)
      pendings.delete(userId)
      stores.set(initialStore.id, { ...initialStore })
      return { user: updatedUser, initialStore: { ...initialStore } }
    },
  }
}

export async function startOnboardingRegistration(
  repo: OnboardingRepository,
  input: OnboardingInput,
): Promise<{
  status: 'pending_passkey'
  user: OnboardingUserRecord
  pendingCircleName: string
}> {
  const validated = validateOnboardingInput(input)
  const existing = await repo.findUserByEmail(validated.email)
  if (existing) {
    if (existing.passkeyRegistered) {
      throw new ServiceError('CONFLICT', 'このメールアドレスはすでに本登録されています。')
    }
    // 仮登録のまま中断されていた場合は安全にクリーンアップしてやり直す
    await repo.deleteProvisionalUser(existing.id)
  }

  const now = new Date()
  const nowIso = now.toISOString()
  const expiresAt = new Date(now.getTime() + 15 * 60 * 1000).toISOString()
  const userId = randomUUID()
  const user: OnboardingUserRecord = {
    id: userId,
    email: validated.email,
    name: validated.adminName,
    passkeyRegistered: false,
    createdAt: nowIso,
  }
  const pending: PendingRegistrationRecord = {
    userId,
    circleName: validated.circleName,
    email: validated.email,
    adminName: validated.adminName,
    expiresAt,
  }

  await repo.createProvisionalUser({ user, pending })
  return {
    status: 'pending_passkey',
    user,
    pendingCircleName: validated.circleName,
  }
}

export function resolveOwnedPasskeyForOnboarding(params: {
  requestedPasskeyId?: string
  ownedPasskeyIds: string[]
}): string {
  if (params.ownedPasskeyIds.length === 0) {
    throw new ServiceError('PASSKEY_REQUIRED', 'パスキーの登録が完了していません。')
  }
  const requested = params.requestedPasskeyId?.trim()
  if (requested) {
    if (!params.ownedPasskeyIds.includes(requested)) {
      throw new ServiceError('FORBIDDEN', '指定されたパスキーはこのアカウントに紐づいていません。')
    }
    return requested
  }
  return params.ownedPasskeyIds[0]!
}

export async function completeOnboardingRegistration(
  repo: OnboardingRepository,
  params: {
    userId: string
    passkeyId: string
    hasRegisteredPasskeyInDb: boolean
    now?: Date
  },
): Promise<{ user: OnboardingUserRecord; initialStore: StoreRecord }> {
  if (!params.hasRegisteredPasskeyInDb || !params.passkeyId.trim()) {
    throw new ServiceError('PASSKEY_REQUIRED', 'パスキーの登録が完了していません。')
  }
  const pending = await repo.findPendingByUserId(params.userId)
  if (!pending) {
    throw new ServiceError('NOT_FOUND', '仮登録情報が見つかりません。最初から登録をやり直してください。')
  }

  const nowDate = params.now ?? new Date()
  if (new Date(pending.expiresAt).getTime() <= nowDate.getTime()) {
    await repo.deleteProvisionalUser(params.userId)
    throw new ServiceError(
      'EXPIRED',
      '仮登録の有効期限（15分）が切れました。最初から登録をやり直してください。',
    )
  }

  const now = nowDate.toISOString()
  const initialStore: StoreRecord = {
    id: randomUUID(),
    userId: params.userId,
    storeName: pending.circleName,
    description: null,
    receiptImageKey: null,
    receiptImageSha256: null,
    website: null,
    mailAddr: pending.email,
    headerMessage: null,
    footerMessage: null,
    version: 1,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  }

  return repo.completeRegistration({
    userId: params.userId,
    passkeyId: params.passkeyId,
    initialStore,
  })
}
