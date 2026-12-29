import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import { Pool } from 'pg'

function sleep(ms) {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, ms))
}

async function waitForDatabase(pool, maxRetries, retryDelayMs) {
  let lastError
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      await pool.query('SELECT 1')
      return
    } catch (err) {
      lastError = err
      if (attempt < maxRetries) {
        console.log(`Database not ready (attempt ${attempt}/${maxRetries}), retrying in ${retryDelayMs}ms...`)
        await sleep(retryDelayMs)
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError))
}

export async function runMigrations({
  databaseUrl,
  migrationsFolder,
  maxRetries = 10,
  retryDelayMs = 2000,
}) {
  if (typeof databaseUrl !== 'string' || databaseUrl.trim().length === 0) {
    throw new Error('DATABASE_URL must be set to run migrations.')
  }
  if (typeof migrationsFolder !== 'string' || migrationsFolder.trim().length === 0) {
    throw new Error('migrationsFolder must be set to run migrations.')
  }

  const pool = new Pool({ connectionString: databaseUrl.trim() })
  try {
    await waitForDatabase(pool, maxRetries, retryDelayMs)
    const db = drizzle(pool)
    await migrate(db, { migrationsFolder: resolve(migrationsFolder) })
  } finally {
    await pool.end()
  }
}

async function main() {
  const databaseUrl = process.env.DATABASE_URL
  const migrationsFolder = process.env.MIGRATIONS_DIR || resolve(process.cwd(), 'server/db/migrations')
  console.log(`Running database migrations from ${migrationsFolder}...`)
  await runMigrations({ databaseUrl, migrationsFolder })
  console.log('Database migrations completed successfully.')
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(`Database migration failed: ${err instanceof Error ? err.message : String(err)}`)
    process.exit(1)
  })
}
