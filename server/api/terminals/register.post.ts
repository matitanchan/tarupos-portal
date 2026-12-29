import { createDrizzleTerminalRepository } from '../../db'
import { registerTerminalForUser } from '../../services/terminalService'
import { parseWithValidation, terminalRegisterSchema } from '../../services/validationSchemas'
import { toH3Error } from '../../utils/httpError'
import { requireAuthUser } from '../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, {
      requiredScopes: ['pos:terminals:register'],
    })
    const rawBody = await readBody(event)
    const validated = parseWithValidation(terminalRegisterSchema, rawBody ?? {})
    const repo = createDrizzleTerminalRepository()
    const terminal = await registerTerminalForUser(repo, {
      userId: authUser.userId,
      deviceUid: validated.deviceUid,
      terminalName: validated.terminalName,
    })
    return { terminal }
  } catch (err) {
    throw toH3Error(err)
  }
})
