import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { pathToFileURL } from 'node:url'

const CONTROL_CHAR_PATTERN = /[\x00-\x1F\x7F]/
const FORBIDDEN_PROD_PATTERNS = [
  'tarupos-s3-access',
  'tarupos-s3-secret',
  'REPLACE_WITH_',
  'change-me',
  'dev-secret',
]

function validateCredential(name, rawValue, nodeEnv) {
  if (typeof rawValue !== 'string') {
    throw new Error(`${name} must be a non-empty string.`)
  }
  if (CONTROL_CHAR_PATTERN.test(rawValue)) {
    throw new Error(`${name} must not contain control characters.`)
  }
  const value = rawValue.trim()
  if (value.length < 8) {
    throw new Error(`${name} must be at least 8 characters long.`)
  }
  if (nodeEnv === 'production') {
    for (const pattern of FORBIDDEN_PROD_PATTERNS) {
      if (value.includes(pattern)) {
        throw new Error(`${name} must not contain placeholder or default value "${pattern}" in production.`)
      }
    }
  }
  return value
}

export function buildSeaweedFsS3Config({
  accessKey,
  secretKey,
  nodeEnv = process.env.NODE_ENV || 'development',
}) {
  const validAccessKey = validateCredential('S3_ACCESS_KEY', accessKey, nodeEnv)
  const validSecretKey = validateCredential('S3_SECRET_KEY', secretKey, nodeEnv)

  return JSON.stringify(
    {
      identities: [
        {
          name: 'tarupos',
          credentials: [
            {
              accessKey: validAccessKey,
              secretKey: validSecretKey,
            },
          ],
          actions: ['Admin', 'Read', 'List', 'Tagging', 'Write'],
        },
      ],
    },
    null,
    2,
  )
}

function main() {
  const outputPath = process.env.S3_CONFIG_OUTPUT || '/s3-config/s3.json'
  const configJson = buildSeaweedFsS3Config({
    accessKey: process.env.S3_ACCESS_KEY,
    secretKey: process.env.S3_SECRET_KEY,
    nodeEnv: process.env.NODE_ENV || 'production',
  })

  mkdirSync(dirname(outputPath), { recursive: true })
  writeFileSync(outputPath, `${configJson}\n`, { encoding: 'utf8', mode: 0o644 })
  console.log(`SeaweedFS S3 config written to ${outputPath}`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main()
  } catch (err) {
    console.error(`Failed to generate SeaweedFS S3 config: ${err instanceof Error ? err.message : String(err)}`)
    process.exit(1)
  }
}
