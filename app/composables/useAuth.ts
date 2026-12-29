import { computed, ref } from 'vue'
import type PocketBase from 'pocketbase'
import { getAuthErrorMessage, getUserDisplayName, type AuthUserRecord } from '~/utils/auth'

export function createAuthState(pb: PocketBase) {
  const user = ref<AuthUserRecord | null>(
    pb.authStore.isValid ? (pb.authStore.record as AuthUserRecord | null) : null,
  )
  const isAuthenticated = computed(() => user.value !== null)
  const displayName = computed(() => getUserDisplayName(user.value))
  const isLoading = ref(false)
  const error = ref<string | null>(null)

  const syncFromStore = () => {
    user.value = pb.authStore.isValid ? (pb.authStore.record as AuthUserRecord | null) : null
  }

  pb.authStore.onChange(() => {
    syncFromStore()
  })

  const loginWithGoogle = async (): Promise<boolean> => {
    isLoading.value = true
    error.value = null
    try {
      await pb.collection('users').authWithOAuth2({ provider: 'google' })
      syncFromStore()
      return true
    } catch (err) {
      error.value = getAuthErrorMessage(err)
      syncFromStore()
      return false
    } finally {
      isLoading.value = false
    }
  }

  const logout = () => {
    pb.authStore.clear()
    user.value = null
    error.value = null
  }

  return {
    user,
    isAuthenticated,
    displayName,
    isLoading,
    error,
    loginWithGoogle,
    logout,
  }
}

export function useAuth() {
  const { $pb } = useNuxtApp()
  return createAuthState($pb)
}
