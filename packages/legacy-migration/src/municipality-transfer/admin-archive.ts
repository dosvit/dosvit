import { open, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { JSONParser, TokenType } from '@streamparser/json'
import { archiveObjectPath } from './archive-object-paths'
import {
  archiveMemberChunks,
  maximumTarBytes,
  readArchive,
} from './tar-archive'
import { type ArchivedFeature, dataPath, readJson } from './transfer-model'

export { convertLegacyStaticPageHtml } from '../static-pages/static-pages-rich-text'
export { writeArchive } from './tar-archive'
export type { ArchivedFeature, ArchiveManifest } from './transfer-model'
export { archiveObjectPath, maximumTarBytes }

export class InvalidImport extends Error {}

export async function verifyMunicipalityArchive(
  directory: string,
  municipalityKey: string,
) {
  const path = join(directory, 'upload.tar')
  // Our exporter writes plain TAR with the manifest first and two zero
  // blocks at the end. Do not let tar auto-detect compressed uploads.
  const handle = await open(path, 'r')
  try {
    const { size } = await handle.stat()
    const first = Buffer.alloc(14)
    const end = Buffer.alloc(1024)
    if (
      size < 1536 ||
      size % 512 ||
      (await handle.read(first, 0, 14, 0)).bytesRead !== 14 ||
      first.toString() !== 'manifest.json\0' ||
      (await handle.read(end, 0, 1024, size - 1024)).bytesRead !== 1024 ||
      end.some((byte) => byte !== 0)
    )
      throw new InvalidImport(
        'Файл пошкоджений. Оберіть оригінальний TAR з Досвіту.',
      )
  } finally {
    await handle.close()
  }
  const manifest = await readArchive(directory, path).catch((error) => {
    if (error?.code === 'ENOSPC') throw error
    throw new InvalidImport(
      'Архів пошкоджений або має інший формат. Оберіть оригінальний TAR з Досвіту.',
    )
  })
  await unlink(path)
  if (manifest.municipalityKey !== municipalityKey)
    throw new InvalidImport(
      'Цей архів належить іншій громаді. Перевірте, в яку адмінку ви увійшли.',
    )
  if (
    !manifest.features.length ||
    manifest.features.some((entry) => !entry.data)
  )
    throw new InvalidImport('В архіві бракує даних модулів.')
  if (manifest.core) {
    const core = (await readJson(join(directory, 'core.json'))) as {
      municipality?: { alias?: string }
    }
    if (core.municipality?.alias !== municipalityKey)
      throw new InvalidImport('Дані громади в архіві не збігаються.')
  }
  return manifest
}

export type ImportRecord = {
  collection: string
  ordinal: number
  value: Record<string, unknown>
}

// Emit only complete business records. Discard each once its batch is persisted.
export async function* readFeatureRecords(
  directory: string,
  feature: ArchivedFeature,
) {
  const parser = new JSONParser({
    paths: ['$.feature', '$.sourceVersion', '$.format', '$.records.*.*'],
    keepStack: false,
    stringBufferSize: 64 * 1024,
  })
  const metadata = new Map<string, unknown>()
  let batch: ImportRecord[] = []
  const invalid = () =>
    new InvalidImport(`Пошкоджені дані модуля «${feature.feature}».`)
  // Validate the envelope even if there are no records to emit.
  const fields = new Set<string>()
  const collections = new Set<string>()
  let depth = 0
  let previous: TokenType | undefined
  let field = ''
  parser.onToken = ({ token, value }) => {
    if (
      token === TokenType.STRING &&
      (previous === TokenType.LEFT_BRACE || previous === TokenType.COMMA)
    ) {
      if (depth === 1) {
        field = String(value)
        if (
          fields.has(field) ||
          !['format', 'sourceVersion', 'feature', 'records'].includes(field)
        )
          throw invalid()
        fields.add(field)
      } else if (depth === 2) {
        const name = String(value)
        if (
          collections.has(name) ||
          !/^[A-Za-z][A-Za-z0-9_]{0,100}$/u.test(name)
        )
          throw invalid()
        collections.add(name)
      }
    }
    if (previous === TokenType.COLON) {
      if (
        depth === 1 &&
        token !==
          (field === 'records' ? TokenType.LEFT_BRACE : TokenType.STRING)
      )
        throw invalid()
      if (depth === 2 && token !== TokenType.LEFT_BRACKET) throw invalid()
    }
    if (token === TokenType.LEFT_BRACE || token === TokenType.LEFT_BRACKET)
      depth++
    if (token === TokenType.RIGHT_BRACE || token === TokenType.RIGHT_BRACKET)
      depth--
    if (depth > 128) throw invalid()
    previous = token
  }
  parser.onValue = ({ stack, key, value, parent }) => {
    if (stack.length === 1) {
      metadata.set(String(key), value)
      return
    }
    const collection = stack[2]?.key
    if (
      typeof collection !== 'string' ||
      !/^[A-Za-z][A-Za-z0-9_]{0,100}$/u.test(collection) ||
      !Array.isArray(parent) ||
      typeof key !== 'number' ||
      !value ||
      typeof value !== 'object' ||
      Array.isArray(value)
    )
      throw invalid()
    batch.push({
      collection,
      ordinal: key,
      value: value as Record<string, unknown>,
    })
  }
  parser.onError = () => {
    throw invalid()
  }
  for await (const bytes of archiveMemberChunks(
    join(directory, dataPath(feature.feature)),
  )) {
    parser.write(bytes)
    if (batch.length) {
      yield batch
      batch = []
    }
  }
  if (!parser.isEnded) parser.end()
  if (
    !fields.has('records') ||
    metadata.get('format') !== 'dosvit-municipality-feature-data/v1' ||
    metadata.get('feature') !== feature.feature ||
    metadata.get('sourceVersion') !== feature.version
  )
    throw invalid()
}
export { transformEconomicProfileGeneral } from '../economic-profile/economic-profile-transform-general'
