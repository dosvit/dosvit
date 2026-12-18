import { createReadStream } from 'node:fs'
import { open } from 'node:fs/promises'
import { basename } from 'node:path'
import { createInterface } from 'node:readline'
import { archivedFileFields } from './archived-objects'
import { enrichDocumentRelations } from './document-relations'
import { snapshotRelations } from './snapshot-relations'
import {
  type ArchivedFeature,
  type ArchivedObject,
  type ObjectCoordinate,
  objectCoordinateKey,
  TransferError,
  type UnavailableObject,
} from './transfer-model'

type RecordData = Record<string, unknown>
type RecordId = string | number
type RecordReference = { type: string; id: RecordId }
type Relation = { field: string; many: boolean; inline: boolean }
type Entry = {
  data: RecordData
  reference?: RecordReference
  links: Map<string, Set<Entry>>
}
type ForeignKey = { columnName: string; model: string; field: string }
type Table = {
  table: string
  columns: string[]
  jsonColumns: string[]
  foreignKeys: ForeignKey[]
  rows: RecordData[]
}
type SnapshotLine =
  | { excludedTables: string[] }
  | Omit<Table, 'rows'>
  | { row: RecordData; attachments?: (ObjectCoordinate & { field: string })[] }
  | { rowCount: number }

const idOf = (value: unknown): RecordId | undefined =>
  typeof value === 'string' || typeof value === 'number' ? value : undefined

const readSnapshot = async (
  path: string,
  objects: ArchivedObject[],
  unavailableObjects: UnavailableObject[],
) => {
  const archived = new Map(
    objects.map((object) => [objectCoordinateKey(object), object]),
  )
  const unavailable = new Map(
    unavailableObjects.map((object) => [objectCoordinateKey(object), object]),
  )
  const tables = new Map<string, Table>()
  let currentTable: Table | undefined
  const lines = createInterface({
    input: createReadStream(path),
    crlfDelay: Infinity,
  })
  for await (const line of lines) {
    const item = JSON.parse(line) as SnapshotLine
    if ('table' in item) {
      currentTable = { ...item, rows: [] }
      tables.set(item.table, currentTable)
    }
    if ('row' in item && currentTable) {
      for (const column of currentTable.jsonColumns) {
        const value = item.row[column]
        if (typeof value === 'string') item.row[column] = JSON.parse(value)
      }
      for (const coordinate of item.attachments ?? []) {
        const key = objectCoordinateKey(coordinate)
        const attachment = archived.get(key)
        const missing = unavailable.get(key)
        if (!attachment && !missing)
          throw new TransferError('Attachment is missing from the feature data')
        const location = attachment
          ? archivedFileFields(attachment)
          : {
              ...missing,
              path: null,
              archivePath: null,
              availability: 'unavailable',
            }
        const filename = basename(location.archivePath ?? coordinate.objectKey)
        if (currentTable.table === 'File' && coordinate.field === 'path') {
          Object.assign(item.row, location)
          item.row.filename ||= filename
        } else {
          item.row[coordinate.field] = {
            filename,
            ...location,
          }
        }
      }
      currentTable.rows.push(item.row)
    }
  }
  return tables
}

const endpoint = (definition: string) => {
  const [type = '', field] = definition.replace(/\[\]$/u, '').split('.')
  return { type, field, many: definition.endsWith('[]') }
}

export const writeSnapshotData = async (
  path: string,
  snapshot: string,
  feature: Pick<ArchivedFeature, 'feature' | 'version'>,
  objects: ArchivedObject[],
  requireOwnedFiles: boolean,
  unavailableObjects: UnavailableObject[] = [],
): Promise<void> => {
  const tables = await readSnapshot(snapshot, objects, unavailableObjects)
  const records = new Map<string, Entry[]>()
  const indexes = new Map<string, Map<string, Entry>>()
  const relations = new Map<string, Relation[]>()
  const linkedFiles = new Set<string>()
  const definitions = snapshotRelations[feature.feature] ?? {}
  const pivotTables = [...tables.values()].filter(({ table }) =>
    table.startsWith('_'),
  )
  const scalarLists = [...tables.values()].filter(
    ({ columns }) =>
      columns.includes('nodeId') &&
      columns.includes('position') &&
      columns.includes('value'),
  )
  const internalTables = new Set([...pivotTables, ...scalarLists])

  for (const table of tables.values()) {
    if (internalTables.has(table)) continue
    records.set(
      table.table,
      table.rows.map((data) => {
        const id = idOf(data.id)
        return {
          data,
          ...(id === undefined ? {} : { reference: { type: table.table, id } }),
          links: new Map(),
        }
      }),
    )
  }
  const index = (type: string, field: string) => {
    const key = `${type}.${field}`
    const existing = indexes.get(key)
    if (existing) return existing
    const entries = new Map<string, Entry>()
    for (const entry of records.get(type) ?? []) {
      const id = idOf(entry.data[field])
      if (id === undefined) continue
      if (entries.has(String(id)))
        throw new TransferError(
          `Feature data has duplicate identities for ${type}`,
        )
      entries.set(String(id), entry)
    }
    indexes.set(key, entries)
    return entries
  }
  for (const { table, rows } of scalarLists) {
    const separator = table.lastIndexOf('_')
    const type = table.slice(0, separator)
    const field = table.slice(separator + 1)
    const byOwner = new Map<Entry, unknown[]>()
    for (const row of rows.sort(
      (a, b) => Number(a.position) - Number(b.position),
    )) {
      const owner = index(type, 'id').get(String(row.nodeId))
      if (!owner) continue
      const list = byOwner.get(owner) ?? []
      list.push(row.value)
      byOwner.set(owner, list)
    }
    for (const owner of records.get(type) ?? [])
      owner.data[field] = byOwner.get(owner) ?? []
  }

  for (const { table, rows, foreignKeys } of pivotTables) {
    const definition = Object.hasOwn(definitions, table)
      ? definitions[table]
      : undefined
    if (!definition) continue
    const a = endpoint(definition[0])
    const b = endpoint(definition[1])
    for (const [owner, target] of [
      [a, b],
      [b, a],
    ] as const) {
      if (!owner.field) continue
      const fields = relations.get(owner.type) ?? []
      fields.push({
        field: owner.field,
        many: owner.many,
        inline:
          (owner.field === 'directories' && target.type === 'Directory') ||
          (owner.type !== target.type &&
            (!target.field ||
              /(?:Translation|Attachment|GalleryItem|Gallery|File)$/u.test(
                target.type,
              ))),
      })
      relations.set(owner.type, fields)
    }

    const aKey = foreignKeys.find(({ columnName }) => columnName === 'A')
    const bKey = foreignKeys.find(({ columnName }) => columnName === 'B')
    const aIndex = index(
      a.type,
      foreignKeys.find(({ model }) => model === a.type)?.field ?? 'id',
    )
    const bIndex = index(
      b.type,
      foreignKeys.find(({ model }) => model === b.type)?.field ?? 'id',
    )
    const pair = (row: RecordData, reversed: boolean) =>
      [
        aIndex.get(String(reversed ? row.B : row.A)),
        bIndex.get(String(reversed ? row.A : row.B)),
      ] as const

    let reversed = false
    let ambiguous = false
    if (a.type !== b.type) {
      if (aKey || bKey) {
        reversed = aKey?.model === b.type || bKey?.model === a.type
        ambiguous =
          (aKey !== undefined && aKey.model !== (reversed ? b.type : a.type)) ||
          (bKey !== undefined && bKey.model !== (reversed ? a.type : b.type))
      } else {
        const forward = rows.some((row) => pair(row, false).every(Boolean))
        const backward = rows.some((row) => pair(row, true).every(Boolean))
        reversed = backward
        ambiguous = forward && backward
      }
    }
    for (const row of rows) {
      const [first, second] = pair(row, reversed)
      if (ambiguous || !first?.reference || !second?.reference) continue
      for (const [owner, target, relation] of [
        [first, second, a],
        [second, first, b],
      ] as const) {
        if (!relation.field) continue
        if (target.reference?.type === 'File') {
          const path = target.data.archivePath
          if (typeof path === 'string') linkedFiles.add(path)
          else if (target.data.availability !== 'unavailable') continue
        }
        const links = owner.links.get(relation.field) ?? new Set<Entry>()
        if (links.has(target)) continue
        if (!relation.many && links.size)
          throw new TransferError(
            `Feature data has multiple records for ${relation.type}.${relation.field}`,
          )
        links.add(target)
        owner.links.set(relation.field, links)
      }
    }
  }
  if (requireOwnedFiles) {
    if (
      objects.some(
        (object) => !object.archivePath || !linkedFiles.has(object.archivePath),
      )
    )
      throw new TransferError(
        'An archived file could not be linked to its record',
      )
    records.delete('File')
  }

  const render = (
    type: string,
    entry: Entry,
    parents: Entry[] = [],
  ): RecordData => {
    const data = { ...entry.data }
    const ancestors = [...parents, entry]
    for (const { field, many, inline } of relations.get(type) ?? []) {
      const values = Array.from(entry.links.get(field) ?? [], (target) =>
        inline && !ancestors.includes(target) && target.reference
          ? render(target.reference.type, target, ancestors)
          : target.reference,
      )
      data[field] = many ? values : (values[0] ?? null)
    }
    return data
  }
  const collections: Record<string, Iterable<RecordData>> = Object.fromEntries(
    [...records].map(([type, entries]) => [
      type,
      (function* () {
        for (const entry of entries) yield render(type, entry)
      })(),
    ]),
  )
  if (feature.feature === 'documents') {
    const documents = Object.fromEntries(
      ['Document', 'Type', 'Session', 'Convocation'].map((type) => [
        type,
        Array.from(collections[type] ?? []),
      ]),
    )
    enrichDocumentRelations(documents)
    Object.assign(collections, documents)
  }
  await writeFeatureData(path, feature, collections)
}

export const writeFeatureData = async (
  path: string,
  feature: Pick<ArchivedFeature, 'feature' | 'version'>,
  records: Record<string, Iterable<unknown>>,
): Promise<void> => {
  const file = await open(path, 'wx', 0o600)
  const header = JSON.stringify(
    {
      format: 'dosvit-municipality-feature-data/v1',
      feature: feature.feature,
      sourceVersion: feature.version,
    },
    null,
    2,
  )
  let byteSize = 0
  const write = async (text: string) => {
    byteSize += Buffer.byteLength(text)
    if (byteSize > 512 * 1024 ** 2)
      throw new TransferError('Feature data exceeds the archive entry limit')
    await file.writeFile(text)
  }
  try {
    await write(`${header.slice(0, -2)},\n  "records": {`)
    let collectionSeparator = ''
    for (const [type, entries] of Object.entries(records)) {
      await write(`${collectionSeparator}\n    ${JSON.stringify(type)}: [`)
      collectionSeparator = ','
      let recordSeparator = ''
      for (const entry of entries) {
        await write(`${recordSeparator}\n      ${JSON.stringify(entry)}`)
        recordSeparator = ','
      }
      await write(recordSeparator ? '\n    ]' : ']')
    }
    await write('\n  }\n}\n')
  } finally {
    await file.close()
  }
}
