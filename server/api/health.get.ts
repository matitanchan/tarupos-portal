import { sql } from 'drizzle-orm'
import { getDb } from '../db'
import { ensureStorageBucket } from '../lib/storage'

export default defineEventHandler(async () => {
  let dbStatus = 'ok'
  let storageStatus = 'ok'

  try {
    await getDb().execute(sql`SELECT 1`)
  } catch {
    dbStatus = 'error'
  }

  try {
    await ensureStorageBucket()
  } catch {
    storageStatus = 'error'
  }

  return {
    status: dbStatus === 'ok' && storageStatus === 'ok' ? 'ok' : 'degraded',
    db: dbStatus,
    storage: storageStatus,
    timestamp: new Date().toISOString(),
  }
})
