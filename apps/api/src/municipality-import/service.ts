import { openAsBlob } from 'node:fs'
import { open, readFile } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import { createTenantAuditEventRepository } from '@dosvit/database/audit'
import type * as schema from '@dosvit/database/tenant-schema'
import {
  type ArchiveManifest,
  archiveObjectPath,
  InvalidImport,
  readFeatureRecords,
} from '@dosvit/legacy-migration/municipality-archive'
import { createOriginalObjectKey } from '@dosvit/storage/object-key'
import type { ObjectStorage } from '@dosvit/storage/object-storage'
import { sql } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import type { AuthenticatedActor } from '../context'
import { projectModules } from './modules'
import { idFor, insertRows, type Row } from './records'

type Progress = (stage: {
  stage: string
  current?: number
  total?: number
  feature?: string
}) => void
type Result = {
  features: number
  records: number
  files: number
  unavailable: number
  unlinkedDocumentFiles: number
  omissions: string[]
  retained: string[]
}
export type MunicipalityImport = (
  directory: string,
  manifest: ArchiveManifest,
  progress: Progress,
) => Promise<Result>
type Destination = {
  database: NodePgDatabase<typeof schema>
  storage: Pick<ObjectStorage, 'putArchiveFile' | 'exists' | 'stat' | 'delete'>
  actor: AuthenticatedActor
  requestId: string
  municipality: { id: string; key: string }
  territorialUnits: readonly { id: string; name: string }[]
  directory: string
  manifest: ArchiveManifest
  progress: Progress
}

const media: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  pdf: 'application/pdf',
  doc: 'application/msword',
  xls: 'application/vnd.ms-excel',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  zip: 'application/zip',
  mp4: 'video/mp4',
  txt: 'text/plain',
  csv: 'text/csv',
}

// Legacy editors sometimes uploaded photos with the filename "blob".
// Read only the signature and only when the original has no extension.
async function imageSuffix(path: string) {
  const handle = await open(path, 'r')
  try {
    const header = Buffer.alloc(12)
    await handle.read(header, 0, header.length, 0)
    if (header.toString('hex', 0, 3) === 'ffd8ff') return 'jpg'
    if (header.toString('hex', 0, 8) === '89504e470d0a1a0a') return 'png'
    if (
      header.toString('ascii', 0, 4) === 'RIFF' &&
      header.toString('ascii', 8, 12) === 'WEBP'
    )
      return 'webp'
    if (/^GIF8[79]a$/.test(header.toString('ascii', 0, 6))) return 'gif'
    return ''
  } finally {
    await handle.close()
  }
}

async function inventory(
  { manifest, municipality, directory }: Destination,
  now: string,
) {
  const files = new Map<string, Row>()
  for (const feature of manifest.features) {
    for (const object of feature.objects) {
      const path = archiveObjectPath(feature.feature, object)
      const original = basename(path)
      const inferred = extname(original)
        ? ''
        : await imageSuffix(join(directory, path))
      const name = inferred ? `${original}.${inferred}` : original
      const suffix = extname(name).slice(1).toLowerCase()
      const extension = /^[a-z0-9]{1,10}$/u.test(suffix) ? suffix : 'bin'
      const id = idFor(
        municipality.id,
        feature.feature,
        path,
        object.sha256,
        ...(inferred ? [inferred] : []),
      )
      const key = createOriginalObjectKey({
        municipalityId: municipality.id,
        featureKey: feature.feature,
        objectId: id,
        extension,
      })
      files.set(path, {
        id,
        municipality_id: municipality.id,
        owner_feature: feature.feature,
        object_key: key,
        original_name: name,
        media_type: media[extension] ?? 'application/octet-stream',
        size_bytes: object.byteSize,
        sha256: object.sha256,
        state: 'ready',
        created_at: now,
        ready_at: now,
      })
    }
  }
  return files
}

function bindFiles(
  row: Row,
  feature: string,
  files: Map<string, Row>,
  used: Set<string>,
) {
  const pending: unknown[] = [row]
  while (pending.length) {
    const next = pending.pop()
    if (!next || typeof next !== 'object') continue
    const item = next as Row
    if (typeof item.archivePath === 'string') {
      const file = files.get(item.archivePath)
      if (
        !file ||
        file.owner_feature !== feature ||
        item.sha256 !== file.sha256 ||
        item.byteSize !== file.size_bytes
      )
        throw new InvalidImport('Посилання на вкладення в архіві пошкоджене.')
      item.storedObjectId = file.id
      used.add(item.archivePath)
    } else if ('storedObjectId' in item) {
      throw new InvalidImport('В архіві є стороннє посилання на файл.')
    }
    for (const value of Object.values(item)) pending.push(value)
  }
}

export async function replaceMunicipalityData(
  input: Destination,
): Promise<Result> {
  const {
    database,
    manifest,
    municipality,
    storage,
    directory,
    progress,
    actor,
  } = input
  if (manifest.municipalityKey !== municipality.key)
    throw new InvalidImport('Архів іншої громади.')
  const now = new Date().toISOString()
  const files = await inventory(input, now)
  const created = new Set<string>()
  const core = manifest.core
    ? JSON.parse(await readFile(join(directory, 'core.json'), 'utf8'))
    : null
  const result: Result = {
    features: manifest.features.length,
    files: files.size,
    records: 0,
    unlinkedDocumentFiles: 0,
    unavailable: manifest.features.reduce(
      (sum, f) => sum + (f.unavailableObjects?.length ?? 0),
      0,
    ),
    omissions: (core?.exportOmissions ?? []).map((entry: Row) =>
      String(entry.legacyName),
    ),
    retained: [],
  }
  let committing = false
  try {
    return await database.transaction(async (tx) => {
      const lock =
        await tx.execute(sql`select pg_try_advisory_xact_lock(hashtextextended(${`dosvit-municipality-transfer:${municipality.id}`},0)) as acquired
        from dosvit_tenant_identity where municipality_id=${municipality.id} and database_name=current_database()`)
      if (lock.rows[0]?.acquired !== true)
        throw new InvalidImport(
          'Перевірте громаду або дочекайтеся завершення попереднього імпорту.',
        )
      await tx.execute(
        sql`set local idle_in_transaction_session_timeout = '10min'`,
      )
      const used = new Set<string>()
      if (core) {
        await tx.execute(
          sql`delete from municipality_import_records where feature='core'`,
        )
        await insertRows(tx, 'municipality_import_records', [
          {
            feature: 'core',
            collection: 'Core',
            ordinal: 0,
            value: core,
            imported_at: now,
          },
        ])
      }
      for (const feature of manifest.features) {
        progress({ stage: 'records', feature: feature.feature })
        await tx.execute(
          sql`delete from municipality_import_records where feature=${feature.feature}`,
        )
        for await (const batch of readFeatureRecords(directory, feature)) {
          for (const record of batch)
            bindFiles(record.value, feature.feature, files, used)
          await insertRows(
            tx,
            'municipality_import_records',
            batch.map((record) => ({
              ...record,
              feature: feature.feature,
              imported_at: now,
            })),
          )
          result.records += batch.length
        }
      }
      if (used.size !== files.size)
        throw new InvalidImport('В архіві є файли без прив’язки до запису.')
      const entries = [...files.entries()]
      for (let i = 0; i < entries.length; i += 250) {
        await insertRows(
          tx,
          'stored_objects',
          entries.slice(i, i + 250).map(([, row]) => row),
          true,
        )
      }
      const keys = manifest.features.map((feature) => feature.feature)
      result.retained = await projectModules(
        tx,
        keys,
        now,
        input.territorialUnits,
        progress,
      )
      if (keys.includes('documents')) {
        // Some legacy Attachment records have a file but no parent document.
        // Count the files absent from the published relations, including
        // orphans, without guessing a parent from the filename.
        const unlinked = await tx.execute<{ count: number }>(sql`
          select count(*)::int as count from (
            select value->'file'->>'storedObjectId'
            from municipality_import_records
            where feature='documents' and collection='Attachment'
              and value->'file'->>'storedObjectId' is not null
            except select stored_object_id::text from document_attachments
          ) missing`)
        result.unlinkedDocumentFiles = unlinked.rows[0]?.count ?? 0
      }
      // Only start writing external objects once all relational constraints have passed.
      let completed = 0
      progress({ stage: 'files', current: 0, total: files.size })
      const upload = async ([path, file]: [string, Row]) => {
        const key = String(file.object_key)
        if (await storage.exists(municipality.id, key)) {
          const stat = await storage.stat(municipality.id, key)
          if (stat.size !== file.size_bytes)
            throw new Error('Stored object size mismatch')
        } else {
          const absolute = join(directory, path)
          const blob =
            typeof Bun === 'undefined'
              ? await openAsBlob(absolute)
              : Bun.file(absolute)
          const stat = await storage.putArchiveFile(
            municipality.id,
            key,
            blob,
            String(file.media_type),
          )
          created.add(key)
          if (stat.size !== file.size_bytes)
            throw new Error('Upload size mismatch')
        }
      }
      for (let i = 0; i < entries.length; ) {
        // Keep large file transfers sequential even when storage buffers a PUT.
        let end = i + 1
        let bytes = Number(entries[i]?.[1].size_bytes)
        while (end < entries.length && end - i < 6) {
          bytes += Number(entries[end]?.[1].size_bytes)
          if (bytes > 32 * 1024 ** 2) break
          end++
        }
        const batch = await Promise.allSettled(
          entries.slice(i, end).map(upload),
        )
        i = end
        const failure = batch.find((outcome) => outcome.status === 'rejected')
        if (failure) throw failure.reason
        completed += batch.length
        if (
          Math.floor((completed - batch.length) / 60) !==
            Math.floor(completed / 60) ||
          completed === files.size ||
          bytes > 32 * 1024 ** 2
        ) {
          progress({ stage: 'files', current: completed, total: files.size })
          await tx.execute(sql`select 1`)
        }
      }
      const scope = {
        municipalityId: municipality.id,
        organizationId: actor.organizationId,
      }
      await createTenantAuditEventRepository(tx, scope).append({
        actor: {
          kind: 'authenticated',
          id: actor.actorId,
          subject: actor.subject,
          displayName: actor.displayName,
          ...scope,
        },
        requestId: input.requestId,
        featureKey: 'municipality-import',
        action: 'archive.replace',
        target: { type: 'municipality', id: municipality.id },
        details: { ...result },
        occurredAt: new Date(),
      })
      committing = true
      return result
    })
  } catch (error) {
    if (!committing) {
      for (const key of created)
        await storage
          .delete(municipality.id, key)
          .catch(() =>
            console.error(
              'municipality.import.cleanup.failed',
              input.requestId,
            ),
          )
    }
    throw error
  }
}
