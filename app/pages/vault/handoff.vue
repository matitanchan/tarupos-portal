<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import {
  base64UrlToBytes,
  bytesToBase64Url,
  computeHandoffSasCode,
  decryptVaultPayload,
  encryptHandoffPayload,
  evaluatePasskeyPrf,
  isAllowedVaultHandoffRedirect,
} from '~/utils/paymentVaultCrypto'

definePageMeta({ layout: false })

interface VaultGetResponse {
  userId: string
  rpId: string
  dlSiteUrl?: string
  passkeys: Array<{ id: string; name: string; credentialId: string }>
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
}

const route = useRoute()

const stateParam = computed(() => String(route.query.state || '').trim())
const pubParam = computed(() => String(route.query.pub || '').trim())
const redirectParam = computed(() => String(route.query.redirect || '').trim())

const loading = ref(true)
const sending = ref(false)
const completed = ref(false)
const needsLogin = ref(false)
const sasConfirmed = ref(false)
const sasCode = ref<string | null>(null)
const errorMessage = ref<string | null>(null)
const vaultInfo = ref<VaultGetResponse | null>(null)

const posPubRaw = ref<Uint8Array | null>(null)

const boundPasskeyName = computed(() => {
  const credId = vaultInfo.value?.vault.credentialId
  if (!credId) return 'パスキー'
  return vaultInfo.value?.passkeys.find(p => p.credentialId === credId)?.name || '登録済みパスキー'
})

const init = async () => {
  loading.value = true
  errorMessage.value = null
  try {
    if (!stateParam.value || stateParam.value.length < 16) {
      throw new Error('不正なリクエストです（state が不足しています）。')
    }
    if (!isAllowedVaultHandoffRedirect(redirectParam.value)) {
      throw new Error('許可されていない転送先 URL です。taruPOS アプリから操作をやり直してください。')
    }
    const pubBytes = base64UrlToBytes(pubParam.value)
    if (pubBytes.byteLength !== 65 || pubBytes[0] !== 0x04) {
      throw new Error('POS 端末の一時公開鍵が不正です。')
    }
    posPubRaw.value = pubBytes
    sasCode.value = await computeHandoffSasCode(pubBytes, stateParam.value)

    try {
      vaultInfo.value = await $fetch<VaultGetResponse>('/api/payment-vault')
    } catch (err: any) {
      if (err?.statusCode === 401 || err?.status === 401) {
        needsLogin.value = true
        return
      }
      throw err
    }
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || err?.message || '初期化に失敗しました。'
  } finally {
    loading.value = false
  }
}

const handleAuthenticateAndSend = async () => {
  if (!vaultInfo.value?.vault.configured || !posPubRaw.value) return
  if (!sasConfirmed.value) return

  sending.value = true
  errorMessage.value = null
  try {
    const v = vaultInfo.value.vault
    if (!v.credentialId || !v.prfSalt || !v.iv || !v.ciphertext) {
      throw new Error('暗号化ボルトのデータが不完全です。')
    }

    // 1. 同一パスキーで WebAuthn PRF 認証（UV 必須）
    const prfOutput = await evaluatePasskeyPrf({
      rpId: vaultInfo.value.rpId,
      credentialId: v.credentialId,
      prfSalt: base64UrlToBytes(v.prfSalt),
    })

    // 2. ブラウザ内でのみ復号
    const secrets = await decryptVaultPayload({
      prfOutput,
      prfSalt: v.prfSalt,
      iv: v.iv,
      ciphertext: v.ciphertext,
      userId: vaultInfo.value.userId,
      credentialId: v.credentialId,
    })

    // 3. taruPOS の一回限り ECDH P-256 公開鍵で再暗号化
    // 最新の管理画面 DL サイト URL を優先してペイロードへ補完する
    const mergedSecrets = {
      ...secrets,
      dlSiteUrl:
        (vaultInfo.value.dlSiteUrl || '').trim() ||
        (secrets.dlSiteUrl || '').trim(),
    }
    const envelope = await encryptHandoffPayload({
      posPubKeyRaw: posPubRaw.value,
      state: stateParam.value,
      payload: mergedSecrets,
    })

    // 4. Desktop (127.0.0.1 POST) または Mobile (tarupos://#fragment) へ安全送信
    if (redirectParam.value === 'tarupos://vault/callback') {
      const encoded = bytesToBase64Url(new TextEncoder().encode(JSON.stringify(envelope)))
      window.location.href = `tarupos://vault/callback#${encoded}`
      completed.value = true
    } else {
      const res = await fetch(redirectParam.value, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(envelope),
      })
      if (!res.ok) {
        throw new Error(`taruPOS への送信に失敗しました (HTTP ${res.status})。`)
      }
      completed.value = true
    }
  } catch (err: any) {
    errorMessage.value = err?.message || 'パスキー認証または鍵の送信に失敗しました。'
  } finally {
    sending.value = false
  }
}

const loginUrl = computed(() => `/login?redirect=${encodeURIComponent(route.fullPath)}`)

onMounted(init)
</script>

<template>
  <div class="min-h-screen bg-slate-50 flex items-center justify-center p-4">
    <div class="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5">
      <div>
        <p class="text-xs font-semibold text-blue-600">taruPOS Portal — パスキー E2EE 鍵受け渡し</p>
        <h1 class="mt-1 text-xl font-bold text-slate-900">API キー・電子書籍署名鍵を POS へ送信</h1>
      </div>

      <div v-if="loading" class="py-6 text-center text-sm text-slate-500">
        読み込み中...
      </div>

      <div v-else-if="needsLogin" class="space-y-4">
        <p class="text-sm text-slate-600">
          決済 API キーを復号するには、まず taruPOS Portal にログインしてください。
        </p>
        <NuxtLink
          :to="loginUrl"
          class="block w-full rounded-lg bg-slate-900 px-4 py-2.5 text-center text-sm font-semibold text-white hover:bg-slate-800"
        >
          ログイン画面へ進む
        </NuxtLink>
      </div>

      <div v-else-if="completed" class="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
        <p class="text-sm font-bold text-emerald-900">暗号化済みキーを taruPOS へ送信しました</p>
        <p class="text-xs text-emerald-800">
          taruPOS アプリ画面に戻って保存完了を確認してください。このタブは閉じて問題ありません。
        </p>
      </div>

      <template v-else>
        <div v-if="errorMessage" class="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
          {{ errorMessage }}
        </div>

        <div
          v-if="vaultInfo && !vaultInfo.vault.configured"
          class="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900"
        >
          <p class="font-semibold">決済 API キーがまだ登録されていません。</p>
          <p>システム設定画面からパスキーで暗号化して登録してください。</p>
          <NuxtLink to="/settings" class="inline-block font-semibold underline">
            システム設定を開く →
          </NuxtLink>
        </div>

        <template v-else-if="vaultInfo && sasCode">
          <div class="rounded-xl border-2 border-blue-200 bg-blue-50/70 p-4 text-center space-y-1.5">
            <p class="text-xs font-semibold text-blue-900">確認コード（taruPOS 画面と照合してください）</p>
            <p class="font-mono text-3xl font-extrabold tracking-widest text-blue-900">
              {{ sasCode }}
            </p>
          </div>

          <div class="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 space-y-1">
            <p>使用パスキー: <span class="font-semibold text-slate-900">{{ boundPasskeyName }}</span></p>
            <p>
              含まれるキー:
              <span v-if="vaultInfo.vault.hasStripeApiKey" class="mr-2 font-semibold text-slate-900">Stripe</span>
              <span v-if="vaultInfo.vault.hasEtherscanApiKey" class="mr-2 font-semibold text-slate-900">Etherscan</span>
              <span v-if="vaultInfo.vault.hasDlSigningKey" class="font-semibold text-slate-900">電子書籍署名鍵</span>
              <span
                v-if="!vaultInfo.vault.hasStripeApiKey && !vaultInfo.vault.hasEtherscanApiKey && !vaultInfo.vault.hasDlSigningKey"
                class="text-slate-400"
              >なし</span>
            </p>
          </div>

          <label class="flex items-start gap-2.5 rounded-lg border border-slate-200 p-3 text-xs text-slate-700 cursor-pointer">
            <input v-model="sasConfirmed" type="checkbox" class="mt-0.5 h-4 w-4 rounded border-slate-300">
            <span>taruPOS 画面に表示されている 6 桁の確認コード（<strong>{{ sasCode }}</strong>）と一致していることを確認しました。</span>
          </label>

          <button
            type="button"
            :disabled="!sasConfirmed || sending"
            class="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            @click="handleAuthenticateAndSend"
          >
            {{ sending ? 'パスキー認証・暗号化送信中...' : 'パスキー認証して POS へ安全に送信' }}
          </button>
        </template>
      </template>
    </div>
  </div>
</template>
