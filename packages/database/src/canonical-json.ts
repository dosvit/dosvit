import { createHash } from 'node:crypto'

export type CanonicalJsonValue =
  | boolean
  | number
  | string
  | null
  | readonly CanonicalJsonValue[]
  | { readonly [key: string]: CanonicalJsonValue }

export const serializeCanonicalJson = (value: CanonicalJsonValue): string => {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) {
    return `[${value.map(serializeCanonicalJson).join(',')}]`
  }
  return `{${Object.entries(value)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(
      ([key, item]) => `${JSON.stringify(key)}:${serializeCanonicalJson(item)}`,
    )
    .join(',')}}`
}

export const checksumCanonicalJson = (value: CanonicalJsonValue): string =>
  createHash('sha256').update(serializeCanonicalJson(value)).digest('hex')
