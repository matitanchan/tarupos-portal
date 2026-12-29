import { ref } from 'vue'
import { createPortalAuthClient } from '~/utils/authClient'

export interface PortalMeUser {
  id: string
  email: string
  name: string
  passkeyRole: 'admin' | 'pos_terminal' | null
  passkeyRegistered: boolean
}

export interface PortalLiveStore {
  id: string
  storeName: string
}

const MOCK_MODE_STORAGE_KEY = 'tarupos_mock_mode'

export function usePortalSession() {
  const mockMode = useState<boolean>('portal-mock-mode', () => false)
  const mockModeInitialized = useState<boolean>('portal-mock-mode-init', () => false)
  const currentUser = useState<PortalMeUser | null>('portal-current-user', () => null)
  const liveStores = useState<PortalLiveStore[]>('portal-live-stores', () => [])
  const selectedStoreId = useState<string>('portal-selected-store-id', () => 'all')
  const isFetchingUser = ref(false)

  const syncSelectedStore = (stores: PortalLiveStore[]) => {
    liveStores.value = stores
    if (stores.length === 0) {
      selectedStoreId.value = 'all'
      return
    }
    if (selectedStoreId.value !== 'all' && !stores.some(s => s.id === selectedStoreId.value)) {
      selectedStoreId.value = 'all'
    }
  }

  const refreshLiveStores = async () => {
    const storesRes = await $fetch<{ stores: PortalLiveStore[] }>('/api/stores').catch(() => null)
    if (storesRes) {
      syncSelectedStore(storesRes.stores)
    }
  }

  const initMockModeFromStorage = () => {
    if (mockModeInitialized.value || typeof window === 'undefined') return
    mockModeInitialized.value = true
    mockMode.value = window.localStorage.getItem(MOCK_MODE_STORAGE_KEY) === 'true'
  }

  const setMockMode = (enabled: boolean) => {
    mockMode.value = enabled
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(MOCK_MODE_STORAGE_KEY, enabled ? 'true' : 'false')
    }
  }

  const fetchCurrentUser = async () => {
    if (isFetchingUser.value) return
    isFetchingUser.value = true
    try {
      const me = await $fetch<PortalMeUser>('/api/me')
      currentUser.value = me
      await refreshLiveStores()
    } catch {
      currentUser.value = null
      liveStores.value = []
      selectedStoreId.value = ''
    } finally {
      isFetchingUser.value = false
    }
  }

  const logout = async () => {
    try {
      const authClient = createPortalAuthClient()
      await authClient.signOut()
    } catch {
      // ignore
    } finally {
      currentUser.value = null
      liveStores.value = []
      selectedStoreId.value = ''
      await navigateTo('/login')
    }
  }

  return {
    mockMode,
    currentUser,
    liveStores,
    selectedStoreId,
    refreshLiveStores,
    initMockModeFromStorage,
    setMockMode,
    fetchCurrentUser,
    logout,
  }
}
