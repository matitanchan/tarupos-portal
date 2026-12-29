import { resolveRouteGuardRedirect } from '~/utils/routeGuard'

export default defineNuxtRouteMiddleware(async (to) => {
  const normalizedPath = to.path.replace(/\/+$/, '') || '/'
  if (normalizedPath === '/login') {
    return
  }

  let currentUser: {
    passkeyRegistered: boolean
    passkeyRole?: 'admin' | 'pos_terminal' | null
  } | null = null
  try {
    const fetchFn = import.meta.server ? useRequestFetch() : $fetch
    const me = await fetchFn<{
      passkeyRegistered?: boolean
      passkeyRole?: 'admin' | 'pos_terminal' | null
    }>('/api/me')
    if (me) {
      currentUser = {
        passkeyRegistered: Boolean(me.passkeyRegistered),
        passkeyRole: me.passkeyRole ?? 'pos_terminal',
      }
    }
  } catch {
    currentUser = null
  }

  const redirectTarget = resolveRouteGuardRedirect({
    path: to.path,
    fullPath: to.fullPath,
    user: currentUser,
  })
  if (redirectTarget && redirectTarget !== to.fullPath) {
    return navigateTo(redirectTarget)
  }
})
