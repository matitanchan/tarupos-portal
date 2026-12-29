import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
// @ts-expect-error ESM script without d.ts
import { buildSeaweedFsS3Config } from '../../scripts/generate-seaweedfs-config.mjs'

describe('deployment scripts & ignore files', () => {
  const rootDir = resolve(process.cwd())

  it('buildSeaweedFsS3Config は有効なキーから正しい JSON を生成し特殊文字を安全にエスケープする', () => {
    const raw = buildSeaweedFsS3Config({
      accessKey: 'prod-key-"quoted"-123',
      secretKey: 'prod-secret-\\escaped\\-xyz',
      nodeEnv: 'production',
    })

    const parsed = JSON.parse(raw)
    expect(parsed.identities).toHaveLength(1)
    expect(parsed.identities[0].name).toBe('tarupos')
    expect(parsed.identities[0].credentials[0]).toEqual({
      accessKey: 'prod-key-"quoted"-123',
      secretKey: 'prod-secret-\\escaped\\-xyz',
    })
    expect(parsed.identities[0].actions).toEqual(['Admin', 'Read', 'List', 'Tagging', 'Write'])
  })

  it('buildSeaweedFsS3Config は本番環境で空文字・短すぎる値・制御文字・プレースホルダを拒否する', () => {
    expect(() =>
      buildSeaweedFsS3Config({
        accessKey: '',
        secretKey: 'valid-secret-1234',
        nodeEnv: 'production',
      }),
    ).toThrow()

    expect(() =>
      buildSeaweedFsS3Config({
        accessKey: 'short',
        secretKey: 'valid-secret-1234',
        nodeEnv: 'production',
      }),
    ).toThrow()

    expect(() =>
      buildSeaweedFsS3Config({
        accessKey: 'valid-key-123\nBAD',
        secretKey: 'valid-secret-1234',
        nodeEnv: 'production',
      }),
    ).toThrow()

    expect(() =>
      buildSeaweedFsS3Config({
        accessKey: 'tarupos-s3-access',
        secretKey: 'valid-secret-1234',
        nodeEnv: 'production',
      }),
    ).toThrow()

    expect(() =>
      buildSeaweedFsS3Config({
        accessKey: 'REPLACE_WITH_PRODUCTION_KEY',
        secretKey: 'valid-secret-1234',
        nodeEnv: 'production',
      }),
    ).toThrow()
  })

  it('.gitignore と .dockerignore が機密・ローカルデータを除外し、.gitignore は .env.example を許可する', () => {
    const gitignore = readFileSync(resolve(rootDir, '.gitignore'), 'utf8')
    const dockerignore = readFileSync(resolve(rootDir, '.dockerignore'), 'utf8')

    for (const content of [gitignore, dockerignore]) {
      expect(content).toContain('.env')
      expect(content).toContain('.data/')
      expect(content).toContain('docker/seaweedfs/s3.json')
    }
    expect(gitignore).toContain('!.env.example')
  })

  it('server/db/migrations/meta/_journal.json の全エントリに対応する SQL ファイルが存在する', () => {
    const journalPath = resolve(rootDir, 'server/db/migrations/meta/_journal.json')
    const journal = JSON.parse(readFileSync(journalPath, 'utf8')) as {
      entries: Array<{ tag: string }>
    }

    expect(journal.entries.length).toBeGreaterThanOrEqual(3)
    for (const entry of journal.entries) {
      const sqlPath = resolve(rootDir, 'server/db/migrations', `${entry.tag}.sql`)
      expect(existsSync(sqlPath)).toBe(true)
    }
  })
})
