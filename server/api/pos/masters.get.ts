import { createDrizzleCustomerDisplayRepository } from '../../db/customerDisplayRepository'
import { getOrInitDigitalDlSettings } from '../../db/digitalDlRepository'
import {
  createDrizzleAccountMasterRepository,
  createDrizzleStoreMasterRepository,
} from '../../db/masterRepositories'
import { createDrizzleReservationRepository } from '../../db/reservationRepository'
import {
  getCommonSettingsForUser,
  listActiveTaxRatesForUser,
} from '../../db/taxAndCommonRepository'
import { getCustomerDisplayForUser } from '../../services/customerDisplayService'
import { computePosMastersEtag } from '../../services/posMasterPushService'
import { listReservationsForUser } from '../../services/reservationService'
import { buildPosMastersPayload } from '../../services/storeMasterService'
import { assertValidUuid } from '../../services/validationSchemas'
import { toH3Error } from '../../utils/httpError'
import { requireAuthUser } from '../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, {
      requiredScopes: ['pos:stores:read'],
    })
    const query = getQuery(event)
    const storeId = assertValidUuid(
      typeof query.storeId === 'string' ? query.storeId : undefined,
      'storeId',
    )

    const accountRepo = createDrizzleAccountMasterRepository()
    const storeRepo = createDrizzleStoreMasterRepository()
    const cdRepo = createDrizzleCustomerDisplayRepository()
    const reservationRepo = createDrizzleReservationRepository()
    const [basePayload, taxRates, commonSettings, digitalDlSettings, customerDisplay, reservations] =
      await Promise.all([
        buildPosMastersPayload(accountRepo, storeRepo, authUser.userId, storeId),
        listActiveTaxRatesForUser(authUser.userId),
        getCommonSettingsForUser(authUser.userId),
        getOrInitDigitalDlSettings(authUser.userId),
        getCustomerDisplayForUser(cdRepo, authUser.userId, storeId),
        listReservationsForUser(reservationRepo, authUser.userId, storeId),
      ])
    const payload = {
      ...basePayload,
      accountMasters: {
        ...basePayload.accountMasters,
        taxRates,
        commonSettings: {
          ...commonSettings,
          digitalDlExpireDays: digitalDlSettings.expireDays ?? 365,
          digitalDlMaxDownloads: digitalDlSettings.maxDownloads ?? 5,
        },
      },
      storeMasters: {
        ...basePayload.storeMasters,
        customerDisplay,
        reservations,
      },
    }
    const etag = computePosMastersEtag(payload)

    setHeader(event, 'ETag', `"${etag}"`)
    setHeader(event, 'Cache-Control', 'no-store')

    const ifNoneMatch = getHeader(event, 'if-none-match')?.replace(/^W\//, '').replace(/"/g, '').trim()
    if (ifNoneMatch && ifNoneMatch === etag) {
      setResponseStatus(event, 304)
      return null
    }

    return payload
  } catch (err) {
    throw toH3Error(err)
  }
})
