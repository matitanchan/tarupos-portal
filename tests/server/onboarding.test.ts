import { describe, expect, it } from 'vitest'
import {
  completeOnboardingRegistration,
  createInMemoryOnboardingRepository,
  startOnboardingRegistration,
  validateOnboardingInput,
} from '~/server/services/onboardingService'

describe('初回アカウント登録（仮登録 → パスキー登録で本登録）', () => {
  it('必須項目不足または不正メールアドレスで VALIDATION_ERROR を返す', () => {
    expect(() =>
      validateOnboardingInput({
        circleName: '',
        email: 'admin@example.com',
        adminName: '管理者',
      }),
    ).toThrowError(/VALIDATION_ERROR/)

    expect(() =>
      validateOnboardingInput({
        circleName: 'TechlaBeyond',
        email: 'not-an-email',
        adminName: '管理者',
      }),
    ).toThrowError(/VALIDATION_ERROR/)

    expect(() =>
      validateOnboardingInput({
        circleName: 'TechlaBeyond',
        email: 'admin@example.com',
        adminName: '   ',
      }),
    ).toThrowError(/VALIDATION_ERROR/)
  })

  it('Step1（仮登録）では passkeyRegistered=false で仮登録され、Step2（パスキー登録後）に本登録＆初期サークル作成される', async () => {
    const repo = createInMemoryOnboardingRepository()

    const pending = await startOnboardingRegistration(repo, {
      circleName: 'TechlaBeyond',
      email: 'admin@techlabeyond.local',
      adminName: 'たるぽす管理者',
    })

    expect(pending.user.email).toBe('admin@techlabeyond.local')
    expect(pending.user.passkeyRegistered).toBe(false)
    expect(pending.status).toBe('pending_passkey')

    // パスキー未登録のまま本登録しようとすると拒否される
    await expect(
      completeOnboardingRegistration(repo, {
        userId: pending.user.id,
        passkeyId: 'pk-1',
        hasRegisteredPasskeyInDb: false,
      }),
    ).rejects.toThrowError(/PASSKEY_REQUIRED/)

    // パスキー登録後に本登録完了すると初期サークルが作成される
    const completed = await completeOnboardingRegistration(repo, {
      userId: pending.user.id,
      passkeyId: 'pk-1',
      hasRegisteredPasskeyInDb: true,
    })

    expect(completed.user.passkeyRegistered).toBe(true)
    expect(completed.initialStore.storeName).toBe('TechlaBeyond')
    expect(completed.initialStore.userId).toBe(pending.user.id)
  })

  it('仮登録のまま中断されたメールアドレスは再登録で安全に上書き（やり直し）でき、本登録済みメールは 409 CONFLICT になる', async () => {
    const repo = createInMemoryOnboardingRepository()

    const first = await startOnboardingRegistration(repo, {
      circleName: '仮サークル1',
      email: 'retry@techlabeyond.local',
      adminName: '管理者1',
    })

    // パスキー未登録なので同じメールでやり直し可能
    const retried = await startOnboardingRegistration(repo, {
      circleName: '仮サークル2',
      email: 'RETRY@techlabeyond.local',
      adminName: '管理者2',
    })
    expect(retried.user.id).not.toBe(first.user.id)
    expect(retried.pendingCircleName).toBe('仮サークル2')

    // 本登録完了後は同じメールで再登録すると 409 CONFLICT
    await completeOnboardingRegistration(repo, {
      userId: retried.user.id,
      passkeyId: 'pk-final',
      hasRegisteredPasskeyInDb: true,
    })

    await expect(
      startOnboardingRegistration(repo, {
        circleName: '乗っ取りサークル',
        email: 'retry@techlabeyond.local',
        adminName: '別の人',
      }),
    ).rejects.toThrowError(/CONFLICT/)
  })
})
