import { createHash } from 'node:crypto'

import type { JsonValue } from './migration-model'

const serializeCanonicalJson = (value: JsonValue): string => {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value)
  }
  if (Array.isArray(value)) {
    return `[${value.map(serializeCanonicalJson).join(',')}]`
  }

  const properties = Object.entries(value)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(
      ([key, property]) =>
        `${JSON.stringify(key)}:${serializeCanonicalJson(property)}`,
    )
  return `{${properties.join(',')}}`
}

export const checksumJson = (value: JsonValue): string =>
  createHash('sha256').update(serializeCanonicalJson(value)).digest('hex')

export const extendChecksum = (
  previousChecksum: string,
  pageChecksum: string,
): string =>
  createHash('sha256')
    .update(`${previousChecksum}:${pageChecksum}`)
    .digest('hex')

export const emptyMigrationChecksum = createHash('sha256')
  .update('')
  .digest('hex')
