import { createHash } from 'node:crypto'

import { economicProfileSectionKeys } from '@dosvit/contracts/economic-profile'

import { checksumJson } from '../canonical-json'
import type { JsonValue } from '../migration-model'
import { EconomicProfileImportError } from './economic-profile-error'
import {
  economicProfileBeta5BusinessTableNames,
  economicProfileBeta5BusinessTableNamesChecksum,
  economicProfileBeta5Models,
  economicProfileBeta5SchemaFingerprint,
  economicProfileBeta5SourceIdentity,
} from './economic-profile-schema-inventory'
import {
  type EconomicProfileSourceAssetBinding,
  type EconomicProfileSourceExport,
  type EconomicProfileSourceSection,
  economicProfileSourceExportSchema,
} from './economic-profile-source-schema'
import { assertEconomicProfileSourceVersion } from './economic-profile-version'

const asJson = (value: unknown): JsonValue => value as JsonValue
const sameJson = (left: unknown, right: unknown): boolean =>
  checksumJson(asJson(left)) === checksumJson(asJson(right))

const assertTimezone = (timezone: string): void => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: timezone }).format(new Date(0))
  } catch {
    throw new EconomicProfileImportError(
      'ECONOMIC_PROFILE_SOURCE_TIMEZONE_INVALID',
      'Economic Profile source timezone is not a supported IANA zone',
    )
  }
}

const sortedUnique = (values: readonly string[]): readonly string[] =>
  [...new Set(values)].sort()

const assertUnique = (
  values: readonly string[],
  code: string,
  message: string,
): void => {
  if (new Set(values).size !== values.length) {
    throw new EconomicProfileImportError(code, message)
  }
}

const assertCanonicalOrder = (
  sections: readonly EconomicProfileSourceSection[],
): void => {
  const keys = sections.map(({ sectionKey }) => sectionKey)
  if (!sameJson(keys, economicProfileSectionKeys)) {
    throw new EconomicProfileImportError(
      'ECONOMIC_PROFILE_SECTION_ENVELOPE_INVALID',
      'Economic Profile export must contain the 12 known sections exactly once in canonical order',
    )
  }

  const visit = (value: unknown, path: string): void => {
    if (Array.isArray(value)) {
      const positioned = value.filter(
        (item): item is { readonly id?: string; readonly position: number } =>
          typeof item === 'object' &&
          item !== null &&
          'position' in item &&
          typeof item.position === 'number',
      )
      if (positioned.length === value.length && positioned.length > 0) {
        const positions = positioned.map(({ position }) => position)
        if (new Set(positions).size !== positions.length) {
          throw new EconomicProfileImportError(
            'ECONOMIC_PROFILE_SOURCE_POSITION_DUPLICATE',
            `Economic Profile source collection has duplicate positions at ${path}`,
          )
        }
        const identities = positioned.flatMap(({ id }) =>
          typeof id === 'string' ? [id] : [],
        )
        if (new Set(identities).size !== identities.length) {
          throw new EconomicProfileImportError(
            'ECONOMIC_PROFILE_SOURCE_ID_DUPLICATE',
            `Economic Profile source collection has duplicate identities at ${path}`,
          )
        }
        const sorted = [...positioned].sort(
          (left, right) =>
            left.position - right.position ||
            (left.id ?? '').localeCompare(right.id ?? ''),
        )
        if (!sameJson(positioned, sorted)) {
          throw new EconomicProfileImportError(
            'ECONOMIC_PROFILE_SOURCE_ORDER_INVALID',
            `Economic Profile source collection is not in canonical order at ${path}`,
          )
        }
      }
      value.forEach((item, index) => {
        visit(item, `${path}[${index}]`)
      })
      return
    }
    if (typeof value !== 'object' || value === null) {
      return
    }
    for (const [key, child] of Object.entries(value)) {
      visit(child, `${path}.${key}`)
    }
  }
  for (const section of sections) {
    visit(section.content, section.sectionKey)
  }
}

const section = <Key extends EconomicProfileSourceSection['sectionKey']>(
  source: EconomicProfileSourceExport,
  key: Key,
): Extract<EconomicProfileSourceSection, { readonly sectionKey: Key }> => {
  const match = source.sections.find(({ sectionKey }) => sectionKey === key)
  if (!match) {
    throw new EconomicProfileImportError(
      'ECONOMIC_PROFILE_SECTION_ENVELOPE_INVALID',
      'Economic Profile source section is missing',
    )
  }
  return match as Extract<
    EconomicProfileSourceSection,
    { readonly sectionKey: Key }
  >
}

const assertSharedRoot = (
  source: EconomicProfileSourceExport,
  keys: readonly EconomicProfileSourceSection['sectionKey'][],
): void => {
  const roots = keys.map((key) => {
    const value = section(source, key)
    return {
      id: value.sourceRootId,
      createdAt: value.sourceCreatedAt,
      updatedAt: value.sourceUpdatedAt,
    }
  })
  if (!roots.every((root) => sameJson(root, roots[0]))) {
    throw new EconomicProfileImportError(
      'ECONOMIC_PROFILE_SHARED_ROOT_CONFLICT',
      `Economic Profile sections derived from ${keys.join(', ')} disagree about their source root`,
    )
  }
}

const assertRootEnvelopeCompleteness = (
  sections: readonly EconomicProfileSourceSection[],
): void => {
  for (const value of sections) {
    const present = value.sourceRootId !== null
    if (
      present !== (value.content !== null) ||
      present !== (value.sourceCreatedAt !== null) ||
      present !== (value.sourceUpdatedAt !== null)
    ) {
      throw new EconomicProfileImportError(
        'ECONOMIC_PROFILE_SOURCE_ROOT_INCOMPLETE',
        `Economic Profile ${value.sectionKey} root identity, timestamps, and content must be present together`,
      )
    }
  }
}

const assertTranslationEnvelopes = (
  source: EconomicProfileSourceExport,
): void => {
  const visit = (value: unknown, path: string): void => {
    if (Array.isArray(value)) {
      value.forEach((child, index) => {
        visit(child, `${path}[${index}]`)
      })
      return
    }
    if (typeof value !== 'object' || value === null) return
    const record = value as Readonly<Record<string, unknown>>
    if (
      Object.hasOwn(record, 'translationId') ||
      Object.hasOwn(record, 'translationLang')
    ) {
      const hasIdentity =
        typeof record.translationId === 'string' &&
        record.translationId.length > 0
      const hasLocale = record.translationLang === 'uk'
      if (hasIdentity !== hasLocale) {
        throw new EconomicProfileImportError(
          'ECONOMIC_PROFILE_TRANSLATION_ENVELOPE_INCOMPLETE',
          `Economic Profile translation identity and Ukrainian locale must be present together at ${path}`,
        )
      }
    }
    for (const [key, child] of Object.entries(record)) {
      visit(child, `${path}.${key}`)
    }
  }
  for (const value of source.sections) {
    visit(value.content, value.sectionKey)
  }

  const description = section(source, 'description').content
  const strategy = section(source, 'strategy').content
  if (
    description &&
    strategy &&
    (description.translationId !== strategy.translationId ||
      description.translationLang !== strategy.translationLang)
  ) {
    throw new EconomicProfileImportError(
      'ECONOMIC_PROFILE_SHARED_TRANSLATION_CONFLICT',
      'Description and Strategy must derive from the same GeneralTranslation row',
    )
  }
}

export const expectedEconomicProfileRootRowCounts = (
  source: Pick<EconomicProfileSourceExport, 'sections'>,
): EconomicProfileSourceExport['manifest']['tableEnvelope']['rootRowCounts'] => {
  const byKey = new Map(
    source.sections.map((value) => [value.sectionKey, value] as const),
  )
  const present = (key: EconomicProfileSourceSection['sectionKey']): 0 | 1 =>
    byKey.get(key)?.sourceRootId ? 1 : 0
  const population = byKey.get('population') as
    | Extract<EconomicProfileSourceSection, { sectionKey: 'population' }>
    | undefined
  const migration =
    population?.content && population.content.migrationRootId !== null ? 1 : 0
  return {
    General: present('general'),
    LandFund: present('land-resources'),
    Population: present('population'),
    Migration: migration,
    WorkForce: present('workforce'),
    Markets: present('markets'),
    Basis: present('economic-base'),
    Society: present('environment'),
    Infrastructure: present('transport'),
  }
}

export const economicProfileSourceEvidence = (
  source: Pick<
    EconomicProfileSourceExport,
    'sections' | 'assets' | 'territorialUnitMappings' | 'exceptions'
  >,
): {
  readonly tableSnapshotRowsChecksum: string
  readonly sectionsChecksum: string
  readonly filesChecksum: string
  readonly bindingsChecksum: string
  readonly mappingsChecksum: string
  readonly exceptionsChecksum: string
  readonly totalAssetBytes: number
} => ({
  tableSnapshotRowsChecksum: checksumJson(
    asJson({
      sections: source.sections,
      assets: source.assets,
      territorialUnitMappings: source.territorialUnitMappings,
      exceptions: source.exceptions,
    }),
  ),
  sectionsChecksum: checksumJson(asJson(source.sections)),
  filesChecksum: checksumJson(asJson(source.assets.files)),
  bindingsChecksum: checksumJson(asJson(source.assets.bindings)),
  mappingsChecksum: checksumJson(asJson(source.territorialUnitMappings)),
  exceptionsChecksum: checksumJson(asJson(source.exceptions)),
  totalAssetBytes: source.assets.files.reduce(
    (total, file) => total + file.sourceObject.byteSize,
    0,
  ),
})

const bindingIdentity = (
  binding: Pick<
    EconomicProfileSourceAssetBinding,
    'sectionKey' | 'itemLegacyId' | 'role' | 'position' | 'fileId'
  >,
): string =>
  [
    binding.sectionKey,
    binding.itemLegacyId,
    binding.role,
    String(binding.position),
    binding.fileId,
  ].join('/')

const expectedContentBindings = (
  source: EconomicProfileSourceExport,
): readonly string[] => {
  const expected: string[] = []
  const add = (
    sectionKey: EconomicProfileSourceAssetBinding['sectionKey'],
    itemLegacyId: string,
    role: EconomicProfileSourceAssetBinding['role'],
    fileId: string | null | undefined,
    position = 0,
  ): void => {
    if (fileId) {
      expected.push(
        bindingIdentity({
          sectionKey,
          itemLegacyId,
          role,
          fileId,
          position,
        }),
      )
    }
  }

  const description = section(source, 'description').content
  if (description) {
    for (const item of description.historyTimeline) {
      item.images.forEach((image) => {
        add(
          'description',
          item.id,
          'timeline-image',
          image.fileId,
          image.position,
        )
      })
    }
    for (const item of description.brotherCities) {
      add('description', item.id, 'brother-city-image', item.imageFileId)
    }
  }

  const strategy = section(source, 'strategy').content
  if (strategy) {
    add('strategy', 'root', 'strategy-document', strategy.strategyBriefFileId)
    add(
      'strategy',
      'root',
      'local-economic-development-document',
      strategy.economicalDevelopmentFileId,
    )
    add(
      'strategy',
      'root',
      'service-improvement-document',
      strategy.serviceImprovementFileId,
    )
    for (const item of strategy.financialSources) {
      add('strategy', item.id, 'financial-source-logo', item.logoFileId)
    }
  }

  const land = section(source, 'land-resources').content
  if (land) {
    add('land-resources', 'root', 'free-land-document', land.freeLandFileId)
  }
  return expected.sort()
}

const assertAssets = (source: EconomicProfileSourceExport): void => {
  const files = source.assets.files
  const bindings = source.assets.bindings
  assertUnique(
    files.map(({ id }) => id),
    'ECONOMIC_PROFILE_SOURCE_FILE_DUPLICATE',
    'Economic Profile asset manifest contains duplicate File identities',
  )
  assertUnique(
    bindings.map(bindingIdentity),
    'ECONOMIC_PROFILE_SOURCE_BINDING_DUPLICATE',
    'Economic Profile asset manifest contains duplicate binding slots',
  )
  const sortedFiles = [...files].sort((left, right) =>
    left.id.localeCompare(right.id),
  )
  const sortedBindings = [...bindings].sort((left, right) =>
    bindingIdentity(left).localeCompare(bindingIdentity(right)),
  )
  if (!sameJson(files, sortedFiles) || !sameJson(bindings, sortedBindings)) {
    throw new EconomicProfileImportError(
      'ECONOMIC_PROFILE_ASSET_MANIFEST_ORDER_INVALID',
      'Economic Profile files and bindings must use canonical identity order',
    )
  }
  const fileById = new Map(files.map((file) => [file.id, file]))
  const timelineEdgeBySlot = new Map<string, string>()
  const timelineEdgeIds: string[] = []
  const description = section(source, 'description').content
  for (const item of description?.historyTimeline ?? []) {
    for (const image of item.images) {
      timelineEdgeIds.push(image.id)
      timelineEdgeBySlot.set(
        bindingIdentity({
          sectionKey: 'description',
          itemLegacyId: item.id,
          role: 'timeline-image',
          position: image.position,
          fileId: image.fileId,
        }),
        image.id,
      )
    }
  }
  assertUnique(
    timelineEdgeIds,
    'ECONOMIC_PROFILE_SOURCE_EDGE_DUPLICATE',
    'Economic Profile timeline image graph repeats a source edge identity',
  )
  const relationByRole: Readonly<
    Record<EconomicProfileSourceAssetBinding['role'], string>
  > = {
    'timeline-image': 'HistoryTimelineEntry.images.file',
    'brother-city-image': 'BrotherCity.image',
    'strategy-document': 'GeneralTranslation.strategyBrief',
    'local-economic-development-document':
      'GeneralTranslation.economicalDevelopment',
    'service-improvement-document': 'GeneralTranslation.serviceImprovement',
    'financial-source-logo': 'FinancialSource.logo',
    'free-land-document': 'LandFundTranslation.freeLand',
  }
  for (const file of files) {
    if (file.size !== null && file.size !== file.sourceObject.byteSize) {
      throw new EconomicProfileImportError(
        'ECONOMIC_PROFILE_SOURCE_FILE_SIZE_MISMATCH',
        'Economic Profile File metadata size disagrees with the immutable source object',
      )
    }
  }
  for (const binding of bindings) {
    const timelineEdgeId = timelineEdgeBySlot.get(bindingIdentity(binding))
    if (
      (binding.role === 'timeline-image' &&
        binding.sourceEdgeLegacyId !== timelineEdgeId) ||
      (binding.role !== 'timeline-image' &&
        binding.sourceEdgeLegacyId !== null &&
        typeof binding.sourceEdgeLegacyId !== 'undefined')
    ) {
      throw new EconomicProfileImportError(
        'ECONOMIC_PROFILE_ASSET_EDGE_IDENTITY_INVALID',
        'Economic Profile asset edge identity does not match the reviewed beta.5 relation model',
      )
    }
    if (binding.sourceRelation !== relationByRole[binding.role]) {
      throw new EconomicProfileImportError(
        'ECONOMIC_PROFILE_ASSET_RELATION_INVALID',
        'Economic Profile asset binding does not identify the reviewed beta.5 relation path',
      )
    }
    const file = fileById.get(binding.fileId)
    if (!file) {
      throw new EconomicProfileImportError(
        'ECONOMIC_PROFILE_ASSET_FILE_MISSING',
        'Economic Profile asset binding references an absent File row',
      )
    }
    const imageRole = [
      'timeline-image',
      'brother-city-image',
      'financial-source-logo',
    ].includes(binding.role)
    if (
      imageRole &&
      !file.sourceObject.detectedMediaType.startsWith('image/')
    ) {
      throw new EconomicProfileImportError(
        'ECONOMIC_PROFILE_ASSET_MEDIA_TYPE_INVALID',
        'Economic Profile image binding references a non-image source object',
      )
    }
    if (
      !imageRole &&
      file.sourceObject.detectedMediaType.startsWith('image/')
    ) {
      throw new EconomicProfileImportError(
        'ECONOMIC_PROFILE_ASSET_MEDIA_TYPE_INVALID',
        'Economic Profile document binding references an image source object',
      )
    }
  }
  const boundFileIds = sortedUnique(bindings.map(({ fileId }) => fileId))
  if (!sameJson(boundFileIds, files.map(({ id }) => id).sort())) {
    throw new EconomicProfileImportError(
      'ECONOMIC_PROFILE_UNCLASSIFIED_FILE',
      'Every exported Economic Profile File must be bound or classified as an exception',
    )
  }
  const actualBindings = bindings.map(bindingIdentity).sort()
  if (!sameJson(actualBindings, expectedContentBindings(source))) {
    throw new EconomicProfileImportError(
      'ECONOMIC_PROFILE_CONTENT_ASSET_MANIFEST_MISMATCH',
      'Economic Profile content file references and asset bindings disagree',
    )
  }
}

const referencedTerritorialUnitIds = (
  source: EconomicProfileSourceExport,
): readonly string[] => {
  const ids: string[] = []
  const population = section(source, 'population').content
  population?.unitsPopulation.forEach(({ unit }) => {
    ids.push(unit)
  })
  const workforce = section(source, 'workforce').content
  workforce?.meanSalaries.forEach(({ unit }) => {
    ids.push(unit)
  })
  workforce?.unemploymentByUnit.forEach(({ unit }) => {
    ids.push(unit)
  })
  return sortedUnique(ids)
}

const assertReferences = (source: EconomicProfileSourceExport): void => {
  const mappings = source.territorialUnitMappings
  assertUnique(
    mappings.map(({ legacyId }) => legacyId),
    'ECONOMIC_PROFILE_TERRITORIAL_MAPPING_DUPLICATE',
    'Economic Profile territorial-unit mapping repeats a legacy identity',
  )
  const sorted = [...mappings].sort((left, right) =>
    left.legacyId.localeCompare(right.legacyId),
  )
  if (!sameJson(mappings, sorted)) {
    throw new EconomicProfileImportError(
      'ECONOMIC_PROFILE_TERRITORIAL_MAPPING_ORDER_INVALID',
      'Economic Profile territorial-unit mappings are not canonically ordered',
    )
  }
  if (
    !sameJson(
      referencedTerritorialUnitIds(source),
      mappings.map(({ legacyId }) => legacyId),
    )
  ) {
    throw new EconomicProfileImportError(
      'ECONOMIC_PROFILE_TERRITORIAL_MAPPING_INCOMPLETE',
      'Economic Profile territorial-unit mapping must cover exactly the referenced source units',
    )
  }
}

const assertExceptions = (source: EconomicProfileSourceExport): void => {
  const knownTables = new Set<string>(economicProfileBeta5Models)
  const identities = source.exceptions.map(
    ({ table, legacyId }) => `${table}/${legacyId}`,
  )
  assertUnique(
    identities,
    'ECONOMIC_PROFILE_EXCEPTION_DUPLICATE',
    'Economic Profile exception manifest repeats a source row',
  )
  const sorted = [...source.exceptions].sort(
    (left, right) =>
      left.table.localeCompare(right.table) ||
      left.legacyId.localeCompare(right.legacyId),
  )
  if (!sameJson(source.exceptions, sorted)) {
    throw new EconomicProfileImportError(
      'ECONOMIC_PROFILE_EXCEPTION_ORDER_INVALID',
      'Economic Profile source exceptions are not canonically ordered',
    )
  }
  for (const exception of source.exceptions) {
    if (!knownTables.has(exception.table)) {
      throw new EconomicProfileImportError(
        'ECONOMIC_PROFILE_EXCEPTION_TABLE_UNKNOWN',
        'Economic Profile exception references an unknown beta.5 table',
      )
    }
    if (checksumJson(exception.row) !== exception.rowChecksum) {
      throw new EconomicProfileImportError(
        'ECONOMIC_PROFILE_EXCEPTION_CHECKSUM_MISMATCH',
        'Economic Profile exception row checksum does not match its source value',
      )
    }
  }
}

const assertManifestEvidence = (source: EconomicProfileSourceExport): void => {
  const manifest = source.manifest
  const evidence = economicProfileSourceEvidence(source)
  if (
    manifest.schemaInventoryFingerprint !==
      economicProfileBeta5SchemaFingerprint ||
    !sameJson(
      manifest.tableEnvelope.businessTableNames,
      economicProfileBeta5BusinessTableNames,
    ) ||
    manifest.tableEnvelope.businessTableNamesChecksum !==
      economicProfileBeta5BusinessTableNamesChecksum ||
    manifest.tableEnvelope.snapshotRowsChecksum !==
      evidence.tableSnapshotRowsChecksum ||
    !sameJson(
      manifest.tableEnvelope.rootRowCounts,
      expectedEconomicProfileRootRowCounts(source),
    ) ||
    manifest.contentManifest.sectionsChecksum !== evidence.sectionsChecksum ||
    manifest.assetManifest.fileCount !== source.assets.files.length ||
    manifest.assetManifest.bindingCount !== source.assets.bindings.length ||
    manifest.assetManifest.totalBytes !== evidence.totalAssetBytes ||
    manifest.assetManifest.filesChecksum !== evidence.filesChecksum ||
    manifest.assetManifest.bindingsChecksum !== evidence.bindingsChecksum ||
    manifest.referenceManifest.territorialUnitMappingCount !==
      source.territorialUnitMappings.length ||
    manifest.referenceManifest.territorialUnitMappingsChecksum !==
      evidence.mappingsChecksum ||
    manifest.exceptionManifest.count !== source.exceptions.length ||
    manifest.exceptionManifest.checksum !== evidence.exceptionsChecksum
  ) {
    throw new EconomicProfileImportError(
      'ECONOMIC_PROFILE_SOURCE_MANIFEST_MISMATCH',
      'Economic Profile immutable schema, table, content, asset, reference, or exception evidence disagrees with the export',
    )
  }
}

export type VerifiedEconomicProfileSourceExport = {
  readonly rawChecksum: string
  readonly source: EconomicProfileSourceExport
}

export const verifyEconomicProfileSourceExport = (
  input: unknown,
  rawChecksum?: string,
): VerifiedEconomicProfileSourceExport => {
  const parsed = economicProfileSourceExportSchema.safeParse(input)
  if (!parsed.success) {
    throw new EconomicProfileImportError(
      'ECONOMIC_PROFILE_EXPORT_SHAPE_INVALID',
      'Economic Profile export does not match the strict reviewed beta.5 shape',
    )
  }
  const source = parsed.data
  assertEconomicProfileSourceVersion(source.manifest.sourceVersion)
  if (
    source.manifest.sourceCommit !==
      economicProfileBeta5SourceIdentity.sourceCommit ||
    source.manifest.sourceRootTree !==
      economicProfileBeta5SourceIdentity.sourceRootTree ||
    source.manifest.datamodelTreeFingerprint !==
      economicProfileBeta5SourceIdentity.datamodelTree
  ) {
    throw new EconomicProfileImportError(
      'ECONOMIC_PROFILE_SOURCE_IDENTITY_MISMATCH',
      'Economic Profile export does not identify the reviewed beta.5 source tree',
    )
  }
  assertTimezone(source.manifest.sourceTimezone)
  if (source.manifest.mysqlSessionTimeZone !== '+00:00') {
    throw new EconomicProfileImportError(
      'ECONOMIC_PROFILE_MYSQL_TIMEZONE_INVALID',
      'Economic Profile collector must freeze MySQL reads in UTC',
    )
  }
  if (
    source.manifest.unexpectedBusinessTables.length > 0 ||
    source.manifest.abandonedPrefixedTables.length > 0 ||
    source.manifest.abandonedPrefixedTables.some(
      (name) => name.startsWith('___') || name.startsWith('____'),
    )
  ) {
    throw new EconomicProfileImportError(
      'ECONOMIC_PROFILE_SCHEMA_RESIDUE_DETECTED',
      'Economic Profile source contains unknown tables or ___/____ migration residue',
    )
  }
  assertCanonicalOrder(source.sections)
  assertRootEnvelopeCompleteness(source.sections)
  assertTranslationEnvelopes(source)
  assertSharedRoot(source, ['general', 'description', 'strategy'])
  assertSharedRoot(source, ['environment', 'quality-of-life'])
  assertSharedRoot(source, ['transport', 'utilities'])
  assertAssets(source)
  assertReferences(source)
  assertExceptions(source)
  assertManifestEvidence(source)
  return {
    rawChecksum: rawChecksum ?? checksumJson(asJson(source)),
    source,
  }
}

export const parseEconomicProfileSourceExportJson = (
  raw: string,
): VerifiedEconomicProfileSourceExport => {
  let input: unknown
  try {
    input = JSON.parse(raw) as unknown
  } catch {
    throw new EconomicProfileImportError(
      'ECONOMIC_PROFILE_EXPORT_JSON_INVALID',
      'Economic Profile export is not valid JSON',
    )
  }
  return verifyEconomicProfileSourceExport(
    input,
    createHash('sha256').update(raw).digest('hex'),
  )
}
