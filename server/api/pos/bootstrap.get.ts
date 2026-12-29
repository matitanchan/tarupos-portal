import { createDrizzleStoreEventRepository, createDrizzleTerminalRepository } from '../../db'
import { listBootstrapForUser } from '../../services/storeEventService'
import { registerTerminalForUser } from '../../services/terminalService'
import { assertValidUuid } from '../../services/validationSchemas'
import { toH3Error } from '../../utils/httpError'
import { requireAuthUser } from '../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, {
      requiredScopes: ['pos:stores:read', 'pos:events:read', 'pos:terminals:register'],
    })
    const query = getQuery(event)
    const rawDeviceUid = typeof query.deviceUid === 'string' ? query.deviceUid.trim() : ''
    const deviceUid = rawDeviceUid ? assertValidUuid(rawDeviceUid, 'deviceUid') : ''

    const termRepo = createDrizzleTerminalRepository()
    const terminal = deviceUid
      ? await registerTerminalForUser(termRepo, {
          userId: authUser.userId,
          deviceUid,
        })
      : null

    const storeEventRepo = createDrizzleStoreEventRepository()
    const { stores, events } = await listBootstrapForUser(storeEventRepo, authUser.userId)

    return {
      user: {
        id: authUser.userId,
        email: authUser.email,
        name: authUser.name,
      },
      terminal,
      stores,
      events,
      syncedAt: new Date().toISOString(),
    }
  } catch (err) {
    throw toH3Error(err)
  }
})
