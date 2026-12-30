<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import QRCode from 'qrcode'
import { buildPosSyncPayload } from '~/utils/posPayload'
import { getTodayJstDate } from '~/utils/dateTime'
import { buildSignedDigitalDlUrl } from '~/utils/digitalDlTokenClient'
import {
  base64UrlToBytes,
  decryptVaultPayload,
  encryptVaultPayload,
  evaluatePasskeyPrf,
  generateEd25519SigningKeyPair,
} from '~/utils/paymentVaultCrypto'

const { mockMode, initMockModeFromStorage, setMockMode } = usePortalSession()

const liveCommonForm = reactive({
  autoLogoutValue: '0',
  selfCheckoutUnlockPattern: 'LRL',
  paymentServerEndpoint: '',
  discordWebhookStaffCall: '',
  discordWebhookError: '',
  discordWebhookTransaction: '',
  discordWebhookInspection: '',
  discordWebhookOther: '',
  discordNotifyReceiptDsl: false,
})

const selfCheckoutPatternSteps = computed(() =>
  liveCommonForm.selfCheckoutUnlockPattern
    .split('')
    .filter(c => c === 'L' || c === 'R'),
)

const appendPatternStep = (side: 'L' | 'R') => {
  if (liveCommonForm.selfCheckoutUnlockPattern.length >= 20) return
  liveCommonForm.selfCheckoutUnlockPattern += side
}

const popPatternStep = () => {
  if (!liveCommonForm.selfCheckoutUnlockPattern) return
  liveCommonForm.selfCheckoutUnlockPattern = liveCommonForm.selfCheckoutUnlockPattern.slice(0, -1)
}

const clearPatternSteps = () => {
  liveCommonForm.selfCheckoutUnlockPattern = ''
}

const resetPatternDefault = () => {
  liveCommonForm.selfCheckoutUnlockPattern = 'LRL'
}
const liveCommonSaving = ref(false)
const liveCommonError = ref<string | null>(null)
const liveCommonNotice = ref<string | null>(null)

// --- 決済 API キー パスキー E2EE ボルト ---
interface VaultPasskeyOption {
  id: string
  name: string
  credentialId: string
}
const vaultUserId = ref('')
const vaultRpId = ref('')
const vaultPasskeys = ref<VaultPasskeyOption[]>([])
const vaultConfigured = ref(false)
const vaultBoundCredentialId = ref<string | null>(null)
const vaultHasStripe = ref(false)
const vaultHasEtherscan = ref(false)
const vaultHasDlSigningKey = ref(false)
const vaultRawRecord = ref<{
  credentialId: string | null
  prfSalt: string | null
  iv: string | null
  ciphertext: string | null
} | null>(null)
const vaultSelectedCredentialId = ref('')
const vaultStripeInput = ref('')
const vaultEtherscanInput = ref('')
const vaultSaving = ref(false)
const vaultError = ref<string | null>(null)
const vaultNotice = ref<string | null>(null)

const loadPaymentVault = async () => {
  try {
    const res = await $fetch<{
      userId: string
      rpId: string
      passkeys: VaultPasskeyOption[]
      vault: {
        configured: boolean
        credentialId: string | null
        prfSalt: string | null
        iv: string | null
        ciphertext: string | null
        hasStripeApiKey: boolean
        hasEtherscanApiKey: boolean
        hasDlSigningKey?: boolean
      }
    }>('/api/payment-vault')
    vaultUserId.value = res.userId
    vaultRpId.value = res.rpId
    vaultPasskeys.value = res.passkeys
    vaultConfigured.value = res.vault.configured
    vaultBoundCredentialId.value = res.vault.credentialId
    vaultHasStripe.value = res.vault.hasStripeApiKey
    vaultHasEtherscan.value = res.vault.hasEtherscanApiKey
    vaultHasDlSigningKey.value = Boolean(res.vault.hasDlSigningKey)
    vaultRawRecord.value = res.vault.configured
      ? {
          credentialId: res.vault.credentialId,
          prfSalt: res.vault.prfSalt,
          iv: res.vault.iv,
          ciphertext: res.vault.ciphertext,
        }
      : null
    if (!vaultSelectedCredentialId.value) {
      vaultSelectedCredentialId.value = res.vault.credentialId || res.passkeys[0]?.credentialId || ''
    }
  } catch {
    // 未ログイン時などは無視
  }
}

const handleSavePaymentVault = async () => {
  vaultError.value = null
  vaultNotice.value = null
  const stripe = vaultStripeInput.value.trim()
  const etherscan = vaultEtherscanInput.value.trim()
  if (!stripe && !etherscan) {
    vaultError.value = 'Stripe API キーまたは Etherscan API キーのいずれかを入力してください。'
    return
  }
  if (!vaultSelectedCredentialId.value) {
    vaultError.value = '暗号化に使用するパスキーを選択してください（未登録の場合は先に「POS 端末・パスキー管理」でパスキーを登録してください）。'
    return
  }

  vaultSaving.value = true
  try {
    const prfSalt = crypto.getRandomValues(new Uint8Array(32))
    const prfOutput = await evaluatePasskeyPrf({
      rpId: vaultRpId.value || window.location.hostname,
      credentialId: vaultSelectedCredentialId.value,
      prfSalt,
    })
    const encrypted = await encryptVaultPayload({
      prfOutput,
      prfSalt,
      userId: vaultUserId.value,
      credentialId: vaultSelectedCredentialId.value,
      payload: {
        stripeApiKey: stripe,
        etherscanApiKey: etherscan,
      },
    })

    await $fetch('/api/payment-vault', {
      method: 'PUT',
      body: {
        credentialId: vaultSelectedCredentialId.value,
        prfSalt: encrypted.prfSalt,
        iv: encrypted.iv,
        ciphertext: encrypted.ciphertext,
        hasStripeApiKey: stripe.length > 0,
        hasEtherscanApiKey: etherscan.length > 0,
      },
    })

    // 平文入力を即時クリア
    vaultStripeInput.value = ''
    vaultEtherscanInput.value = ''
    await loadPaymentVault()
    vaultNotice.value = 'パスキーで暗号化して保存しました（サーバーに平文は保存されません）。'
  } catch (err: any) {
    vaultError.value = err?.data?.error?.message || err?.message || '暗号化ボルトの保存に失敗しました。'
  } finally {
    vaultSaving.value = false
  }
}

const handleDeletePaymentVault = async () => {
  vaultError.value = null
  vaultNotice.value = null
  try {
    await $fetch('/api/payment-vault', { method: 'DELETE' })
    await loadPaymentVault()
    vaultNotice.value = '暗号化ボルトを削除しました。'
  } catch (err: any) {
    vaultError.value = err?.data?.error?.message || '削除に失敗しました。'
  }
}

const loadLiveCommonSettings = async () => {
  try {
    const res = await $fetch<{
      commonSettings: {
        autoLogoutValue: string
        selfCheckoutUnlockPattern: string
        discordWebhookStaffCall: string | null
        discordWebhookError: string | null
        discordWebhookTransaction: string | null
        discordWebhookInspection: string | null
        discordWebhookOther: string | null
        discordNotifyReceiptDsl: boolean
        paymentServerEndpoint?: string | null
      }
    }>('/api/common-settings')
    const cs = res.commonSettings
    liveCommonForm.autoLogoutValue = cs.autoLogoutValue || '0'
    liveCommonForm.selfCheckoutUnlockPattern = /^[LR]{1,20}$/.test(cs.selfCheckoutUnlockPattern || '')
      ? cs.selfCheckoutUnlockPattern
      : 'LRL'
    liveCommonForm.paymentServerEndpoint = cs.paymentServerEndpoint || ''
    liveCommonForm.discordWebhookStaffCall = cs.discordWebhookStaffCall || ''
    liveCommonForm.discordWebhookError = cs.discordWebhookError || ''
    liveCommonForm.discordWebhookTransaction = cs.discordWebhookTransaction || ''
    liveCommonForm.discordWebhookInspection = cs.discordWebhookInspection || ''
    liveCommonForm.discordWebhookOther = cs.discordWebhookOther || ''
    liveCommonForm.discordNotifyReceiptDsl = cs.discordNotifyReceiptDsl
  } catch {
    // 未ログイン時などは無視
  }
}

const handleSaveLiveCommonSettings = async () => {
  if (!liveCommonForm.selfCheckoutUnlockPattern) {
    liveCommonError.value = 'セルフレジ解除パターンを 1 回以上（「左」または「右」）設定してください。'
    return
  }
  liveCommonSaving.value = true
  liveCommonError.value = null
  liveCommonNotice.value = null
  try {
    await $fetch('/api/common-settings', {
      method: 'PUT',
      body: {
        autoLogoutValue: String(liveCommonForm.autoLogoutValue || '0'),
        selfCheckoutUnlockPattern: liveCommonForm.selfCheckoutUnlockPattern.trim(),
        discordWebhookStaffCall: liveCommonForm.discordWebhookStaffCall.trim() || null,
        discordWebhookError: liveCommonForm.discordWebhookError.trim() || null,
        discordWebhookTransaction: liveCommonForm.discordWebhookTransaction.trim() || null,
        discordWebhookInspection: liveCommonForm.discordWebhookInspection.trim() || null,
        discordWebhookOther: liveCommonForm.discordWebhookOther.trim() || null,
        discordNotifyReceiptDsl: liveCommonForm.discordNotifyReceiptDsl,
        paymentServerEndpoint: liveCommonForm.paymentServerEndpoint.trim() || null,
      },
    })
    liveCommonNotice.value = '共通運用設定を保存しました（POS 端末へ自動同期されます）。'
  } catch (err: any) {
    liveCommonError.value = err?.data?.error?.message || '共通運用設定の保存に失敗しました。'
  } finally {
    liveCommonSaving.value = false
  }
}

// --- 同人誌電子版 DL システム設定 ---
interface DigitalDlSigningKeyItem {
  id: string
  keySeq: number
  publicKey: string
  label: string
  status: 'active' | 'revoked'
  createdAt: string
  revokedAt: string | null
}
const dlForm = reactive({
  dlSiteUrl: '',
  expireDays: 365,
  maxDownloads: 5,
  workerSyncUrl: '',
  r2Endpoint: '',
  r2Bucket: '',
  r2AccessKeyId: '',
  r2SecretAccessKey: '',
})
const dlHasWorkerSyncSecret = ref(false)
const dlHasR2Secret = ref(false)
const dlActiveKeySeq = ref<number | null>(null)
const dlLastSyncedAt = ref<string | null>(null)
const dlSigningKeys = ref<DigitalDlSigningKeyItem[]>([])
const dlNewKeyLabel = ref('')
const dlOneTimeSecret = ref<string | null>(null)
const dlSaving = ref(false)
const dlKeyGenerating = ref(false)
const dlSyncing = ref(false)
const dlError = ref<string | null>(null)
const dlNotice = ref<string | null>(null)

// --- テスト用 DL QR コード生成（パスキー復号署名） ---
interface DlEligibleItem {
  id: string
  name: string
  digitalDlSeq: number
  digitalDlPdfFilename: string | null
}
const dlEligibleItems = ref<DlEligibleItem[]>([])
const dlTestSelectedSeqs = ref<number[]>([])
const dlTestGenerating = ref(false)
const dlTestQrDataUrl = ref<string | null>(null)
const dlTestSignedUrl = ref<string | null>(null)
const dlTestKeySeqUsed = ref<number | null>(null)

const loadDlEligibleItems = async () => {
  try {
    const res = await $fetch<{
      items: Array<{
        id: string
        name: string
        digitalDlEnabled?: boolean
        digitalDlSeq?: number | null
        digitalDlPdfFilename?: string | null
      }>
    }>('/api/items')
    dlEligibleItems.value = res.items
      .filter(
        (it): it is {
          id: string
          name: string
          digitalDlEnabled: boolean
          digitalDlSeq: number
          digitalDlPdfFilename?: string | null
        } => Boolean(it.digitalDlEnabled) && typeof it.digitalDlSeq === 'number',
      )
      .map(it => ({
        id: it.id,
        name: it.name,
        digitalDlSeq: it.digitalDlSeq,
        digitalDlPdfFilename: it.digitalDlPdfFilename ?? null,
      }))
      .sort((a, b) => a.digitalDlSeq - b.digitalDlSeq)
  } catch {
    dlEligibleItems.value = []
  }
}

const toggleTestItemSeq = (seq: number, checked: boolean) => {
  if (checked) {
    if (!dlTestSelectedSeqs.value.includes(seq)) {
      dlTestSelectedSeqs.value = [...dlTestSelectedSeqs.value, seq]
    }
  } else {
    dlTestSelectedSeqs.value = dlTestSelectedSeqs.value.filter(s => s !== seq)
  }
}

const clearTestQr = () => {
  dlTestQrDataUrl.value = null
  dlTestSignedUrl.value = null
  dlTestKeySeqUsed.value = null
}

const handleGenerateTestDlQr = async () => {
  dlError.value = null
  dlNotice.value = null
  clearTestQr()

  if (dlTestSelectedSeqs.value.length === 0) {
    dlError.value = 'テスト QR に含める電子版商品を 1 つ以上選択してください。'
    return
  }
  if (
    !vaultRawRecord.value?.credentialId ||
    !vaultRawRecord.value.prfSalt ||
    !vaultRawRecord.value.iv ||
    !vaultRawRecord.value.ciphertext
  ) {
    dlError.value = '暗号化ボルトに署名鍵が登録されていません。先に署名鍵を生成してください。'
    return
  }

  dlTestGenerating.value = true
  try {
    const prfOutput = await evaluatePasskeyPrf({
      rpId: vaultRpId.value || window.location.hostname,
      credentialId: vaultRawRecord.value.credentialId,
      prfSalt: base64UrlToBytes(vaultRawRecord.value.prfSalt),
    })
    const secrets = await decryptVaultPayload({
      prfOutput,
      prfSalt: vaultRawRecord.value.prfSalt,
      iv: vaultRawRecord.value.iv,
      ciphertext: vaultRawRecord.value.ciphertext,
      userId: vaultUserId.value,
      credentialId: vaultRawRecord.value.credentialId,
    })

    if (!secrets.dlSigningKeySeq || !secrets.dlSigningPrivateKey) {
      throw new Error('復号したボルトに電子版署名鍵が含まれていません。署名鍵を再生成してください。')
    }
    const targetSiteUrl = dlForm.dlSiteUrl.trim() || (secrets.dlSiteUrl || '').trim()
    if (!targetSiteUrl) {
      throw new Error('公開 DL サイト URL が未設定です。上の欄に設定してからお試しください。')
    }

    const signedUrl = await buildSignedDigitalDlUrl({
      dlSiteUrl: targetSiteUrl,
      keySeq: secrets.dlSigningKeySeq,
      itemSeqs: dlTestSelectedSeqs.value,
      privateSeedBase64Url: secrets.dlSigningPrivateKey,
    })
    const dataUrl = await QRCode.toDataURL(signedUrl, {
      errorCorrectionLevel: 'M',
      width: 280,
      margin: 2,
    })

    dlTestSignedUrl.value = signedUrl
    dlTestQrDataUrl.value = dataUrl
    dlTestKeySeqUsed.value = secrets.dlSigningKeySeq
    dlNotice.value = 'パスキーで秘密鍵をブラウザ内復号し、テスト用 DL QR コード（誤り訂正レベル M）を生成しました。'
  } catch (err: any) {
    dlError.value = err?.message || 'テスト QR コードの生成に失敗しました。'
  } finally {
    dlTestGenerating.value = false
  }
}

const handleCopyTestDlUrl = async () => {
  if (!dlTestSignedUrl.value) return
  try {
    await navigator.clipboard.writeText(dlTestSignedUrl.value)
    dlNotice.value = 'テスト用 DL URL をクリップボードにコピーしました。'
  } catch {
    dlError.value = 'コピーに失敗しました。'
  }
}

const loadDigitalDlSettings = async () => {
  try {
    const res = await $fetch<{
      settings: {
        dlSiteUrl: string
        expireDays: number
        maxDownloads?: number
        activeKeySeq: number | null
        workerSyncUrl: string
        hasWorkerSyncSecret: boolean
        r2Endpoint: string
        r2Bucket: string
        r2AccessKeyId: string
        hasR2SecretAccessKey: boolean
        lastSyncedAt: string | null
      }
      signingKeys: DigitalDlSigningKeyItem[]
    }>('/api/digital-dl/settings')
    dlForm.dlSiteUrl = res.settings.dlSiteUrl
    dlForm.expireDays = res.settings.expireDays
    dlForm.maxDownloads = res.settings.maxDownloads ?? 5
    dlForm.workerSyncUrl = res.settings.workerSyncUrl
    dlForm.r2Endpoint = res.settings.r2Endpoint
    dlForm.r2Bucket = res.settings.r2Bucket
    dlForm.r2AccessKeyId = res.settings.r2AccessKeyId
    dlForm.r2SecretAccessKey = ''
    dlHasWorkerSyncSecret.value = res.settings.hasWorkerSyncSecret
    dlHasR2Secret.value = res.settings.hasR2SecretAccessKey
    dlActiveKeySeq.value = res.settings.activeKeySeq
    dlLastSyncedAt.value = res.settings.lastSyncedAt
    dlSigningKeys.value = res.signingKeys
  } catch {
    // ignore
  }
}

const handleSaveDigitalDlSettings = async () => {
  dlSaving.value = true
  dlError.value = null
  dlNotice.value = null
  try {
    const res = await $fetch<{ syncError?: string | null }>('/api/digital-dl/settings', {
      method: 'PUT',
      body: {
        dlSiteUrl: dlForm.dlSiteUrl.trim(),
        expireDays: Number(dlForm.expireDays) || 365,
        maxDownloads: Number(dlForm.maxDownloads) || 5,
        workerSyncUrl: dlForm.workerSyncUrl.trim(),
        r2Endpoint: dlForm.r2Endpoint.trim(),
        r2Bucket: dlForm.r2Bucket.trim(),
        r2AccessKeyId: dlForm.r2AccessKeyId.trim(),
        ...(dlForm.r2SecretAccessKey.trim() ? { r2SecretAccessKey: dlForm.r2SecretAccessKey.trim() } : {}),
      },
    })
    await loadDigitalDlSettings()
    dlNotice.value = res.syncError
      ? `設定を保存しました（Workers 同期注意: ${res.syncError}）。`
      : '電子版 DL 設定を保存し、Cloudflare Workers へ同期しました。'
  } catch (err: any) {
    dlError.value = err?.data?.error?.message || '電子版 DL 設定の保存に失敗しました。'
  } finally {
    dlSaving.value = false
  }
}

const handleGenerateWorkerSyncSecret = async () => {
  if (
    dlHasWorkerSyncSecret.value &&
    !confirm('同期シークレットを再発行しますか？既存の Cloudflare Workers 側シークレットも更新が必要になります。')
  ) {
    return
  }
  dlError.value = null
  dlNotice.value = null
  try {
    const res = await $fetch<{ workerSyncSecret: string }>('/api/digital-dl/sync-secret', {
      method: 'POST',
    })
    dlOneTimeSecret.value = res.workerSyncSecret
    dlHasWorkerSyncSecret.value = true
    dlNotice.value = '同期シークレットを発行しました。下に一度だけ表示される値をコピーして Cloudflare Workers の SYNC_API_SECRET に設定してください。'
  } catch (err: any) {
    dlError.value = err?.data?.error?.message || 'シークレット発行に失敗しました。'
  }
}

const handleCopyOneTimeSecret = async () => {
  if (!dlOneTimeSecret.value) return
  try {
    await navigator.clipboard.writeText(dlOneTimeSecret.value)
    dlNotice.value = '同期シークレットをクリップボードにコピーしました。'
  } catch {
    dlError.value = 'コピーに失敗しました。手動で選択してください。'
  }
}

const handleGenerateSigningKey = async () => {
  dlError.value = null
  dlNotice.value = null
  const credentialId = vaultSelectedCredentialId.value || vaultBoundCredentialId.value
  if (!credentialId) {
    dlError.value = '秘密鍵の暗号化に使うパスキーを上の「決済端末 API キー配布」欄で選択してください。'
    return
  }
  const label = dlNewKeyLabel.value.trim() || `署名鍵 #${dlSigningKeys.value.length + 1}`
  dlKeyGenerating.value = true
  try {
    // 1. ブラウザ内で Ed25519 鍵ペアを生成（秘密鍵はサーバーへ平文送信しない）
    const kp = await generateEd25519SigningKeyPair()

    // 2. 既存ボルトがあればパスキー PRF で復号し、既存 Stripe/Etherscan キーを保持
    let existingStripe = ''
    let existingEtherscan = ''
    if (
      vaultRawRecord.value?.credentialId &&
      vaultRawRecord.value.prfSalt &&
      vaultRawRecord.value.iv &&
      vaultRawRecord.value.ciphertext
    ) {
      const oldPrfOut = await evaluatePasskeyPrf({
        rpId: vaultRpId.value || window.location.hostname,
        credentialId: vaultRawRecord.value.credentialId,
        prfSalt: base64UrlToBytes(vaultRawRecord.value.prfSalt),
      })
      const existingPlain = await decryptVaultPayload({
        prfOutput: oldPrfOut,
        prfSalt: vaultRawRecord.value.prfSalt,
        iv: vaultRawRecord.value.iv,
        ciphertext: vaultRawRecord.value.ciphertext,
        userId: vaultUserId.value,
        credentialId: vaultRawRecord.value.credentialId,
      })
      existingStripe = existingPlain.stripeApiKey
      existingEtherscan = existingPlain.etherscanApiKey
    }

    // 3. 公開鍵を Portal サーバーへ保存し keySeq (1..65535) を採番 ＋ Workers 同期
    const created = await $fetch<{
      signingKey: DigitalDlSigningKeyItem
      syncError?: string | null
    }>('/api/digital-dl/keys', {
      method: 'POST',
      body: { publicKey: kp.publicKeyBase64Url, label },
    })

    // 4. 秘密鍵＋keySeq＋DL URL をパスキー PRF で暗号化してボルト保存
    const newSalt = crypto.getRandomValues(new Uint8Array(32))
    const newPrfOut = await evaluatePasskeyPrf({
      rpId: vaultRpId.value || window.location.hostname,
      credentialId,
      prfSalt: newSalt,
    })
    const encrypted = await encryptVaultPayload({
      prfOutput: newPrfOut,
      prfSalt: newSalt,
      userId: vaultUserId.value,
      credentialId,
      payload: {
        stripeApiKey: existingStripe,
        etherscanApiKey: existingEtherscan,
        dlSigningKeySeq: created.signingKey.keySeq,
        dlSigningPrivateKey: kp.privateSeedBase64Url,
        dlSiteUrl: dlForm.dlSiteUrl.trim(),
      },
    })

    await $fetch('/api/payment-vault', {
      method: 'PUT',
      body: {
        credentialId,
        prfSalt: encrypted.prfSalt,
        iv: encrypted.iv,
        ciphertext: encrypted.ciphertext,
        hasStripeApiKey: existingStripe.length > 0,
        hasEtherscanApiKey: existingEtherscan.length > 0,
        hasDlSigningKey: true,
      },
    })

    dlNewKeyLabel.value = ''
    await Promise.all([loadPaymentVault(), loadDigitalDlSettings()])
    dlNotice.value = created.syncError
      ? `署名鍵 #${String(created.signingKey.keySeq).padStart(5, '0')} を生成し暗号化ボルトへ保存しました（Workers 同期注意: ${created.syncError}）。`
      : `署名鍵 #${String(created.signingKey.keySeq).padStart(5, '0')} を生成し、暗号化ボルト保存＆Cloudflare Workers へ同期しました。`
  } catch (err: any) {
    dlError.value = err?.data?.error?.message || err?.message || '署名鍵の生成に失敗しました。'
  } finally {
    dlKeyGenerating.value = false
  }
}

const handleRevokeSigningKey = async (keySeq: number) => {
  if (!confirm(`署名鍵 #${String(keySeq).padStart(5, '0')} を失効しますか？この鍵で発行された QR コードは無効になります。`)) {
    return
  }
  dlError.value = null
  dlNotice.value = null
  try {
    await $fetch(`/api/digital-dl/keys/${keySeq}`, { method: 'DELETE' })
    await loadDigitalDlSettings()
    dlNotice.value = `署名鍵 #${String(keySeq).padStart(5, '0')} を失効しました。`
  } catch (err: any) {
    dlError.value = err?.data?.error?.message || '署名鍵の失効に失敗しました。'
  }
}

const handleManualDigitalDlSync = async () => {
  dlSyncing.value = true
  dlError.value = null
  dlNotice.value = null
  try {
    const res = await $fetch<{ uploadedPdfs: number; syncedKeys: number; syncedBooks: number }>(
      '/api/digital-dl/sync',
      { method: 'POST' },
    )
    await loadDigitalDlSettings()
    dlNotice.value = `同期完了（PDF アップロード: ${res.uploadedPdfs} 件 / 公開鍵: ${res.syncedKeys} 件 / 書籍: ${res.syncedBooks} 件）`
  } catch (err: any) {
    dlError.value = err?.data?.error?.message || 'Cloudflare 同期に失敗しました。'
  } finally {
    dlSyncing.value = false
  }
}

onMounted(() => {
  initMockModeFromStorage()
  loadLiveCommonSettings()
  loadPaymentVault()
  loadDigitalDlSettings()
  loadDlEligibleItems()
})

const {
  circles,
  selectedCircleId,
  allEvents,
  allProducts,
  depts,
  taxRates,
  menuKeys,
  menuKeyItems,
  paymentGroups,
  paymentMethods,
  cashlessDiscountSetting,
  bundleDiscountRules,
  bundleDiscountRuleItems,
  employees,
  terminalProfiles,
  commonSettings,
  addTerminalProfile,
  deleteTerminalProfile,
} = useCircleContext()

const activeTab = ref<'stores' | 'terminals' | 'common' | 'payload'>('stores')
const copyFeedback = ref<string | null>(null)
const visibleApiKeys = reactive<Record<string, boolean>>({})

const toggleApiKeyVisibility = (profileId: string) => {
  visibleApiKeys[profileId] = !visibleApiKeys[profileId]
}

const newTerminal = reactive({
  storeId: circles.value[0]?.id ?? '',
  registerId: '3',
  name: '',
})

const submitTerminal = () => {
  if (!newTerminal.name.trim()) return
  addTerminalProfile({
    storeId: newTerminal.storeId,
    registerId: newTerminal.registerId.trim() || '1',
    name: newTerminal.name.trim(),
    cashChanger: { enabled: false, endpoint: 'ws://localhost:28080' },
    stripeCredit: { enabled: false, endpoint: 'ws://localhost:9000', readerId: '', apiKey: '' },
    receiptPrinter: {
      enabled: false,
      baseUrl: 'http://localhost:8000',
      endpoint80mm: '/print/80mm',
      endpoint58mm: '/print/58mm',
      paperSize: '80mm',
    },
    barcodeScanner: { enabled: false, port: '', options: '' },
  })
  newTerminal.name = ''
}

const syncPayload = computed(() =>
  buildPosSyncPayload({
    storeId: selectedCircleId.value,
    stores: circles.value,
    events: allEvents.value,
    items: allProducts.value,
    depts: depts.value,
    taxRates: taxRates.value,
    menuKeys: menuKeys.value,
    menuKeyItems: menuKeyItems.value,
    paymentGroups: paymentGroups.value,
    paymentMethods: paymentMethods.value,
    cashlessDiscountSetting: cashlessDiscountSetting.value,
    bundleDiscountRules: bundleDiscountRules.value,
    bundleDiscountRuleItems: bundleDiscountRuleItems.value,
    employees: employees.value,
    commonSettings: commonSettings.value,
    terminalProfiles: terminalProfiles.value,
  }),
)

const payloadJson = computed(() => JSON.stringify(syncPayload.value, null, 2))

const copyJson = async () => {
  try {
    await navigator.clipboard.writeText(payloadJson.value)
    copyFeedback.value = 'クリップボードにコピーしました。'
    setTimeout(() => { copyFeedback.value = null }, 3000)
  } catch {
    copyFeedback.value = 'コピーに失敗しました。手動で選択してください。'
  }
}

const downloadJson = () => {
  const blob = new Blob([payloadJson.value], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `tarupos-sync-payload-${getTodayJstDate()}.json`
  a.click()
  URL.revokeObjectURL(url)
}
</script>

<template>
  <div class="space-y-6">
    <!-- 共通運用設定（実 API 同期） -->
    <section class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
      <div>
        <h2 class="text-lg font-bold tracking-tight text-slate-900">共通運用設定（アカウント共通）</h2>
        <p class="mt-1 text-xs text-slate-500">
          全 POS 端末へ同期される自動ログアウト・セルフレジ解除パターン・Discord 通知先を設定します。
        </p>
      </div>

      <div v-if="liveCommonError" class="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
        {{ liveCommonError }}
      </div>
      <div v-if="liveCommonNotice" class="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
        {{ liveCommonNotice }}
      </div>

      <form class="space-y-4" @submit.prevent="handleSaveLiveCommonSettings">
        <div class="grid gap-4 sm:grid-cols-2">
          <div>
            <label class="mb-1 block text-xs font-medium text-slate-700">自動ログアウト時間（秒）</label>
            <select
              v-model="liveCommonForm.autoLogoutValue"
              class="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
            >
              <option value="0">ロックしない</option>
              <option value="30">30 秒</option>
              <option value="60">1 分</option>
              <option value="180">3 分</option>
              <option value="300">5 分</option>
              <option value="600">10 分</option>
              <option value="900">15 分</option>
            </select>
          </div>
          <div class="sm:col-span-2 rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div>
                <label class="block text-xs font-semibold text-slate-800">セルフレジ解除 操作パターン（全サークル共通）</label>
                <p class="mt-0.5 text-[11px] text-slate-500">
                  セルフレジ画面上部バーの「左上」「右上」をタップして解除する順序を設定します（1〜20 回）。
                </p>
              </div>
              <button
                type="button"
                class="text-xs font-medium text-blue-600 hover:underline"
                @click="resetPatternDefault"
              >
                初期値（左→右→左）に戻す
              </button>
            </div>

            <div class="min-h-[48px] rounded-lg border border-blue-200 bg-blue-50/70 px-3 py-2.5 flex flex-wrap items-center gap-2">
              <span v-if="selfCheckoutPatternSteps.length === 0" class="text-xs text-slate-400">
                下の「左」「右」ボタンからタップ順を入力してください
              </span>
              <template v-for="(step, idx) in selfCheckoutPatternSteps" :key="idx">
                <span
                  class="inline-flex items-center rounded-md px-2.5 py-1 text-xs font-bold text-white shadow-xs"
                  :class="step === 'L' ? 'bg-blue-600' : 'bg-teal-600'"
                >
                  {{ idx + 1 }}. {{ step === 'L' ? '左' : '右' }}
                </span>
                <span v-if="idx < selfCheckoutPatternSteps.length - 1" class="text-xs font-bold text-slate-400">→</span>
              </template>
            </div>

            <div class="flex flex-wrap items-center gap-2">
              <button
                type="button"
                :disabled="selfCheckoutPatternSteps.length >= 20"
                class="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                @click="appendPatternStep('L')"
              >
                ← 「左」を追加
              </button>
              <button
                type="button"
                :disabled="selfCheckoutPatternSteps.length >= 20"
                class="rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
                @click="appendPatternStep('R')"
              >
                「右」を追加 →
              </button>
              <button
                type="button"
                :disabled="selfCheckoutPatternSteps.length === 0"
                class="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                @click="popPatternStep"
              >
                1つ戻す
              </button>
              <button
                type="button"
                :disabled="selfCheckoutPatternSteps.length === 0"
                class="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-40"
                @click="clearPatternSteps"
              >
                クリア
              </button>
            </div>
          </div>
        </div>

        <div class="space-y-2 border-t pt-3">
          <label class="block text-xs font-semibold text-slate-800">決済端末サーバーエンドポイント（WebSocket URL）</label>
          <input
            v-model="liveCommonForm.paymentServerEndpoint"
            type="text"
            placeholder="wss://payment.example.com/ws"
            class="h-9 w-full rounded-lg border border-slate-200 px-3 font-mono text-xs"
          >
          <p class="text-[11px] text-slate-500">
            Stripe / Square 決済端末サーバーの WebSocket エンドポイント（<code class="font-mono">wss://...</code>、開発環境のみ <code class="font-mono">ws://localhost:...</code>）。各レジの端末 ID や API キー（下の暗号化ボルト）は個別に保持されます。空欄保存で未設定にクリアできます（未設定レジからの同期では既存値は消えません）。
          </p>
        </div>

        <div class="space-y-2 border-t pt-3">
          <p class="text-xs font-semibold text-slate-800">Discord Webhook 通知先（https://discord.com/api/webhooks/...）</p>
          <div class="grid gap-3 md:grid-cols-2 text-xs">
            <div>
              <label class="mb-1 block font-medium text-slate-600">取引通知チャンネル</label>
              <input v-model="liveCommonForm.discordWebhookTransaction" type="url" placeholder="https://discord.com/api/webhooks/..." class="h-9 w-full rounded-lg border border-slate-200 px-3 font-mono text-xs">
            </div>
            <div>
              <label class="mb-1 block font-medium text-slate-600">点検・精算通知チャンネル</label>
              <input v-model="liveCommonForm.discordWebhookInspection" type="url" placeholder="https://discord.com/api/webhooks/..." class="h-9 w-full rounded-lg border border-slate-200 px-3 font-mono text-xs">
            </div>
            <div>
              <label class="mb-1 block font-medium text-slate-600">店員呼び出しチャンネル</label>
              <input v-model="liveCommonForm.discordWebhookStaffCall" type="url" placeholder="https://discord.com/api/webhooks/..." class="h-9 w-full rounded-lg border border-slate-200 px-3 font-mono text-xs">
            </div>
            <div>
              <label class="mb-1 block font-medium text-slate-600">エラー通知チャンネル</label>
              <input v-model="liveCommonForm.discordWebhookError" type="url" placeholder="https://discord.com/api/webhooks/..." class="h-9 w-full rounded-lg border border-slate-200 px-3 font-mono text-xs">
            </div>
            <div class="md:col-span-2">
              <label class="mb-1 block font-medium text-slate-600">その他通知チャンネル</label>
              <input v-model="liveCommonForm.discordWebhookOther" type="url" placeholder="https://discord.com/api/webhooks/..." class="h-9 w-full rounded-lg border border-slate-200 px-3 font-mono text-xs">
            </div>
          </div>
          <label class="flex items-center gap-2 pt-1 text-xs text-slate-700">
            <input v-model="liveCommonForm.discordNotifyReceiptDsl" type="checkbox">
            その他チャンネルにレシート印字情報を通知する（.txt 添付）
          </label>
        </div>

        <button
          type="submit"
          :disabled="liveCommonSaving"
          class="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60"
        >
          {{ liveCommonSaving ? '保存中...' : '共通運用設定を保存' }}
        </button>
      </form>
    </section>

    <!-- 決済端末 API キー（パスキー PRF ゼロ知識暗号化ボルト） -->
    <section class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
      <div class="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 class="text-lg font-bold tracking-tight text-slate-900">決済端末 API キー配布（パスキー暗号化ボルト）</h2>
          <p class="mt-1 text-xs text-slate-500">
            WebAuthn PRF 拡張を使い、ブラウザ内でパスキーにより暗号化してから保存します。サーバーには暗号文のみ保存され、taruPOS 側で同じパスキー認証を行った場合のみ復号・取得できます。
          </p>
        </div>
        <span
          class="rounded-full px-2.5 py-1 text-xs font-semibold"
          :class="vaultConfigured ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'"
        >
          {{ vaultConfigured ? '暗号化キー登録済み' : '未登録' }}
        </span>
      </div>

      <div v-if="vaultError" class="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
        {{ vaultError }}
      </div>
      <div v-if="vaultNotice" class="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
        {{ vaultNotice }}
      </div>

      <div v-if="vaultConfigured" class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs">
        <div class="space-y-0.5">
          <p class="font-medium text-slate-800">
            登録状態:
            Stripe={{ vaultHasStripe ? '設定済み' : '未設定' }} /
            Etherscan={{ vaultHasEtherscan ? '設定済み' : '未設定' }} /
            電子版署名鍵={{ vaultHasDlSigningKey ? '設定済み' : '未設定' }}
          </p>
          <p class="text-[11px] text-slate-500">
            紐づけパスキー: {{ vaultPasskeys.find(p => p.credentialId === vaultBoundCredentialId)?.name || '登録済みパスキー' }}
          </p>
        </div>
        <button
          type="button"
          class="rounded border border-red-200 bg-white px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50"
          @click="handleDeletePaymentVault"
        >
          暗号化ボルトを削除
        </button>
      </div>

      <form class="space-y-3" @submit.prevent="handleSavePaymentVault">
        <div>
          <label class="mb-1 block text-xs font-medium text-slate-700">暗号化・復号に使うパスキー（単一選択・PRF 対応必須）</label>
          <select
            v-model="vaultSelectedCredentialId"
            class="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
            required
          >
            <option value="" disabled>パスキーを選択してください</option>
            <option v-for="pk in vaultPasskeys" :key="pk.id" :value="pk.credentialId">
              {{ pk.name }} ({{ pk.credentialId.slice(0, 12) }}...)
            </option>
          </select>
          <p v-if="vaultPasskeys.length === 0" class="mt-1 text-[11px] text-amber-700">
            パスキーが未登録です。先に「POS 端末・パスキー管理」からパスキーを登録してください。
          </p>
        </div>

        <div class="grid gap-3 sm:grid-cols-2">
          <div>
            <label class="mb-1 block text-xs font-medium text-slate-700">Stripe API キー（任意・Restricted Key `rk_live_...` 推奨）</label>
            <input
              v-model="vaultStripeInput"
              type="password"
              autocomplete="off"
              placeholder="rk_live_..."
              class="h-9 w-full rounded-lg border border-slate-200 px-3 font-mono text-xs"
            >
          </div>
          <div>
            <label class="mb-1 block text-xs font-medium text-slate-700">Etherscan API キー（任意）</label>
            <input
              v-model="vaultEtherscanInput"
              type="password"
              autocomplete="off"
              placeholder="Etherscan API Key"
              class="h-9 w-full rounded-lg border border-slate-200 px-3 font-mono text-xs"
            >
          </div>
        </div>

        <button
          type="submit"
          :disabled="vaultSaving || vaultPasskeys.length === 0"
          class="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {{ vaultSaving ? 'パスキー認証・暗号化中...' : 'パスキーで暗号化して保存' }}
        </button>
      </form>
    </section>

    <!-- 同人誌電子版 DL システム設定 -->
    <section class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-5">
      <div class="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 class="text-lg font-bold tracking-tight text-slate-900">同人誌電子版 DL システム設定</h2>
          <p class="mt-1 text-xs text-slate-500">
            Ed25519 署名鍵の生成（秘密鍵はパスキー暗号化ボルトへ保存、公開鍵は Cloudflare Workers D1 へ同期）、ダウンロード期限、R2/Workers 連携を設定します。
          </p>
        </div>
        <button
          type="button"
          :disabled="dlSyncing"
          class="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          @click="handleManualDigitalDlSync"
        >
          {{ dlSyncing ? '同期中...' : '今すぐ Workers / R2 へ同期' }}
        </button>
      </div>

      <div v-if="dlError" class="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
        {{ dlError }}
      </div>
      <div v-if="dlNotice" class="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
        {{ dlNotice }}
      </div>

      <form class="space-y-4" @submit.prevent="handleSaveDigitalDlSettings">
        <div class="grid gap-3 sm:grid-cols-2 text-xs">
          <div>
            <label class="mb-1 block font-medium text-slate-700">公開 DL サイト URL（レシート QR のベース URL）</label>
            <input v-model="dlForm.dlSiteUrl" type="url" placeholder="https://dl.example.com" class="h-9 w-full rounded-lg border border-slate-200 px-3 font-mono text-xs">
          </div>
          <div>
            <label class="mb-1 block font-medium text-slate-700">ダウンロード有効期限（発行日からの日数・既定 365 日）</label>
            <input v-model.number="dlForm.expireDays" type="number" min="1" max="3650" class="h-9 w-full rounded-lg border border-slate-200 px-3 text-xs">
          </div>
          <div>
            <label class="mb-1 block font-medium text-slate-700">最大ダウンロード回数（1 書籍あたり・既定 5 回）</label>
            <input v-model.number="dlForm.maxDownloads" type="number" min="1" max="100" class="h-9 w-full rounded-lg border border-slate-200 px-3 text-xs">
          </div>
          <div>
            <label class="mb-1 block font-medium text-slate-700">Cloudflare Workers 同期先ベース URL</label>
            <input v-model="dlForm.workerSyncUrl" type="url" placeholder="https://dl.example.com" class="h-9 w-full rounded-lg border border-slate-200 px-3 font-mono text-xs">
          </div>
          <div>
            <label class="mb-1 block font-medium text-slate-700">Workers 同期シークレット（HMAC-SHA256）</label>
            <div class="flex items-center gap-2">
              <span class="rounded bg-slate-100 px-2.5 py-2 text-xs font-medium text-slate-700">
                {{ dlHasWorkerSyncSecret ? '発行済み' : '未発行' }}
              </span>
              <button
                type="button"
                class="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                @click="handleGenerateWorkerSyncSecret"
              >
                {{ dlHasWorkerSyncSecret ? 'シークレットを再発行' : 'シークレットを発行' }}
              </button>
            </div>
          </div>
        </div>

        <div v-if="dlOneTimeSecret" class="rounded-lg border border-amber-300 bg-amber-50 p-3 space-y-2 text-xs">
          <p class="font-semibold text-amber-900">
            一度限りの表示です：以下をコピーして Cloudflare Workers の <code>SYNC_API_SECRET</code> に設定してください。
          </p>
          <div class="flex items-center gap-2">
            <code class="flex-1 overflow-x-auto rounded bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-900 border">{{ dlOneTimeSecret }}</code>
            <button
              type="button"
              class="rounded bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
              @click="handleCopyOneTimeSecret"
            >
              コピー
            </button>
          </div>
        </div>

        <div class="grid gap-3 sm:grid-cols-2 border-t pt-3 text-xs">
          <div>
            <label class="mb-1 block font-medium text-slate-700">Cloudflare R2 S3 エンドポイント</label>
            <input v-model="dlForm.r2Endpoint" type="url" placeholder="https://<account-id>.r2.cloudflarestorage.com" class="h-9 w-full rounded-lg border border-slate-200 px-3 font-mono text-xs">
          </div>
          <div>
            <label class="mb-1 block font-medium text-slate-700">R2 バケット名</label>
            <input v-model="dlForm.r2Bucket" type="text" placeholder="tarupos-dl-books" class="h-9 w-full rounded-lg border border-slate-200 px-3 font-mono text-xs">
          </div>
          <div>
            <label class="mb-1 block font-medium text-slate-700">R2 Access Key ID</label>
            <input v-model="dlForm.r2AccessKeyId" type="text" autocomplete="off" class="h-9 w-full rounded-lg border border-slate-200 px-3 font-mono text-xs">
          </div>
          <div>
            <label class="mb-1 block font-medium text-slate-700">
              R2 Secret Access Key {{ dlHasR2Secret ? '（設定済み・変更時のみ入力）' : '' }}
            </label>
            <input v-model="dlForm.r2SecretAccessKey" type="password" autocomplete="off" placeholder="••••••••" class="h-9 w-full rounded-lg border border-slate-200 px-3 font-mono text-xs">
          </div>
        </div>

        <div class="flex items-center gap-3">
          <button
            type="submit"
            :disabled="dlSaving"
            class="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60"
          >
            {{ dlSaving ? '保存中...' : '電子版 DL 設定を保存' }}
          </button>
          <span v-if="dlLastSyncedAt" class="text-[11px] text-slate-500">
            最終同期: {{ new Date(dlLastSyncedAt).toLocaleString('ja-JP') }}
          </span>
        </div>
      </form>

      <!-- Ed25519 署名鍵管理 -->
      <div class="border-t pt-4 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 class="text-sm font-semibold text-slate-900">Ed25519 署名鍵（通番 00001〜65535）</h3>
            <p class="text-[11px] text-slate-500">
              ブラウザ内で鍵ペアを生成し、秘密鍵はパスキー暗号化ボルトへ保存、公開鍵は Workers D1 へ同期します。
            </p>
          </div>
          <span v-if="dlActiveKeySeq" class="rounded-full bg-slate-900 px-2.5 py-0.5 text-[11px] font-semibold text-white">
            使用中の鍵: #{{ String(dlActiveKeySeq).padStart(5, '0') }}
          </span>
        </div>

        <form class="flex flex-wrap items-center gap-2" @submit.prevent="handleGenerateSigningKey">
          <input
            v-model="dlNewKeyLabel"
            type="text"
            maxlength="100"
            placeholder="鍵ラベル（例：C109 頒布用鍵）"
            class="h-9 min-w-[220px] flex-1 rounded-lg border border-slate-200 px-3 text-xs"
          >
          <button
            type="submit"
            :disabled="dlKeyGenerating || vaultPasskeys.length === 0"
            class="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {{ dlKeyGenerating ? '鍵生成・パスキー暗号化中...' : '+ 新規署名鍵を生成して保存' }}
          </button>
        </form>

        <div v-if="dlSigningKeys.length > 0" class="divide-y rounded-lg border border-slate-200 text-xs">
          <div
            v-for="k in dlSigningKeys"
            :key="k.id"
            class="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
          >
            <div>
              <span class="font-mono font-bold text-slate-900">#{{ String(k.keySeq).padStart(5, '0') }}</span>
              <span class="ml-2 font-medium text-slate-800">{{ k.label }}</span>
              <span
                class="ml-2 rounded-full px-2 py-0.5 text-[10px] font-semibold"
                :class="k.status === 'active' ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'"
              >
                {{ k.status === 'active' ? '有効' : '失効済み' }}
              </span>
              <p class="mt-0.5 font-mono text-[10px] text-slate-500">公開鍵: {{ k.publicKey }}</p>
            </div>
            <button
              v-if="k.status === 'active'"
              type="button"
              class="rounded border border-red-200 px-2.5 py-1 text-[11px] font-medium text-red-600 hover:bg-red-50"
              @click="handleRevokeSigningKey(k.keySeq)"
            >
              失効
            </button>
          </div>
        </div>
      </div>

      <!-- テスト用 DL QR コード生成（パスキー復号署名） -->
      <div class="border-t pt-4 space-y-3">
        <div>
          <h3 class="text-sm font-semibold text-slate-900">テスト用 DL QR コード生成（パスキー復号署名）</h3>
          <p class="text-[11px] text-slate-500">
            パスキー認証で秘密鍵をブラウザ内復号し、レシート印字と同一仕様（Ed25519 / 誤り訂正レベル M）のテスト QR コードを生成します。秘密鍵やトークンはサーバーへ送信されません。
          </p>
        </div>

        <div v-if="dlEligibleItems.length === 0" class="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-500">
          電子版 DL が有効な商品がありません。「商品・DEPT 管理」で電子版 DL を有効にしてください。
        </div>
        <div v-else class="space-y-3">
          <div class="flex flex-wrap gap-2">
            <label
              v-for="item in dlEligibleItems"
              :key="item.id"
              class="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs hover:bg-slate-100"
            >
              <input
                type="checkbox"
                :checked="dlTestSelectedSeqs.includes(item.digitalDlSeq)"
                @change="toggleTestItemSeq(item.digitalDlSeq, ($event.target as HTMLInputElement).checked)"
              >
              <span class="font-mono font-semibold text-slate-700">#{{ String(item.digitalDlSeq).padStart(4, '0') }}</span>
              <span class="text-slate-900">{{ item.name }}</span>
            </label>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <button
              type="button"
              :disabled="dlTestGenerating || dlTestSelectedSeqs.length === 0 || !vaultHasDlSigningKey"
              class="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              @click="handleGenerateTestDlQr"
            >
              {{ dlTestGenerating ? 'パスキー復号・署名中...' : 'パスキー認証してテスト QR を生成' }}
            </button>
            <button
              v-if="dlTestQrDataUrl"
              type="button"
              class="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              @click="clearTestQr"
            >
              表示をクリア
            </button>
          </div>

          <div
            v-if="dlTestQrDataUrl && dlTestSignedUrl"
            class="flex flex-col items-start gap-4 rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 sm:flex-row sm:items-center"
          >
            <img
              :src="dlTestQrDataUrl"
              alt="テスト用電子版 DL QR コード"
              class="h-48 w-48 rounded-lg border border-slate-200 bg-white p-2 shadow-xs"
            >
            <div class="min-w-0 flex-1 space-y-2 text-xs">
              <p class="font-semibold text-slate-900">
                生成完了（署名鍵 #{{ String(dlTestKeySeqUsed ?? 0).padStart(5, '0') }} / 誤り訂正レベル M）
              </p>
              <code class="block max-w-full break-all rounded border border-slate-200 bg-white p-2 font-mono text-[11px] text-slate-700">
                {{ dlTestSignedUrl }}
              </code>
              <div class="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  class="rounded bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
                  @click="handleCopyTestDlUrl"
                >
                  URL をコピー
                </button>
                <a
                  :href="dlTestSignedUrl"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  新しいタブで開く →
                </a>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- システム設定：Mock モード切替 -->
    <section class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div class="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 class="text-xl font-bold tracking-tight text-slate-900">システム設定</h1>
          <p class="mt-1 text-sm text-slate-500">
            Mock モードを有効にすると、今後実装予定の画面（商品・売上分析・POS設定配信モック等）をサイドバーおよびこの画面に表示します。
          </p>
        </div>
        <label class="inline-flex cursor-pointer items-center gap-3">
          <span class="text-xs font-semibold text-slate-700">
            Mock モード: {{ mockMode ? 'ON' : 'OFF' }}
          </span>
          <input
            type="checkbox"
            :checked="mockMode"
            class="h-5 w-5 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
            @change="setMockMode(($event.target as HTMLInputElement).checked)"
          >
        </label>
      </div>
    </section>

    <div v-if="mockMode" class="space-y-6">
    <div class="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
      <div>
        <h1 class="text-2xl font-bold tracking-tight text-slate-900">POS設定配信</h1>
        <p class="mt-1 text-sm text-slate-500">
          店舗設定・レジ端末別ハードウェア設定・共通設定の編集と配信用 JSON 出力（将来 API 連携予定）
        </p>
      </div>
      <NuxtLink
        to="/login"
        class="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
      >
        OAuth2ログイン画面 →
      </NuxtLink>
    </div>

    <div class="flex flex-wrap gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1 w-fit">
      <button
        type="button"
        class="rounded-md px-3.5 py-1.5 text-xs font-medium transition"
        :class="activeTab === 'stores' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'"
        @click="activeTab = 'stores'"
      >
        店舗設定 (StoreInfo)
      </button>
      <button
        type="button"
        class="rounded-md px-3.5 py-1.5 text-xs font-medium transition"
        :class="activeTab === 'terminals' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'"
        @click="activeTab = 'terminals'"
      >
        端末プロファイル (レジ別)
      </button>
      <button
        type="button"
        class="rounded-md px-3.5 py-1.5 text-xs font-medium transition"
        :class="activeTab === 'common' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'"
        @click="activeTab = 'common'"
      >
        共通設定・Discord
      </button>
      <button
        type="button"
        class="rounded-md px-3.5 py-1.5 text-xs font-medium transition"
        :class="activeTab === 'payload' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'"
        @click="activeTab = 'payload'"
      >
        配信 JSON プレビュー
      </button>
    </div>

    <!-- Stores -->
    <div v-if="activeTab === 'stores'" class="grid gap-4 md:grid-cols-2">
      <section v-for="store in circles" :key="store.id" class="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
        <div class="flex items-center justify-between">
          <h2 class="text-sm font-semibold text-slate-900">{{ store.name }}</h2>
          <StatusBadge :label="`storeId: ${store.id}`" />
        </div>
        <div>
          <label class="mb-1 block text-[11px] font-medium text-slate-500">店舗名</label>
          <input v-model="store.name" type="text" class="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm" />
        </div>
        <div class="grid gap-3 sm:grid-cols-2">
          <div>
            <label class="mb-1 block text-[11px] font-medium text-slate-500">デフォルトレジ番号</label>
            <input v-model="store.registerId" type="text" class="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm" />
          </div>
          <div>
            <label class="mb-1 block text-[11px] font-medium text-slate-500">メールアドレス</label>
            <input v-model="store.mailAddr" type="email" class="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm" />
          </div>
        </div>
        <div>
          <label class="mb-1 block text-[11px] font-medium text-slate-500">レシートヘッダー</label>
          <input v-model="store.headerMessage" type="text" class="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm" />
        </div>
        <div>
          <label class="mb-1 block text-[11px] font-medium text-slate-500">レシートフッター</label>
          <input v-model="store.footerMessage" type="text" class="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm" />
        </div>
      </section>
    </div>

    <!-- Terminal Profiles -->
    <div v-else-if="activeTab === 'terminals'" class="space-y-4">
      <form class="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-4" @submit.prevent="submitTerminal">
        <select v-model="newTerminal.storeId" class="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm">
          <option v-for="c in circles" :key="c.id" :value="c.id">{{ c.name }}</option>
        </select>
        <input v-model="newTerminal.registerId" type="text" placeholder="レジ#" class="h-9 w-20 rounded-lg border border-slate-200 px-3 text-sm" />
        <input v-model="newTerminal.name" type="text" placeholder="端末プロファイル名（例: サブレジ iPad）" class="h-9 min-w-[200px] flex-1 rounded-lg border border-slate-200 px-3 text-sm" />
        <button type="submit" class="h-9 rounded-lg bg-slate-900 px-4 text-xs font-medium text-white hover:bg-slate-800">+ 端末追加</button>
      </form>

      <section v-for="profile in terminalProfiles" :key="profile.id" class="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-2">
            <h2 class="text-sm font-semibold text-slate-900">{{ profile.name }}</h2>
            <StatusBadge :label="`レジ #${profile.registerId}`" variant="info" />
          </div>
          <button type="button" class="text-xs font-medium text-red-600 hover:underline" @click="deleteTerminalProfile(profile.id)">削除</button>
        </div>

        <div class="grid gap-4 md:grid-cols-2 text-xs">
          <div class="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3.5">
            <label class="flex items-center justify-between font-semibold text-slate-800">
              <span>自動釣銭機 (cashChanger)</span>
              <input v-model="profile.cashChanger.enabled" type="checkbox" class="rounded border-slate-300" />
            </label>
            <input v-model="profile.cashChanger.endpoint" type="text" placeholder="ws://localhost:28080" class="h-8 w-full rounded border border-slate-200 bg-white px-2.5 font-mono text-xs" />
          </div>

          <div class="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3.5">
            <label class="flex items-center justify-between font-semibold text-slate-800">
              <span>Stripe決済端末 (stripeCredit)</span>
              <input v-model="profile.stripeCredit.enabled" type="checkbox" class="rounded border-slate-300" />
            </label>
            <input v-model="profile.stripeCredit.endpoint" type="text" placeholder="WSエンドポイント" class="h-8 w-full rounded border border-slate-200 bg-white px-2.5 font-mono text-xs" />
            <input v-model="profile.stripeCredit.readerId" type="text" placeholder="リーダーID (tmr_...)" class="h-8 w-full rounded border border-slate-200 bg-white px-2.5 font-mono text-xs" />
            <div class="flex gap-1.5">
              <input
                v-model="profile.stripeCredit.apiKey"
                :type="visibleApiKeys[profile.id] ? 'text' : 'password'"
                autocomplete="off"
                placeholder="Stripe APIキー (sk_... / rk_...)"
                class="h-8 flex-1 rounded border border-slate-200 bg-white px-2.5 font-mono text-xs"
              />
              <button
                type="button"
                class="h-8 shrink-0 rounded border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100"
                @click="toggleApiKeyVisibility(profile.id)"
              >
                {{ visibleApiKeys[profile.id] ? '非表示' : '表示' }}
              </button>
            </div>
            <p class="text-[10px] text-slate-400">
              ※ POS側では flutter_secure_storage への保存を想定（本番運用では暗号化・TLS通信必須）
            </p>
          </div>

          <div class="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3.5">
            <label class="flex items-center justify-between font-semibold text-slate-800">
              <span>レシートプリンタ (receiptPrinter)</span>
              <input v-model="profile.receiptPrinter.enabled" type="checkbox" class="rounded border-slate-300" />
            </label>
            <input v-model="profile.receiptPrinter.baseUrl" type="text" placeholder="http://localhost:8000" class="h-8 w-full rounded border border-slate-200 bg-white px-2.5 font-mono text-xs" />
            <div class="flex gap-2">
              <select v-model="profile.receiptPrinter.paperSize" class="h-8 rounded border border-slate-200 bg-white px-2 text-xs">
                <option value="80mm">80mm</option>
                <option value="58mm">58mm</option>
              </select>
              <input v-model="profile.receiptPrinter.endpoint80mm" type="text" placeholder="80mm path" class="h-8 flex-1 rounded border border-slate-200 bg-white px-2 font-mono text-xs" />
            </div>
          </div>

          <div class="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3.5">
            <label class="flex items-center justify-between font-semibold text-slate-800">
              <span>バーコードスキャナ (barcodeScanner)</span>
              <input v-model="profile.barcodeScanner.enabled" type="checkbox" class="rounded border-slate-300" />
            </label>
            <input v-model="profile.barcodeScanner.port" type="text" placeholder="COM3 / /dev/tty..." class="h-8 w-full rounded border border-slate-200 bg-white px-2.5 font-mono text-xs" />
            <input v-model="profile.barcodeScanner.options" type="text" placeholder="接続オプション" class="h-8 w-full rounded border border-slate-200 bg-white px-2.5 font-mono text-xs" />
          </div>
        </div>
      </section>
    </div>

    <!-- Common Settings -->
    <div v-else-if="activeTab === 'common'" class="space-y-4">
      <section class="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <h2 class="text-sm font-semibold text-slate-900">ログアウト / セルフレジ / サウンド</h2>
        <div class="grid gap-4 sm:grid-cols-3">
          <div>
            <label class="mb-1 block text-xs font-medium text-slate-700">自動ログアウト（分 / 0で無効）</label>
            <input v-model.number="commonSettings.autoLogoutMinutes" type="number" min="0" class="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm tabular-nums" />
          </div>
          <div>
            <label class="mb-1 block text-xs font-medium text-slate-700">セルフレジUIパターン</label>
            <select v-model="commonSettings.selfCheckoutPattern" class="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm">
              <option value="standard">standard</option>
              <option value="simple">simple</option>
            </select>
          </div>
          <label class="flex items-center gap-2 pt-6 text-xs font-medium text-slate-700">
            <input v-model="commonSettings.soundEnabled" type="checkbox" class="rounded border-slate-300" />
            操作音・呼出音を有効化
          </label>
        </div>
      </section>

      <section class="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
        <h2 class="text-sm font-semibold text-slate-900">Discord Webhook 通知（5チャンネル）</h2>
        <div class="grid gap-3 md:grid-cols-2 text-xs">
          <div>
            <label class="mb-1 block font-medium text-slate-600">取引通知</label>
            <input v-model="commonSettings.discordWebhooks.sales" type="url" placeholder="https://discord.com/api/webhooks/..." class="h-9 w-full rounded-lg border border-slate-200 px-3 font-mono text-xs" />
          </div>
          <div>
            <label class="mb-1 block font-medium text-slate-600">返品通知</label>
            <input v-model="commonSettings.discordWebhooks.refund" type="url" placeholder="https://discord.com/api/webhooks/..." class="h-9 w-full rounded-lg border border-slate-200 px-3 font-mono text-xs" />
          </div>
          <div>
            <label class="mb-1 block font-medium text-slate-600">エラー通知</label>
            <input v-model="commonSettings.discordWebhooks.error" type="url" placeholder="https://discord.com/api/webhooks/..." class="h-9 w-full rounded-lg border border-slate-200 px-3 font-mono text-xs" />
          </div>
          <div>
            <label class="mb-1 block font-medium text-slate-600">スタッフ呼出通知</label>
            <input v-model="commonSettings.discordWebhooks.staffCall" type="url" placeholder="https://discord.com/api/webhooks/..." class="h-9 w-full rounded-lg border border-slate-200 px-3 font-mono text-xs" />
          </div>
          <div class="md:col-span-2">
            <label class="mb-1 block font-medium text-slate-600">点検・釣銭機補充回収通知</label>
            <input v-model="commonSettings.discordWebhooks.inspection" type="url" placeholder="https://discord.com/api/webhooks/..." class="h-9 w-full rounded-lg border border-slate-200 px-3 font-mono text-xs" />
          </div>
        </div>
      </section>
    </div>

    <!-- JSON Payload Preview -->
    <div v-else class="space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <p class="text-xs text-slate-500">
          全マスタ・共通設定・端末プロファイルを将来の同期 API レスポンス想定形式で出力します。
        </p>
        <div class="flex gap-2">
          <button type="button" class="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50" @click="copyJson">
            JSON コピー
          </button>
          <button type="button" class="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800" @click="downloadJson">
            JSON ダウンロード
          </button>
        </div>
      </div>

      <div v-if="copyFeedback" class="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
        {{ copyFeedback }}
      </div>

      <pre class="max-h-[560px] overflow-auto rounded-xl border border-slate-800 bg-slate-950 p-4 font-mono text-[11px] leading-relaxed text-slate-100">{{ payloadJson }}</pre>
    </div>
    </div>
  </div>
</template>
