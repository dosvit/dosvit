import { MeilisearchError } from './error'
import {
  assertFeatureKey,
  assertLocale,
  assertMunicipalityId,
  assertRecordId,
  createProjectionDocumentId,
} from './identifiers'

export type SearchVisibility = 'authenticated' | 'public' | 'staff'
export type SearchPublicationState =
  | 'archived'
  | 'draft'
  | 'published'
  | 'scheduled'

export type SearchProjectionDocument = {
  readonly featureKey: string
  readonly id: string
  readonly keywords: readonly string[]
  readonly locale: string
  readonly municipalityId: string
  readonly path: string
  readonly publicationState: SearchPublicationState
  readonly publishedAtUnix: number | null
  readonly publicFromUnix: number | null
  readonly publicUntilUnix: number | null
  readonly recordId: string
  readonly sourceVersion: number
  readonly summary: string | null
  readonly text: string
  readonly title: string
  readonly updatedAtUnix: number
  readonly visibility: SearchVisibility
}

export const SEARCH_PROJECTION_TEXT_MAX_LENGTH = 100_000

export const truncateSearchProjectionText = (value: string): string => {
  if (value.length <= SEARCH_PROJECTION_TEXT_MAX_LENGTH) {
    return value
  }

  let end = SEARCH_PROJECTION_TEXT_MAX_LENGTH
  const previousCodeUnit = value.charCodeAt(end - 1)
  const nextCodeUnit = value.charCodeAt(end)
  const splitsSurrogatePair =
    previousCodeUnit >= 0xd800 &&
    previousCodeUnit <= 0xdbff &&
    nextCodeUnit >= 0xdc00 &&
    nextCodeUnit <= 0xdfff
  if (splitsSurrogatePair) {
    end -= 1
  }
  return value.slice(0, end)
}

export const SEARCH_PROJECTION_ATTRIBUTES = [
  'id',
  'municipalityId',
  'featureKey',
  'recordId',
  'locale',
  'visibility',
  'publicationState',
  'publishedAtUnix',
  'publicFromUnix',
  'publicUntilUnix',
  'updatedAtUnix',
  'sourceVersion',
  'path',
  'title',
  'summary',
  'text',
  'keywords',
] as const

export const SEARCH_FILTERABLE_ATTRIBUTES = [
  'municipalityId',
  'featureKey',
  'locale',
  'visibility',
  'publicationState',
  'publishedAtUnix',
  'publicFromUnix',
  'publicUntilUnix',
] as const

export const SEARCH_SORTABLE_ATTRIBUTES = [
  'publishedAtUnix',
  'updatedAtUnix',
] as const

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const readString = (
  record: Record<string, unknown>,
  field: string,
  minimum: number,
  maximum: number,
): string => {
  const value = record[field]
  if (
    typeof value !== 'string' ||
    value.length < minimum ||
    value.length > maximum
  ) {
    throw new MeilisearchError(
      'PROTOCOL_INVALID',
      `Search document ${field} is invalid.`,
    )
  }
  return value
}

const readNullableString = (
  record: Record<string, unknown>,
  field: string,
  maximum: number,
): string | null => {
  const value = record[field]
  if (value === null) {
    return null
  }
  if (typeof value !== 'string' || value.length > maximum) {
    throw new MeilisearchError(
      'PROTOCOL_INVALID',
      `Search document ${field} is invalid.`,
    )
  }
  return value
}

const readInteger = (
  record: Record<string, unknown>,
  field: string,
): number => {
  const value = record[field]
  if (!Number.isSafeInteger(value) || (value as number) < 0) {
    throw new MeilisearchError(
      'PROTOCOL_INVALID',
      `Search document ${field} is invalid.`,
    )
  }
  return value as number
}

const readNullableInteger = (
  record: Record<string, unknown>,
  field: string,
): number | null => {
  const value = record[field]
  if (value === null) {
    return null
  }
  if (!Number.isSafeInteger(value) || (value as number) < 0) {
    throw new MeilisearchError(
      'PROTOCOL_INVALID',
      `Search document ${field} is invalid.`,
    )
  }
  return value as number
}

const assertPath = (path: string): void => {
  let decodedPath: string
  try {
    decodedPath = decodeURIComponent(path)
  } catch {
    throw new MeilisearchError(
      'REQUEST_REJECTED',
      'Search result path has invalid percent encoding.',
    )
  }

  if (
    !path.startsWith('/') ||
    path.startsWith('//') ||
    path.includes('?') ||
    path.includes('#') ||
    decodedPath.split('/').includes('..')
  ) {
    throw new MeilisearchError(
      'REQUEST_REJECTED',
      'Search result path must be a same-origin path without a query or fragment.',
    )
  }
}

const assertText = (
  value: string,
  field: string,
  minimum: number,
  maximum: number,
): void => {
  if (
    value.length < minimum ||
    value.length > maximum ||
    value.trim().length < minimum
  ) {
    throw new MeilisearchError(
      'REQUEST_REJECTED',
      `${field} must contain ${minimum} to ${maximum} characters.`,
    )
  }
}

const isVisibility = (value: unknown): value is SearchVisibility =>
  value === 'authenticated' || value === 'public' || value === 'staff'

const isPublicationState = (value: unknown): value is SearchPublicationState =>
  value === 'archived' ||
  value === 'draft' ||
  value === 'published' ||
  value === 'scheduled'

export const assertSearchProjectionDocument = (
  document: SearchProjectionDocument,
  expectedFeatureKey?: string,
): void => {
  assertMunicipalityId(document.municipalityId)
  assertRecordId(document.recordId)
  assertFeatureKey(document.featureKey)
  assertLocale(document.locale)
  if (
    expectedFeatureKey !== undefined &&
    document.featureKey !== expectedFeatureKey
  ) {
    throw new MeilisearchError(
      'REQUEST_REJECTED',
      'Search document featureKey does not match its target index.',
    )
  }
  if (
    document.id !==
    createProjectionDocumentId(document.municipalityId, document.recordId)
  ) {
    throw new MeilisearchError(
      'REQUEST_REJECTED',
      'Search document id must be derived from municipalityId and recordId.',
    )
  }
  if (!isVisibility(document.visibility)) {
    throw new MeilisearchError(
      'REQUEST_REJECTED',
      'Search document visibility is invalid.',
    )
  }
  if (!isPublicationState(document.publicationState)) {
    throw new MeilisearchError(
      'REQUEST_REJECTED',
      'Search document publicationState is invalid.',
    )
  }
  assertText(document.title, 'Search document title', 1, 300)
  assertText(
    document.text,
    'Search document text',
    0,
    SEARCH_PROJECTION_TEXT_MAX_LENGTH,
  )
  if (document.summary !== null) {
    assertText(document.summary, 'Search document summary', 0, 1_000)
  }
  assertPath(document.path)
  if (
    document.keywords.length > 100 ||
    document.keywords.some(
      (keyword) =>
        keyword.length < 1 || keyword.length > 100 || keyword.trim().length < 1,
    )
  ) {
    throw new MeilisearchError(
      'REQUEST_REJECTED',
      'Search document keywords are invalid.',
    )
  }
  for (const [field, value] of [
    ['sourceVersion', document.sourceVersion],
    ['updatedAtUnix', document.updatedAtUnix],
  ] as const) {
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new MeilisearchError(
        'REQUEST_REJECTED',
        `Search document ${field} must be a non-negative safe integer.`,
      )
    }
  }
  for (const [field, value] of [
    ['publishedAtUnix', document.publishedAtUnix],
    ['publicFromUnix', document.publicFromUnix],
    ['publicUntilUnix', document.publicUntilUnix],
  ] as const) {
    if (value !== null && (!Number.isSafeInteger(value) || value < 0)) {
      throw new MeilisearchError(
        'REQUEST_REJECTED',
        `Search document ${field} must be null or a non-negative safe integer.`,
      )
    }
  }
  if (
    document.publicFromUnix !== null &&
    document.publicUntilUnix !== null &&
    document.publicFromUnix >= document.publicUntilUnix
  ) {
    throw new MeilisearchError(
      'REQUEST_REJECTED',
      'Search document publicFromUnix must precede publicUntilUnix.',
    )
  }
}

export const parseSearchProjectionDocument = (
  value: unknown,
): SearchProjectionDocument => {
  if (!isRecord(value)) {
    throw new MeilisearchError(
      'PROTOCOL_INVALID',
      'Meilisearch returned a non-object search hit.',
    )
  }

  const visibility = value.visibility
  const publicationState = value.publicationState
  if (!isVisibility(visibility) || !isPublicationState(publicationState)) {
    throw new MeilisearchError(
      'PROTOCOL_INVALID',
      'Meilisearch returned an invalid publication policy.',
    )
  }

  const keywordsValue = value.keywords
  if (
    !Array.isArray(keywordsValue) ||
    keywordsValue.length > 100 ||
    keywordsValue.some(
      (keyword) => typeof keyword !== 'string' || keyword.length > 100,
    )
  ) {
    throw new MeilisearchError(
      'PROTOCOL_INVALID',
      'Meilisearch returned invalid search keywords.',
    )
  }

  const document: SearchProjectionDocument = {
    id: readString(value, 'id', 1, 128),
    municipalityId: readString(value, 'municipalityId', 36, 36),
    featureKey: readString(value, 'featureKey', 1, 64),
    recordId: readString(value, 'recordId', 36, 36),
    locale: readString(value, 'locale', 2, 16),
    visibility,
    publicationState,
    publishedAtUnix: readNullableInteger(value, 'publishedAtUnix'),
    publicFromUnix: readNullableInteger(value, 'publicFromUnix'),
    publicUntilUnix: readNullableInteger(value, 'publicUntilUnix'),
    updatedAtUnix: readInteger(value, 'updatedAtUnix'),
    sourceVersion: readInteger(value, 'sourceVersion'),
    path: readString(value, 'path', 1, 2_000),
    title: readString(value, 'title', 1, 300),
    summary: readNullableString(value, 'summary', 1_000),
    text: readString(value, 'text', 0, SEARCH_PROJECTION_TEXT_MAX_LENGTH),
    keywords: keywordsValue as string[],
  }

  try {
    assertSearchProjectionDocument(document)
  } catch (error) {
    if (error instanceof MeilisearchError) {
      throw new MeilisearchError('PROTOCOL_INVALID', error.message)
    }
    throw error
  }
  return document
}
