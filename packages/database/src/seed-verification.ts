import { isDeepStrictEqual } from 'node:util'

type JsonRecord = Readonly<Record<string, unknown>>

const normalize = (value: unknown): unknown => {
  if (value instanceof Date) {
    return value.toISOString()
  }
  if (Array.isArray(value)) {
    return value.map(normalize)
  }
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, nestedValue]) => [key, normalize(nestedValue)]),
    )
  }
  return value
}

const sortRecords = (records: readonly JsonRecord[]): readonly unknown[] =>
  records
    .map(normalize)
    .sort((left, right) =>
      JSON.stringify(left).localeCompare(JSON.stringify(right)),
    )

export const assertCanonicalRows = (
  owner: string,
  table: string,
  actual: readonly JsonRecord[],
  expected: readonly JsonRecord[],
): void => {
  const normalizedActual = sortRecords(actual)
  const normalizedExpected = sortRecords(expected)
  if (!isDeepStrictEqual(normalizedActual, normalizedExpected)) {
    throw new Error(
      `${owner} seed differs in ${table}: ${JSON.stringify({
        actual: normalizedActual,
        expected: normalizedExpected,
      })}`,
    )
  }
}
