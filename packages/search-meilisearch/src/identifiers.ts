import { MeilisearchError } from './error'

const municipalityIdPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u
const featureKeyPattern = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u
const localePattern = /^[a-z]{2,3}(?:-[A-Z]{2})?$/u
const rebuildGenerationPattern = /^[a-z0-9][a-z0-9_-]{7,31}$/u

const invalid = (message: string): never => {
  throw new MeilisearchError('REQUEST_REJECTED', message)
}

export const assertMunicipalityId = (value: string): void => {
  if (!municipalityIdPattern.test(value)) {
    invalid('municipalityId must be a lowercase RFC 9562 UUID.')
  }
}

export const assertRecordId = (value: string): void => {
  if (!municipalityIdPattern.test(value)) {
    invalid('recordId must be a lowercase RFC 9562 UUID.')
  }
}

export const assertFeatureKey = (value: string): void => {
  if (
    value.length > 64 ||
    !featureKeyPattern.test(value) ||
    value.includes('--')
  ) {
    invalid(
      'featureKey must be a lowercase, hyphen-separated identifier of at most 64 characters.',
    )
  }
}

export const assertLocale = (value: string): void => {
  if (value.length > 16 || !localePattern.test(value)) {
    invalid('locale must be a bounded language or language-region tag.')
  }
}

export const createProjectionDocumentId = (
  municipalityId: string,
  recordId: string,
): string => {
  assertMunicipalityId(municipalityId)
  assertRecordId(recordId)
  return `${municipalityId}_${recordId}`
}

export const createFeatureIndexUid = (
  featureKey: string,
  version = 1,
): string => {
  assertFeatureKey(featureKey)
  if (!Number.isSafeInteger(version) || version < 1 || version > 999) {
    invalid('Search index version must be an integer from 1 to 999.')
  }
  return `dosvit_${featureKey.replaceAll('-', '_')}_v${version}`
}

export const createRebuildIndexUid = (
  featureKey: string,
  version: number,
  generation: string,
): string => {
  if (!rebuildGenerationPattern.test(generation)) {
    invalid(
      'Rebuild generation must contain 8 to 32 lowercase letters, digits, underscores, or hyphens.',
    )
  }
  return `${createFeatureIndexUid(featureKey, version)}__rebuild_${generation}`
}

export const quoteFilterValue = (value: string): string => {
  if (
    value.length > 128 ||
    Array.from(value).some((character) => {
      const codePoint = character.codePointAt(0) ?? 0
      return codePoint < 32 || codePoint === 127
    })
  ) {
    invalid('Search filter value is invalid.')
  }
  return JSON.stringify(value)
}
