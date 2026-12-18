import { lstat, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import { createMysql2SnapshotConnection } from '../mysql-source-collector/mysql2-connection'
import { runMunicipalityExport } from './export-cli'
import { readArchive } from './tar-archive'

const asset = 'public council photo fixture'

vi.mock('../mysql-source-collector/mysql2-connection', () => ({
  createMysql2SnapshotConnection: vi.fn(),
}))

it('exports privacy-safe municipality objects and resolves relations from both database layouts', async () => {
  const alias = 'example-hromada'
  const appDatabase = `app-${alias}-cc-structure-0-8-2-beta-21`
  const prismaDatabase = `${alias}-appeals-2-1-1-beta-1@production`
  const directory = await mkdtemp(join(tmpdir(), 'dosvit-alias-export-'))
  const extracted = await mkdtemp(join(tmpdir(), 'dosvit-alias-archive-'))
  const cwd = vi.spyOn(process, 'cwd').mockReturnValue(directory)
  const log = vi.spyOn(console, 'log').mockImplementation(() => undefined)
  const reads: string[] = []
  let timeOutAppeals = false
  const mysql = vi.mocked(createMysql2SnapshotConnection)
  const column = (tableName: string, columnName: string) => ({
    tableName,
    columnName,
    dataType: 'varchar',
    engine: 'InnoDB',
  })
  const setup = (names: string[]) => {
    mysql.mockImplementation(async ({ database }) => ({
      queryRows: async (sql, parameters) => {
        if (sql.includes('FROM municipalities')) {
          expect(parameters).toEqual([alias])
          expect(sql).toContain('area, statistics')
          expect(sql).not.toMatch(/total_population|working_population/u)
          return [
            {
              id: 42,
              alias,
              statistics: [{ year: 2020, total_population: 42 }],
            },
          ]
        }
        if (sql.includes('FROM module_municipality')) {
          return [
            {
              status: 'active',
              module_name: 'cc-structure',
              version: '0.8.2-beta.21',
            },
            {
              status: 'inactive',
              module_name: 'appeals',
              version: '2.1.1-beta.1',
            },
            {
              status: 'active',
              module_name: 'cc-structure',
              version: '0.8.2-beta.22',
            },
            {
              status: 'active',
              module_name: 'open-rada',
              version: '0.0.1-beta.17',
            },
            { status: 'fallback', module_name: 'news', version: 'latest' },
          ]
        }
        if (sql.includes('information_schema.SCHEMATA'))
          return names.map((name) => ({ name }))
        if (sql.includes('information_schema.KEY_COLUMN_USAGE'))
          return [
            {
              tableName: '_UnitPhoto',
              columnName: 'A',
              model: 'Unit',
              field: 'id',
            },
            {
              tableName: '_UnitPhoto',
              columnName: 'B',
              model: 'File',
              field: 'id',
            },
          ]
        if (!sql.includes('information_schema.COLUMNS')) return []
        if (database === appDatabase)
          return [
            column('Unit', 'id'),
            column('Unit', 'slug'),
            column('Unit', 'birthDate'),
            column('UsersUser', 'id'),
            column('File', 'id'),
            column('File', 'path'),
            column('File', 'filename'),
            column('_UnitPhoto', 'A'),
            column('_UnitPhoto', 'B'),
            column('_Manage', 'A'),
            column('_Manage', 'B'),
            column('_UnitTranslation', 'A'),
            column('_UnitTranslation', 'B'),
            column('UnitTranslation', 'id'),
            column('UnitTranslation', 'lang'),
            column('UnitTranslation', 'title'),
            column('Unit_websites', 'nodeId'),
            column('Unit_websites', 'position'),
            column('Unit_websites', 'value'),
          ]
        expect(database).toBe(prismaDatabase)
        return [
          column('Appeal', 'id'),
          column('Appeal', 'body'),
          column('Appeal', 'user_temp'),
          column('File', 'id'),
          column('File', 'path'),
        ]
      },
      streamRows: async function* (sql, parameters) {
        reads.push(sql)
        if (sql.includes('FROM `File`')) {
          expect(sql).toContain('WHERE `id` IN (?)')
          expect(parameters).toEqual([['file-1']])
          yield {
            id: 'file-1',
            path: 'units/council #1.jpg',
            filename: 'Рішення ради.jpg',
          }
        } else if (sql.includes('FROM `_UnitPhoto`')) {
          yield { A: 'unit-1', B: 'file-1' }
          yield { A: 'missing-unit', B: 'orphan-file' }
        } else if (sql.includes('FROM `_Manage`')) {
          yield { A: 'unit-1', B: 'unit-2' }
        } else if (sql.includes('FROM `_UnitTranslation`')) {
          yield { A: 'translation-1', B: 'unit-1' }
        } else if (sql.includes('FROM `UnitTranslation`')) {
          yield { id: 'translation-1', lang: 'uk', title: 'Рада' }
        } else if (sql.includes('FROM `Unit_websites`')) {
          yield {
            nodeId: 'unit-1',
            position: 2,
            value: 'https://example.org/second',
          }
          yield {
            nodeId: 'unit-1',
            position: 1,
            value: 'https://example.org/first',
          }
        } else if (database === appDatabase) {
          yield { id: 'unit-1', slug: 'council' }
          yield { id: 'unit-2', slug: 'executive' }
        } else {
          yield { id: 'appeal-1' }
          if (timeOutAppeals)
            throw Object.assign(new Error('timed out'), {
              code: 'PROTOCOL_SEQUENCE_TIMEOUT',
            })
        }
      },
      close: async () => undefined,
    }))
  }
  vi.stubEnv('DOSVIT_MYSQL_HOST', '127.0.0.1')
  vi.stubEnv('DOSVIT_MYSQL_TLS_MODE', 'disabled')
  vi.stubEnv('DOSVIT_MYSQL_USER', 'fixture-prisma')
  vi.stubEnv('DOSVIT_MYSQL_PASSWORD', 'fixture-prisma-password')
  vi.stubEnv('DOSVIT_CORE_MYSQL_HOST', undefined)
  vi.stubEnv('DOSVIT_CORE_MYSQL_USER', 'fixture-core')
  vi.stubEnv('DOSVIT_CORE_MYSQL_PASSWORD', undefined)
  vi.stubEnv('DOSVIT_CORE_MYSQL_DATABASE', undefined)
  vi.stubEnv('DOSVIT_MYSQL_SSH_HOST', 'legacy-bastion')
  vi.stubEnv('DOSVIT_MYSQL_SSH_PORT', '2222')
  vi.stubEnv('DOSVIT_MYSQL_SSH_USER', 'fixture-operator')
  vi.stubEnv('DOSVIT_MYSQL_SSH_IDENTITY_FILE', undefined)
  vi.stubEnv('DOSVIT_MYSQL_DATABASE_LAYOUT', undefined)
  vi.stubEnv('DOSVIT_MIGRATION_SOURCE_S3_ENDPOINT', undefined)
  vi.stubEnv('DOSVIT_MIGRATION_SOURCE_S3_REGION', undefined)
  vi.stubEnv('DOSVIT_MIGRATION_SOURCE_S3_ACCESS_KEY', undefined)
  vi.stubEnv('DOSVIT_MIGRATION_SOURCE_S3_SECRET_KEY', undefined)
  vi.stubEnv('DOSVIT_MIGRATION_SOURCE_S3_BUCKET_PREFIX', undefined)
  vi.stubEnv('DOSVIT_MIGRATION_SOURCE_S3_BUCKETS_JSON', undefined)
  vi.stubEnv(
    'DOSVIT_MIGRATION_SOURCE_S3_COMMUNITY_STRUCTURE_BUCKETS_JSON',
    undefined,
  )
  const publicFetch = vi.fn(
    async () =>
      new Response(asset, { headers: { 'content-type': 'image/jpeg' } }),
  )
  vi.stubGlobal('fetch', publicFetch)
  try {
    await expect(runMunicipalityExport([alias])).rejects.toThrow(
      'Set DOSVIT_CORE_MYSQL_PASSWORD',
    )
    expect(mysql).not.toHaveBeenCalled()
    vi.stubEnv('DOSVIT_CORE_MYSQL_PASSWORD', 'fixture-core-password')
    setup([])
    await expect(runMunicipalityExport([alias])).rejects.toThrow(
      'The DOSVIT_MYSQL connection cannot see any assigned feature databases',
    )
    // A retained schema in both layouts can be stale data. Refuse to guess.
    setup([
      appDatabase,
      prismaDatabase,
      `${alias}-cc-structure-0-8-2-beta-21@production`,
    ])
    await expect(runMunicipalityExport([alias])).rejects.toThrow(
      'Found both legacy database layouts',
    )
    setup([appDatabase, prismaDatabase])
    const work = join(directory, `.dosvit-export-${alias}.tar`)
    timeOutAppeals = true
    await expect(runMunicipalityExport([alias])).rejects.toThrow(
      /Export failed for appeals.*PROTOCOL_SEQUENCE_TIMEOUT.*Progress kept/su,
    )
    expect((await lstat(work)).mode & 0o777).toBe(0o700)
    expect(
      (await lstat(join(work, 'community-structure.complete.json'))).isFile(),
    ).toBe(true)
    expect(
      await readFile(
        join(work, 'features', 'appeals', 'snapshot.ndjson'),
        'utf8',
      ),
    ).toContain('appeal-1')
    await expect(lstat(join(directory, `${alias}.tar`))).rejects.toMatchObject({
      code: 'ENOENT',
    })
    timeOutAppeals = false
    await runMunicipalityExport([alias])
    await expect(lstat(work)).rejects.toMatchObject({ code: 'ENOENT' })
    for (const database of [
      'coreapi',
      'information_schema',
      appDatabase,
      prismaDatabase,
    ]) {
      expect(mysql).toHaveBeenCalledWith(
        expect.objectContaining({
          database,
          host: '127.0.0.1',
          user: database === 'coreapi' ? 'fixture-core' : 'fixture-prisma',
          password:
            database === 'coreapi'
              ? 'fixture-core-password'
              : 'fixture-prisma-password',
          sshTunnel: {
            host: 'legacy-bastion',
            port: 2222,
            user: 'fixture-operator',
          },
        }),
      )
    }
    const manifest = await readArchive(
      extracted,
      join(directory, `${alias}.tar`),
    )
    expect(manifest.municipalityKey).toBe(alias)
    expect(manifest.core).toBe(true)
    const core = JSON.parse(
      await readFile(join(extracted, 'core.json'), 'utf8'),
    )
    expect(core).toMatchObject({
      municipality: { statistics: [{ year: 2020, total_population: 42 }] },
      exportOmissions: [
        { legacyName: 'open-rada', reason: 'outside-migration-catalog' },
        {
          legacyName: 'cc-structure',
          version: '0.8.2-beta.22',
          reason: 'unreadable-redundant-assignment',
        },
      ],
    })
    expect(
      manifest.features.map(({ feature, database }) => [feature, database]),
    ).toEqual([
      ['community-structure', appDatabase],
      ['appeals', prismaDatabase],
    ])
    expect(reads).toHaveLength(9)
    expect(reads.filter((sql) => sql.includes('FROM `Unit`'))).toHaveLength(1)
    expect(reads.filter((sql) => sql.includes('FROM `Appeal`'))).toHaveLength(2)
    expect(reads).toEqual(
      expect.arrayContaining([
        'SELECT `id`, `slug` FROM `Unit` ORDER BY `id`',
        'SELECT `id` FROM `Appeal` ORDER BY `id`',
      ]),
    )
    expect(publicFetch).toHaveBeenCalledExactlyOnceWith(
      `https://${alias}.dosvit.org.ua/storage/cc-structure/units/council%20%231.jpg`,
      expect.objectContaining({ credentials: 'omit', redirect: 'error' }),
    )
    expect(
      await readFile(
        join(
          extracted,
          'features',
          'community-structure',
          'attachments',
          'Рішення ради.jpg',
        ),
        'utf8',
      ),
    ).toBe(asset)
    expect(manifest.files.map(({ path }) => path)).toEqual(
      expect.arrayContaining([
        'features/appeals/data.json',
        'features/community-structure/data.json',
      ]),
    )
    expect(manifest.files.some(({ path }) => path.endsWith('.ndjson'))).toBe(
      false,
    )
    const appeals = JSON.parse(
      await readFile(join(extracted, 'features/appeals/data.json'), 'utf8'),
    )
    expect(appeals).toMatchObject({
      records: { Appeal: [{ id: 'appeal-1' }] },
    })
    expect(appeals).not.toHaveProperty('details')
    expect(appeals.records.Appeal[0]).not.toHaveProperty('body')
    expect(appeals.records.Appeal[0]).not.toHaveProperty('user_temp')
    expect(Object.keys(appeals.records)).toEqual(['Appeal'])
    const structure = JSON.parse(
      await readFile(
        join(extracted, 'features/community-structure/data.json'),
        'utf8',
      ),
    )
    expect(Object.keys(structure.records)).toEqual(['Unit', 'UnitTranslation'])
    expect(structure).toMatchObject({
      records: {
        Unit: [
          {
            id: 'unit-1',
            managedBy: { type: 'Unit', id: 'unit-2' },
            manages: [],
            photo: {
              id: 'file-1',
              filename: 'Рішення ради.jpg',
              path: 'attachments/Рішення ради.jpg',
              archivePath:
                'features/community-structure/attachments/Рішення ради.jpg',
            },
            translations: [{ id: 'translation-1', lang: 'uk', title: 'Рада' }],
            websites: [
              'https://example.org/first',
              'https://example.org/second',
            ],
          },
          {
            id: 'unit-2',
            managedBy: null,
            manages: [{ type: 'Unit', id: 'unit-1' }],
            photo: null,
            translations: [],
            websites: [],
          },
        ],
      },
    })
    expect(
      await readFile(
        join(
          extracted,
          'features/community-structure',
          structure.records.Unit[0].photo.path,
        ),
        'utf8',
      ),
    ).toBe(asset)
  } finally {
    cwd.mockRestore()
    log.mockRestore()
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    await Promise.all([
      rm(directory, { recursive: true, force: true }),
      rm(extracted, { recursive: true, force: true }),
    ])
  }
})
