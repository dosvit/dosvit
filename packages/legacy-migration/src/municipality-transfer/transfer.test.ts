import { execFile } from 'node:child_process'
import { once } from 'node:events'
import {
  link,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as tar from 'tar'
import { describe, expect, it } from 'vitest'
import { createStaticPagesAssetTestFixture } from '../static-pages/static-pages-asset-test-support'
import {
  createArchiveObjectNamer,
  isArchiveObjectMember,
} from './archive-object-paths'
import { writeFeatureData } from './feature-data'
import { relocateFeatureAttachments } from './relocate-attachments'
import { readArchive, writeArchive } from './tar-archive'
import {
  type ArchivedFeature,
  archiveManifestSchema,
  objectCoordinateKey,
  sha256,
} from './transfer-model'

const fixturePath = fileURLToPath(
  new URL(
    '../../fixtures/static-pages/fictional-beta10.export.json',
    import.meta.url,
  ),
)
const cliPath = (name: string) =>
  fileURLToPath(new URL(`./${name}-cli.ts`, import.meta.url))

it('puts relocated attachments beside data.json and packs shared-inode files as regular entries', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'dosvit-attachment-layout-'))
  try {
    const bytes = 'published PDF'
    const inputs = ['A.pdf', 'B.pdf'].map((filename) => ({
      storageArea: 'documents',
      objectKey: filename,
      archivePath: `objects/documents/${filename}`,
      sha256: sha256(bytes),
      byteSize: Buffer.byteLength(bytes),
    }))
    const [first, second] = inputs.map(({ archivePath }) =>
      join(directory, archivePath),
    )
    if (!first || !second) throw new Error('Missing test attachment')
    const feature: ArchivedFeature = {
      feature: 'documents',
      database: 'fictional_documents',
      version: '1',
      data: true,
      native: false,
      snapshot: false,
      decisions: false,
      objects: inputs,
    }
    await mkdir(join(directory, 'objects/documents'), { recursive: true })
    await mkdir(join(directory, 'features/documents'), { recursive: true })
    await writeFile(first, bytes)
    await link(first, second)
    await writeFeatureData(
      join(directory, 'features/documents/data.json'),
      feature,
      {
        Document: inputs.map(({ archivePath }) => ({
          file: { archivePath, path: `../../${archivePath}` },
        })),
      },
    )
    const relocated = await relocateFeatureAttachments(directory, feature)
    const archive = join(directory, 'fixture.tar')
    await writeArchive(directory, archive, {
      format: 'dosvit-municipality-transfer/v1',
      municipalityId: '00000000-0000-4000-8000-000000000001',
      municipalityKey: 'fixture',
      capturedAt: new Date().toISOString(),
      core: false,
      features: [relocated],
    })
    const extracted = join(directory, 'extracted')
    await mkdir(extracted)
    const manifest = await readArchive(extracted, archive)
    expect(manifest.files.map(({ path }) => path)).toEqual([
      'features/documents/attachments/A.pdf',
      'features/documents/attachments/B.pdf',
      'features/documents/data.json',
    ])
    expect(
      await readFile(join(extracted, 'features/documents/data.json'), 'utf8'),
    ).toContain('"path":"attachments/B.pdf"')
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

const run = async (
  name: string,
  args: string[],
  env: Record<string, string> = {},
) => {
  return await new Promise<{ code: number; stdout: string; stderr: string }>(
    (resolve, reject) =>
      execFile(
        'bun',
        ['--no-env-file', cliPath(name), ...args],
        {
          env: { PATH: process.env.PATH, ...env },
        },
        (error, stdout, stderr) => {
          const code = error ? error.code : 0
          if (typeof code !== 'number') reject(error)
          else resolve({ code, stdout, stderr })
        },
      ),
  )
}

describe('municipality transfer archive', () => {
  it('preserves file extensions when resolving filename collisions and rejects unsafe paths', () => {
    const nameObject = createArchiveObjectNamer('documents')
    const source = { storageArea: 'documents', objectKey: 'raw/fallback.pdf' }
    expect(nameObject({ ...source, filename: 'Рішення.pdf' }, 'first')).toBe(
      'features/documents/attachments/Рішення.pdf',
    )
    expect(nameObject({ ...source, filename: 'РІШЕННЯ.pdf' }, 'second')).toBe(
      'features/documents/attachments/РІШЕННЯ-2.pdf',
    )
    expect(nameObject({ ...source, filename: 'a/../Notice' }, 'third')).toBe(
      'features/documents/attachments/Notice.pdf',
    )
    expect(
      isArchiveObjectMember('features/documents/attachments/../escape.pdf'),
    ).toBe(false)
    expect(
      isArchiveObjectMember('features/documents/attachments/a\\b.pdf'),
    ).toBe(false)
  })

  it('downloads linked bytes, previews without source credentials, and refuses a tampered archive', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'dosvit-transfer-test-'))
    const fixture = createStaticPagesAssetTestFixture(
      await readFile(fixturePath, 'utf8'),
    )
    const plannedFiles = fixture.source.source.records.files
    const objectBytes = new Map(
      plannedFiles.map((file) => [
        file.sourceObject.objectKey,
        fixture.sourceObjects.get(objectCoordinateKey(file.sourceObject)),
      ]),
    )
    const requests: string[] = []
    const bucketPath = `/${fixture.manifest.municipalityKey}-static-pages/`
    const server = createServer((request, response) => {
      const path = new URL(request.url ?? '/', 'http://localhost').pathname
      requests.push(`${request.method} ${path}`)
      const bytes = path.startsWith(bucketPath)
        ? objectBytes.get(path.slice(bucketPath.length))
        : undefined
      if (!bytes) {
        response.writeHead(404).end()
        return
      }
      response.setHeader('content-length', bytes.byteLength)
      response.end(request.method === 'HEAD' ? undefined : Buffer.from(bytes))
    }).listen(0, '127.0.0.1')
    try {
      await once(server, 'listening')
      const address = server.address()
      if (!address || typeof address === 'string')
        throw new Error('Missing fixture server address')
      const plan = join(directory, 'plan.json')
      const archive = join(directory, 'archive.tar')
      const sourcePath = join(directory, 'source.json')
      await writeFile(sourcePath, JSON.stringify(fixture.source.source))
      await writeFile(
        plan,
        JSON.stringify({
          municipalityId: fixture.manifest.municipalityId,
          municipalityKey: fixture.manifest.municipalityKey,
          features: [
            {
              feature: 'static-pages',
              database: fixture.manifest.source.database,
              version: fixture.manifest.source.version,
              native: { kind: 'prepared', sourcePath },
            },
          ],
        }),
      )
      const exportEnv = {
        DOSVIT_MIGRATION_SOURCE_S3_ENDPOINT: `http://127.0.0.1:${address.port}`,
        DOSVIT_MIGRATION_SOURCE_S3_REGION: 'us-test-1',
        DOSVIT_MIGRATION_SOURCE_S3_ACCESS_KEY: 'fictional-access',
        DOSVIT_MIGRATION_SOURCE_S3_SECRET_KEY: 'fictional-secret',
      }
      const exported = await run(
        'export',
        ['--plan', plan, '--output', archive],
        exportEnv,
      )
      expect(exported).toMatchObject({ code: 0, stderr: '' })
      expect(
        requests.filter((request) => request.startsWith('GET ')),
      ).toHaveLength(plannedFiles.length)
      expect((await stat(archive)).mode & 0o777).toBe(0o600)
      const outputConflict = await run(
        'export',
        ['--plan', plan, '--output', archive],
        exportEnv,
      )
      expect(outputConflict).toMatchObject({
        code: 1,
        stderr: expect.stringContaining('already exists'),
      })
      const importArgs = [
        '--archive',
        archive,
        '--municipality',
        fixture.manifest.municipalityKey,
      ]
      const preview = await run('import', importArgs)
      expect(preview).toMatchObject({ code: 0, stderr: '' })
      expect(JSON.parse(preview.stdout)).toMatchObject({
        status: 'dry-run',
        features: ['static-pages'],
      })
      const wrongMunicipality = await run('import', [
        '--archive',
        archive,
        '--municipality',
        'other-municipality',
      ])
      expect(wrongMunicipality).toMatchObject({
        code: 1,
        stderr: expect.stringContaining('differs from the archive'),
      })
      const archiveEntries: string[] = []
      await tar.list({
        file: archive,
        onReadEntry: (entry) => archiveEntries.push(entry.path),
      })
      expect(archiveEntries).toEqual(
        expect.arrayContaining(
          plannedFiles.map(
            ({ filename }) => `features/static-pages/attachments/${filename}`,
          ),
        ),
      )
      await tar.extract({ file: archive, cwd: directory })
      const dataPath = 'features/static-pages/data.json'
      const data = JSON.parse(await readFile(join(directory, dataPath), 'utf8'))
      expect(plannedFiles.length).toBeGreaterThan(0)
      expect(data.records).not.toHaveProperty('File')
      expect(data).not.toHaveProperty('details')
      expect([
        ...data.records.Document.map(
          (document: { file: unknown }) => document.file,
        ),
        ...data.records.GalleryItem.map(
          (item: { image: unknown }) => item.image,
        ),
      ]).toEqual(
        expect.arrayContaining(
          plannedFiles.map(({ id, filename }) =>
            expect.objectContaining({
              id,
              filename,
              path: `attachments/${filename}`,
              archivePath: `features/static-pages/attachments/${filename}`,
            }),
          ),
        ),
      )
      expect(data.records.StaticPage).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            documents: expect.arrayContaining([
              expect.objectContaining({
                file: expect.objectContaining({
                  archivePath: expect.stringContaining(
                    'features/static-pages/attachments/',
                  ),
                }),
              }),
            ]),
          }),
        ]),
      )
      const manifestFile = join(directory, 'manifest.json')
      const namedManifest = await readFile(manifestFile, 'utf8')
      const legacyManifest = archiveManifestSchema.parse(
        JSON.parse(namedManifest),
      )
      const pathChanges = new Map<string, string>()
      await mkdir(join(directory, 'objects'))
      for (const feature of legacyManifest.features) {
        delete feature.data
        for (const object of feature.objects) {
          if (!object.archivePath)
            throw new Error('Named attachment path missing')
          const legacyPath = `objects/${object.sha256}`
          pathChanges.set(object.archivePath, legacyPath)
          await writeFile(
            join(directory, legacyPath),
            await readFile(join(directory, object.archivePath)),
          )
          delete object.archivePath
        }
      }
      for (const member of legacyManifest.files)
        member.path = pathChanges.get(member.path) ?? member.path
      legacyManifest.files = legacyManifest.files.filter(
        ({ path }) => path !== dataPath,
      )
      await writeFile(manifestFile, JSON.stringify(legacyManifest))
      const legacyTar = join(directory, 'legacy.tar')
      await tar.create(
        { file: legacyTar, cwd: directory },
        archiveEntries
          .filter((path) => path !== dataPath)
          .map((path) => pathChanges.get(path) ?? path),
      )
      const legacyPreview = await run('import', [
        '--archive',
        legacyTar,
        '--municipality',
        fixture.manifest.municipalityKey,
      ])
      expect(legacyPreview).toMatchObject({ code: 0, stderr: '' })
      await writeFile(manifestFile, namedManifest)
      const objectPath = archiveEntries.find((path) =>
        path.startsWith('features/static-pages/attachments/'),
      )
      if (!objectPath) throw new Error('Fixture archive is missing its objects')
      await writeFile(join(directory, objectPath), 'tampered')
      const tampered = join(directory, 'tampered.tar')
      await tar.create({ file: tampered, cwd: directory }, archiveEntries)
      const refused = await run('import', [
        '--archive',
        tampered,
        '--municipality',
        fixture.manifest.municipalityKey,
      ])
      expect(refused).toMatchObject({
        code: 1,
        stderr: expect.stringContaining('checksum or size'),
      })
    } finally {
      server.closeAllConnections()
      server.close()
      await rm(directory, { recursive: true, force: true })
    }
  }, 15_000)
})
