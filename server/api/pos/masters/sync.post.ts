import { createDrizzleCustomerDisplayRepository } from '../../../db/customerDisplayRepository'
import { getOrInitDigitalDlSettings } from '../../../db/digitalDlRepository'
import {
  createDrizzleAccountMasterRepository,
  createDrizzleStoreMasterRepository,
} from '../../../db/masterRepositories'
import { createDrizzleReservationRepository } from '../../../db/reservationRepository'
import {
  getCommonSettingsForUser,
  listActiveTaxRatesForUser,
  replaceTaxRatesFromPosPush,
  upsertCommonSettingsForUser,
} from '../../../db/taxAndCommonRepository'
import {
  getCustomerDisplayForUser,
  updateCustomerDisplaySettingsForUser,
} from '../../../services/customerDisplayService'
import { posMasterPushSchema } from '../../../services/posMasterPushSchema'
import { applyPosMasterPush, computePosMastersEtag } from '../../../services/posMasterPushService'
import { listReservationsForUser } from '../../../services/reservationService'
import { parseWithValidation } from '../../../services/validationSchemas'
import { toH3Error } from '../../../utils/httpError'
import { requireAuthUser } from '../../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, {
      requiredScopes: ['pos:stores:read'],
    })
    const rawBody = await readBody(event)
    const validated = parseWithValidation(posMasterPushSchema, rawBody ?? {})

    const accountRepo = createDrizzleAccountMasterRepository()
    const storeRepo = createDrizzleStoreMasterRepository()
    const cdRepo = createDrizzleCustomerDisplayRepository()
    const { payload: basePayload } = await applyPosMasterPush(
      accountRepo,
      storeRepo,
      authUser.userId,
      validated,
    )

    if (validated.accountMasters.taxRates.length > 0) {
      await replaceTaxRatesFromPosPush(authUser.userId, validated.accountMasters.taxRates)
    }
    if (validated.accountMasters.commonSettings) {
      await upsertCommonSettingsForUser(
        authUser.userId,
        validated.accountMasters.commonSettings,
        { preservePaymentServerEndpointIfNull: true },
      )
    }
    if (validated.storeMasters.customerDisplay) {
      await updateCustomerDisplaySettingsForUser(
        cdRepo,
        authUser.userId,
        validated.storeId,
        validated.storeMasters.customerDisplay,
      )
    }

    const reservationRepo = createDrizzleReservationRepository()
    const [taxRates, commonSettings, digitalDlSettings, customerDisplay, reservations] = await Promise.all([
      listActiveTaxRatesForUser(authUser.userId),
      getCommonSettingsForUser(authUser.userId),
      getOrInitDigitalDlSettings(authUser.userId),
      getCustomerDisplayForUser(cdRepo, authUser.userId, validated.storeId),
      listReservationsForUser(reservationRepo, authUser.userId, validated.storeId),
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
    return payload
  } catch (err) {
    throw toH3Error(err)
  }
})
