import { z } from 'zod'

import type { JsonValue } from '../migration-model'
import { LegacySourceCollectorError } from './collector-error'
import type { CandidateBuildContext } from './collector-model'

const offsetTimestamp = z.string().datetime({ offset: true })
const mysqlUtcTimestampPattern =
  /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.\d{1,6})?$/u

const invalid = (field: string, expected: string): never => {
  throw new LegacySourceCollectorError(
    'MYSQL_CANDIDATE_VALUE_INVALID',
    `Collected field ${field} is not ${expected}`,
  )
}

export const candidateRows = (
  context: CandidateBuildContext,
  key: string,
): readonly Record<string, JsonValue>[] => {
  const rows = context.rows[key]
  if (!rows) {
    throw new LegacySourceCollectorError(
      'MYSQL_ASSEMBLER_ROWS_MISSING',
      `Checked-in assembler did not receive query ${key}`,
    )
  }
  return rows
}

export const candidateString = (
  row: Record<string, JsonValue>,
  field: string,
): string => {
  const value = row[field]
  return typeof value === 'string' ? value : invalid(field, 'text')
}

export const candidateNullableString = (
  row: Record<string, JsonValue>,
  field: string,
): string | null => (row[field] === null ? null : candidateString(row, field))

export const candidateInteger = (
  row: Record<string, JsonValue>,
  field: string,
): number => {
  const value = row[field]
  const parsed =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && /^-?\d+$/u.test(value)
        ? Number(value)
        : Number.NaN
  return Number.isSafeInteger(parsed) ? parsed : invalid(field, 'an integer')
}

export const candidateNullableInteger = (
  row: Record<string, JsonValue>,
  field: string,
): number | null => (row[field] === null ? null : candidateInteger(row, field))

export const candidateBoolean = (
  row: Record<string, JsonValue>,
  field: string,
): boolean => {
  const value = row[field]
  if (value === true || value === 1 || value === '1') return true
  if (value === false || value === 0 || value === '0') return false
  return invalid(field, 'a MySQL Boolean')
}

export const candidateNullableBoolean = (
  row: Record<string, JsonValue>,
  field: string,
): boolean | null => (row[field] === null ? null : candidateBoolean(row, field))

export const candidateTimestamp = (
  row: Record<string, JsonValue>,
  field: string,
): string => {
  const value = candidateString(row, field)
  const normalized = mysqlUtcTimestampPattern.test(value)
    ? `${value.replace(' ', 'T')}Z`
    : value
  return offsetTimestamp.safeParse(normalized).success
    ? normalized
    : invalid(field, 'an offset-qualified timestamp')
}

export const candidateNullableTimestamp = (
  row: Record<string, JsonValue>,
  field: string,
): string | null =>
  row[field] === null ? null : candidateTimestamp(row, field)
