import { randomUUID } from 'node:crypto'
import type {
  EconomicProfileAdminSection,
  EconomicProfileAsset,
  EconomicProfilePublicSection,
  EconomicProfileSectionKey,
  EconomicProfileSectionPayload,
} from '@dosvit/contracts/economic-profile'
import {
  economicProfileAdminSectionSchema,
  economicProfileAssetSchema,
  economicProfileCategorySections,
  economicProfilePublicCategorySchema,
  economicProfilePublicSectionSchema,
  economicProfileSectionKeys,
  economicProfileSectionPayloadSchema,
  economicProfileSectionSummarySchema,
} from '@dosvit/contracts/economic-profile'
import { tiptapDocumentSchema } from '@dosvit/contracts/rich-text'
import { sanitizeRichText } from '@dosvit/rich-text'
import type {
  EconomicProfileAssetMutationResult,
  EconomicProfileAssetSeed,
  EconomicProfileAuditEvent,
  EconomicProfileAuditWriter,
  EconomicProfileMutation,
  EconomicProfileRepositorySeed,
  EconomicProfileSectionMutationResult,
  EconomicProfileSectionSeed,
  EconomicProfileStoredObjectSeed,
  InMemoryEconomicProfileRepository,
} from './repository'
import { cloneEconomicProfileAsset } from './repository'
import {
  calculateLandResourceAreas,
  economicProfileSectionMetadata,
  preservedFieldsAreUnchanged,
  sectionHasPreservedData,
  sectionHasPreservedStructure,
} from './section-policy'

const categoryTitles = {
  general: 'Загальна інформація',
  economy: 'Економіка',
  society: 'Суспільство',
  infrastructure: 'Інфраструктура',
} as const

const maximumRevision = 2_147_483_647

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const canonicalizeRepeatedValues = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    const canonicalItems = value.map(canonicalizeRepeatedValues)
    if (
      canonicalItems.length > 1 &&
      canonicalItems.every(
        (item) =>
          isRecord(item) &&
          typeof item.id === 'string' &&
          typeof item.position === 'number',
      )
    ) {
      return canonicalItems.sort(
        (left, right) =>
          (left as { position: number }).position -
            (right as { position: number }).position ||
          (left as { id: string }).id.localeCompare(
            (right as { id: string }).id,
          ),
      )
    }
    return canonicalItems
  }
  if (!isRecord(value)) {
    return value
  }
  return Object.fromEntries(
    Object.entries(value).map(([key, child]) => [
      key,
      canonicalizeRepeatedValues(child),
    ]),
  )
}

const canonicalizeSectionPayload = (
  payload: EconomicProfileSectionPayload,
): EconomicProfileSectionPayload =>
  economicProfileSectionPayloadSchema.parse(canonicalizeRepeatedValues(payload))

const cloneSectionSeed = (
  section: EconomicProfileSectionSeed,
): EconomicProfileSectionSeed => ({
  ...section,
  payload: structuredClone(section.payload),
})

const cloneAssetSeed = (
  asset: EconomicProfileAssetSeed,
): EconomicProfileAssetSeed => ({ ...asset })

const cloneStoredObject = (
  object: EconomicProfileStoredObjectSeed,
): EconomicProfileStoredObjectSeed => ({ ...object })

const cloneSeed = (
  seed: EconomicProfileRepositorySeed,
): EconomicProfileRepositorySeed => ({
  municipalityId: seed.municipalityId,
  territorialUnitIds: [...seed.territorialUnitIds],
  sections: seed.sections.map(cloneSectionSeed),
  assets: seed.assets.map(cloneAssetSeed),
  storedObjects: seed.storedObjects.map(cloneStoredObject),
})

const stripPreservedFields = (
  payload: EconomicProfileSectionPayload,
): unknown => {
  const publicPayload: unknown = structuredClone(payload)
  if (!isRecord(publicPayload)) {
    return publicPayload
  }

  switch (payload.kind) {
    case 'general':
    case 'transport':
      break
    case 'description': {
      delete publicPayload.brotherCities
      if (Array.isArray(publicPayload.timeline)) {
        for (const timelineItem of publicPayload.timeline) {
          if (isRecord(timelineItem)) {
            delete timelineItem.excerpt
          }
        }
      }
      break
    }
    case 'strategy':
      delete publicPayload.financialSources
      break
    case 'land-resources':
      delete publicPayload.commercialParcels
      break
    case 'population':
      delete publicPayload.byTerritorialUnit
      delete publicPayload.ethnicities
      delete publicPayload.confessions
      delete publicPayload.migration
      break
    case 'workforce':
      delete publicPayload.unemploymentByUnit
      delete publicPayload.employmentSpheres
      break
    case 'markets':
      delete publicPayload.biggestEmployers
      break
    case 'economic-base':
      delete publicPayload.exports
      delete publicPayload.activitySubjects
      delete publicPayload.bigCompanies
      break
    case 'environment':
      delete publicPayload.residentialConstruction
      delete publicPayload.housingStockYearly
      break
    case 'quality-of-life':
      delete publicPayload.financialInstitutions
      delete publicPayload.schools
      delete publicPayload.culturalInstitutions
      delete publicPayload.sportsInstitutions
      break
    case 'utilities': {
      if (isRecord(publicPayload.water)) {
        delete publicPayload.water.drinkingConsumption
      }
      if (isRecord(publicPayload.heat)) {
        delete publicPayload.heat.totalNetworkLengthKilometres
      }
      break
    }
  }
  return publicPayload
}

const renderPublicRichText = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    return value.map(renderPublicRichText)
  }
  if (!isRecord(value)) {
    return value
  }
  if (value.type === 'doc') {
    const document = tiptapDocumentSchema.safeParse(value)
    if (document.success) {
      return sanitizeRichText(document.data).html
    }
  }
  return Object.fromEntries(
    Object.entries(value).map(([key, child]) => [
      key,
      renderPublicRichText(child),
    ]),
  )
}

const valueHasContent = (value: unknown): boolean => {
  if (value === null || typeof value === 'undefined') {
    return false
  }
  if (typeof value === 'string') {
    const normalized = value.trim()
    if (normalized.startsWith('<') && normalized.endsWith('>')) {
      return (
        normalized
          .replace(/<[^>]*>/gu, '')
          .replace(/&(?:nbsp|#160);/gu, ' ')
          .trim().length > 0
      )
    }
    return normalized.length > 0
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return true
  }
  if (Array.isArray(value)) {
    return value.some((item) => valueHasContent(item))
  }
  if (!isRecord(value)) {
    return false
  }
  if (value.type === 'doc') {
    const document = tiptapDocumentSchema.safeParse(value)
    if (document.success) {
      return valueHasContent(sanitizeRichText(document.data).html)
    }
  }
  return Object.entries(value).some(
    ([childKey, childValue]) =>
      !['kind', 'id', 'position', 'sourceUnit'].includes(childKey) &&
      valueHasContent(childValue),
  )
}

type ExpectedAssetReference = Pick<
  EconomicProfileAssetSeed,
  'sectionKey' | 'itemKey' | 'role'
> & {
  readonly id: string
}

type EconomicProfileAssetTarget = Pick<
  EconomicProfileAssetSeed,
  'sectionKey' | 'itemKey' | 'role'
>

const expectedAssetReferences = (
  payload: EconomicProfileSectionPayload,
): ExpectedAssetReference[] => {
  switch (payload.kind) {
    case 'description':
      return [
        ...payload.timeline.flatMap((item) =>
          item.imageAssetIds.map((id) => ({
            id,
            sectionKey: 'description' as const,
            itemKey: item.id,
            role: 'timeline-image' as const,
          })),
        ),
        ...payload.brotherCities.flatMap((item) =>
          item.imageAssetId
            ? [
                {
                  id: item.imageAssetId,
                  sectionKey: 'description' as const,
                  itemKey: item.id,
                  role: 'brother-city-image' as const,
                },
              ]
            : [],
        ),
      ]
    case 'strategy':
      return [
        ...(payload.documents?.strategy
          ? [
              {
                id: payload.documents.strategy,
                sectionKey: 'strategy' as const,
                itemKey: 'root',
                role: 'strategy-document' as const,
              },
            ]
          : []),
        ...(payload.documents?.localEconomicDevelopment
          ? [
              {
                id: payload.documents.localEconomicDevelopment,
                sectionKey: 'strategy' as const,
                itemKey: 'root',
                role: 'local-economic-development-document' as const,
              },
            ]
          : []),
        ...(payload.documents?.serviceImprovement
          ? [
              {
                id: payload.documents.serviceImprovement,
                sectionKey: 'strategy' as const,
                itemKey: 'root',
                role: 'service-improvement-document' as const,
              },
            ]
          : []),
        ...payload.financialSources.flatMap((item) =>
          item.logoAssetId
            ? [
                {
                  id: item.logoAssetId,
                  sectionKey: 'strategy' as const,
                  itemKey: item.id,
                  role: 'financial-source-logo' as const,
                },
              ]
            : [],
        ),
      ]
    case 'land-resources':
      return payload.freeLandDocumentAssetId
        ? [
            {
              id: payload.freeLandDocumentAssetId,
              sectionKey: 'land-resources',
              itemKey: 'root',
              role: 'free-land-document',
            },
          ]
        : []
    case 'general':
    case 'population':
    case 'workforce':
    case 'markets':
    case 'economic-base':
    case 'environment':
    case 'quality-of-life':
    case 'transport':
    case 'utilities':
      return []
  }
}

const referencesAreBound = (
  payload: EconomicProfileSectionPayload,
  assets: ReadonlyMap<string, EconomicProfileAssetSeed>,
): boolean =>
  expectedAssetReferences(payload).every((reference) => {
    const asset = assets.get(reference.id)
    return (
      asset?.sectionKey === reference.sectionKey &&
      asset.itemKey === reference.itemKey &&
      asset.role === reference.role
    )
  })

const publicAssetReferenceIds = (
  payload: EconomicProfileSectionPayload,
): ReadonlySet<string> =>
  new Set(
    expectedAssetReferences(payload)
      .filter(
        (reference) =>
          reference.role !== 'brother-city-image' &&
          reference.role !== 'financial-source-logo',
      )
      .map((reference) => reference.id),
  )

const replaceSingleAssetReference = (
  payload: EconomicProfileSectionPayload,
  target: EconomicProfileAssetTarget,
  assetId: string | null,
): boolean => {
  switch (target.role) {
    case 'brother-city-image': {
      if (payload.kind !== 'description') {
        return false
      }
      const item = payload.brotherCities.find(
        (candidate) => candidate.id === target.itemKey,
      )
      if (!item) {
        return false
      }
      item.imageAssetId = assetId
      return true
    }
    case 'strategy-document':
    case 'local-economic-development-document':
    case 'service-improvement-document': {
      if (payload.kind !== 'strategy' || target.itemKey !== 'root') {
        return false
      }
      payload.documents ??= {
        strategy: null,
        localEconomicDevelopment: null,
        serviceImprovement: null,
      }
      if (target.role === 'strategy-document') {
        payload.documents.strategy = assetId
      } else if (target.role === 'local-economic-development-document') {
        payload.documents.localEconomicDevelopment = assetId
      } else {
        payload.documents.serviceImprovement = assetId
      }
      return true
    }
    case 'financial-source-logo': {
      if (payload.kind !== 'strategy') {
        return false
      }
      const item = payload.financialSources.find(
        (candidate) => candidate.id === target.itemKey,
      )
      if (!item) {
        return false
      }
      item.logoAssetId = assetId
      return true
    }
    case 'free-land-document':
      if (payload.kind !== 'land-resources' || target.itemKey !== 'root') {
        return false
      }
      payload.freeLandDocumentAssetId = assetId
      return true
    case 'timeline-image':
      return false
  }
}

const attachPayloadAssetReference = (
  payload: EconomicProfileSectionPayload,
  target: EconomicProfileAssetTarget,
  assetId: string,
  position: number,
): EconomicProfileSectionPayload | null => {
  const nextPayload = structuredClone(payload)
  if (target.role === 'timeline-image') {
    if (nextPayload.kind !== 'description') {
      return null
    }
    const item = nextPayload.timeline.find(
      (candidate) => candidate.id === target.itemKey,
    )
    if (
      !item ||
      item.imageAssetIds.length >= 5 ||
      position > item.imageAssetIds.length
    ) {
      return null
    }
    item.imageAssetIds.splice(position, 0, assetId)
  } else if (
    position !== 0 ||
    !replaceSingleAssetReference(nextPayload, target, assetId)
  ) {
    return null
  }
  return canonicalizeSectionPayload(nextPayload)
}

const removePayloadAssetReference = (
  payload: EconomicProfileSectionPayload,
  target: EconomicProfileAssetTarget,
  assetId: string,
): EconomicProfileSectionPayload | null => {
  const nextPayload = structuredClone(payload)
  if (target.role === 'timeline-image') {
    if (nextPayload.kind !== 'description') {
      return null
    }
    const item = nextPayload.timeline.find(
      (candidate) => candidate.id === target.itemKey,
    )
    const referenceIndex = item?.imageAssetIds.indexOf(assetId) ?? -1
    if (!item || referenceIndex < 0) {
      return null
    }
    item.imageAssetIds.splice(referenceIndex, 1)
  } else {
    const reference = expectedAssetReferences(nextPayload).find(
      (candidate) =>
        candidate.id === assetId &&
        candidate.sectionKey === target.sectionKey &&
        candidate.itemKey === target.itemKey &&
        candidate.role === target.role,
    )
    if (!reference || !replaceSingleAssetReference(nextPayload, target, null)) {
      return null
    }
  }
  return canonicalizeSectionPayload(nextPayload)
}

const reorderPayloadAssetReferences = (
  payload: EconomicProfileSectionPayload,
  target: EconomicProfileAssetTarget,
  orderedAssetIds: readonly string[],
): EconomicProfileSectionPayload | null => {
  const nextPayload = structuredClone(payload)
  if (target.role === 'timeline-image') {
    if (nextPayload.kind !== 'description') {
      return null
    }
    const item = nextPayload.timeline.find(
      (candidate) => candidate.id === target.itemKey,
    )
    if (!item) {
      return null
    }
    item.imageAssetIds = [...orderedAssetIds]
  } else {
    const expectedIds = expectedAssetReferences(nextPayload)
      .filter(
        (reference) =>
          reference.sectionKey === target.sectionKey &&
          reference.itemKey === target.itemKey &&
          reference.role === target.role,
      )
      .map((reference) => reference.id)
    if (
      expectedIds.length !== orderedAssetIds.length ||
      expectedIds.some((id, index) => id !== orderedAssetIds[index])
    ) {
      return null
    }
  }
  return canonicalizeSectionPayload(nextPayload)
}

const reconciledSectionAssets = (
  sectionKey: EconomicProfileSectionKey,
  payload: EconomicProfileSectionPayload,
  assets: ReadonlyMap<string, EconomicProfileAssetSeed>,
  updatedAt: string,
): {
  readonly retained: readonly EconomicProfileAssetSeed[]
  readonly removed: readonly EconomicProfileAssetSeed[]
  readonly changed: boolean
} => {
  const nextPositions = new Map<string, number>()
  const targetCounts = new Map<string, number>()
  for (const reference of expectedAssetReferences(payload)) {
    const targetKey = `${reference.itemKey}\u0000${reference.role}`
    const position = targetCounts.get(targetKey) ?? 0
    targetCounts.set(targetKey, position + 1)
    nextPositions.set(reference.id, position)
  }

  const retained: EconomicProfileAssetSeed[] = []
  const removed: EconomicProfileAssetSeed[] = []
  let changed = false
  for (const asset of assets.values()) {
    if (asset.sectionKey !== sectionKey) {
      continue
    }
    const position = nextPositions.get(asset.id)
    if (typeof position === 'undefined') {
      removed.push(asset)
      changed = true
      continue
    }
    const nextAsset =
      position === asset.position ? asset : { ...asset, position, updatedAt }
    retained.push(nextAsset)
    changed ||= nextAsset !== asset
  }
  return { retained, removed, changed }
}

const territorialUnitReferences = (
  payload: EconomicProfileSectionPayload,
): readonly string[] => {
  switch (payload.kind) {
    case 'population':
      return payload.byTerritorialUnit.map((item) => item.territorialUnitId)
    case 'workforce':
      return [
        ...payload.meanSalariesByUnit.map((item) => item.territorialUnitId),
        ...payload.unemploymentByUnit.map((item) => item.territorialUnitId),
      ]
    case 'general':
    case 'description':
    case 'strategy':
    case 'land-resources':
    case 'markets':
    case 'economic-base':
    case 'environment':
    case 'quality-of-life':
    case 'transport':
    case 'utilities':
      return []
  }
}

const targetExists = (
  payload: EconomicProfileSectionPayload,
  asset: Pick<EconomicProfileAssetSeed, 'sectionKey' | 'itemKey' | 'role'>,
): boolean => {
  if (payload.kind !== asset.sectionKey) {
    return false
  }
  switch (asset.role) {
    case 'timeline-image':
      return (
        payload.kind === 'description' &&
        payload.timeline.some((item) => item.id === asset.itemKey)
      )
    case 'brother-city-image':
      return (
        payload.kind === 'description' &&
        payload.brotherCities.some((item) => item.id === asset.itemKey)
      )
    case 'strategy-document':
    case 'local-economic-development-document':
    case 'service-improvement-document':
      return payload.kind === 'strategy' && asset.itemKey === 'root'
    case 'financial-source-logo':
      return (
        payload.kind === 'strategy' &&
        payload.financialSources.some((item) => item.id === asset.itemKey)
      )
    case 'free-land-document':
      return payload.kind === 'land-resources' && asset.itemKey === 'root'
  }
}

const isSupportedMediaType = (
  role: EconomicProfileAsset['role'],
  mediaType: string,
): boolean => {
  if (
    role === 'timeline-image' ||
    role === 'brother-city-image' ||
    role === 'financial-source-logo'
  ) {
    return mediaType.startsWith('image/')
  }
  return (
    mediaType === 'application/pdf' ||
    mediaType === 'application/msword' ||
    mediaType ===
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    mediaType === 'application/vnd.oasis.opendocument.text'
  )
}

const isPreservedAssetRole = (role: EconomicProfileAsset['role']): boolean =>
  role === 'brother-city-image' || role === 'financial-source-logo'

const assetOrder = (
  left: Pick<EconomicProfileAsset, 'position' | 'id'>,
  right: Pick<EconomicProfileAsset, 'position' | 'id'>,
): number => left.position - right.position || left.id.localeCompare(right.id)

/**
 * One complete Economic Profile aggregate for one municipality. Mutations
 * append audit before replacing state, mirroring a PostgreSQL rollback.
 */
export const createInMemoryEconomicProfileRepository = (
  originalSeed: EconomicProfileRepositorySeed,
  appendAuditEvent?: EconomicProfileAuditWriter['append'],
  createId: () => string = randomUUID,
): InMemoryEconomicProfileRepository => {
  const seed = cloneSeed(originalSeed)
  const sections = new Map(
    seed.sections.map((section) => {
      const payload = canonicalizeSectionPayload(
        economicProfileSectionPayloadSchema.parse(section.payload),
      )
      if (
        payload.kind !== section.key ||
        section.payloadVersion !== 1 ||
        section.revision < 1
      ) {
        throw new Error(`Invalid Economic Profile section ${section.key}.`)
      }
      return [section.key, { ...section, payload }] as const
    }),
  )
  const objects = new Map(
    seed.storedObjects.map((object) => [object.id, object]),
  )
  const territorialUnitIds = new Set(seed.territorialUnitIds)
  const assets = new Map<string, EconomicProfileAssetSeed>()
  for (const asset of seed.assets) {
    if (assets.has(asset.id)) {
      throw new Error(`Duplicate Economic Profile asset ${asset.id}.`)
    }
    assets.set(asset.id, asset)
  }
  const auditEvents: EconomicProfileAuditEvent[] = []

  for (const asset of assets.values()) {
    const section = sections.get(asset.sectionKey)
    const object = objects.get(asset.storedObjectId)
    if (!section || !object || !targetExists(section.payload, asset)) {
      throw new Error(`Invalid Economic Profile asset binding ${asset.id}.`)
    }
  }
  for (const section of sections.values()) {
    const expectedReferences = expectedAssetReferences(section.payload)
    if (!referencesAreBound(section.payload, assets)) {
      throw new Error(
        `Economic Profile section ${section.key} has an invalid asset reference.`,
      )
    }
    const expectedById = new Map(
      expectedReferences.map((reference) => [reference.id, reference]),
    )
    for (const asset of assets.values()) {
      if (asset.sectionKey !== section.key) {
        continue
      }
      const reference = expectedById.get(asset.id)
      if (
        !reference ||
        reference.itemKey !== asset.itemKey ||
        reference.role !== asset.role
      ) {
        throw new Error(
          `Economic Profile asset ${asset.id} has no payload reference.`,
        )
      }
    }
    if (section.payload.kind === 'description') {
      for (const timelineItem of section.payload.timeline) {
        const boundIds = [...assets.values()]
          .filter(
            (asset) =>
              asset.sectionKey === 'description' &&
              asset.itemKey === timelineItem.id &&
              asset.role === 'timeline-image',
          )
          .sort(assetOrder)
          .map((asset) => asset.id)
        if (
          boundIds.length !== timelineItem.imageAssetIds.length ||
          boundIds.some((id, index) => id !== timelineItem.imageAssetIds[index])
        ) {
          throw new Error(
            `Economic Profile timeline ${timelineItem.id} has inconsistent asset order.`,
          )
        }
      }
    }
    if (
      territorialUnitReferences(section.payload).some(
        (id) => !territorialUnitIds.has(id),
      )
    ) {
      throw new Error(
        `Economic Profile section ${section.key} has a foreign territorial-unit reference.`,
      )
    }
  }

  const recordAudit = async (
    event: EconomicProfileAuditEvent,
  ): Promise<void> => {
    await appendAuditEvent?.(event)
    auditEvents.push(structuredClone(event))
  }

  const resolveAsset = (
    asset: EconomicProfileAssetSeed,
  ): EconomicProfileAsset => {
    const object = objects.get(asset.storedObjectId)
    if (
      !object ||
      object.municipalityId !== seed.municipalityId ||
      object.ownerFeature !== 'economic-profile' ||
      object.state !== 'ready'
    ) {
      throw new Error(`Economic Profile asset ${asset.id} is not ready.`)
    }
    return {
      id: asset.id,
      sectionKey: asset.sectionKey,
      itemKey: asset.itemKey,
      role: asset.role,
      position: asset.position,
      alt: asset.alt,
      caption: asset.caption,
      object: {
        id: object.id,
        originalName: object.originalName,
        mediaType: object.mediaType,
        sizeBytes: object.sizeBytes,
        downloadUrl: object.downloadUrl,
        imageUrl: object.imageUrl,
      },
      createdAt: asset.createdAt,
      updatedAt: asset.updatedAt,
    }
  }

  const sectionAssets = (
    key: EconomicProfileSectionKey,
  ): EconomicProfileAsset[] =>
    [...assets.values()]
      .filter((asset) => asset.sectionKey === key)
      .map(resolveAsset)
      .sort(assetOrder)

  const replaceSectionAssets = (
    key: EconomicProfileSectionKey,
    replacements: readonly EconomicProfileAssetSeed[],
  ): void => {
    for (const asset of assets.values()) {
      if (asset.sectionKey === key) {
        assets.delete(asset.id)
      }
    }
    for (const asset of replacements) {
      assets.set(asset.id, asset)
    }
  }

  const toAdminSection = (
    section: EconomicProfileSectionSeed,
  ): EconomicProfileAdminSection =>
    economicProfileAdminSectionSchema.parse({
      ...section,
      category: economicProfileSectionMetadata[section.key].category,
      assets: sectionAssets(section.key),
      preservedFieldPaths: economicProfileSectionMetadata[
        section.key
      ].preservedFields.map((field) => `${section.key}.${field}`),
    })

  const toPublicSection = (
    section: EconomicProfileSectionSeed,
  ): EconomicProfilePublicSection => {
    const publicPayload = renderPublicRichText(
      stripPreservedFields(section.payload),
    )
    const referencedAssetIds = publicAssetReferenceIds(section.payload)
    return economicProfilePublicSectionSchema.parse({
      key: section.key,
      category: economicProfileSectionMetadata[section.key].category,
      anchor: `economic-profile-${section.key}`,
      payloadVersion: section.payloadVersion,
      payload: publicPayload,
      assets: sectionAssets(section.key).filter((asset) =>
        referencedAssetIds.has(asset.id),
      ),
      hasData: valueHasContent(publicPayload),
    })
  }

  const revisionConflict = (
    section: EconomicProfileSectionSeed,
  ): EconomicProfileSectionMutationResult => ({
    kind: 'revision-conflict',
    currentRevision: section.revision,
  })

  const assetRevisionConflict = (
    section: EconomicProfileSectionSeed,
  ): EconomicProfileAssetMutationResult => ({
    kind: 'revision-conflict',
    currentRevision: section.revision,
  })

  const createAudit = (
    mutation: EconomicProfileMutation,
    action: EconomicProfileAuditEvent['action'],
    section: EconomicProfileSectionSeed,
    nextRevision: number,
    nextVisibility: boolean,
    assetId: string | null,
    changedFields: readonly string[],
  ): EconomicProfileAuditEvent => ({
    actor: {
      kind: 'authenticated',
      id: mutation.actor.id,
      municipalityId: mutation.actor.municipalityId,
      subject: mutation.actor.subject,
      organizationId: mutation.actor.organizationId,
      displayName: mutation.actor.displayName,
    },
    requestId: mutation.requestId,
    featureKey: 'economic-profile',
    action,
    target: {
      type: assetId ? 'economic-profile-asset' : 'economic-profile-section',
      id: assetId ?? section.key,
    },
    details: {
      sectionKey: section.key,
      previousRevision: section.revision,
      revision: nextRevision,
      previousVisibility: section.isVisible,
      visibility: nextVisibility,
      assetId,
      changedFields: [...changedFields],
    },
    occurredAt: mutation.occurredAt,
  })

  const bumpSection = (
    section: EconomicProfileSectionSeed,
    occurredAt: Date,
  ): EconomicProfileSectionSeed => {
    if (section.revision >= maximumRevision) {
      throw new Error(
        `Economic Profile section ${section.key} exhausted its revision range.`,
      )
    }
    return {
      ...section,
      revision: section.revision + 1,
      updatedAt: occurredAt.toISOString(),
    }
  }

  return {
    async getCategory(category, core) {
      const publicSections = economicProfileCategorySections[category]
        .map((key) => sections.get(key))
        .filter((section): section is EconomicProfileSectionSeed =>
          Boolean(section?.isVisible),
        )
        .map(toPublicSection)
        .filter((section) => section.hasData)

      if (category !== 'general' && publicSections.length === 0) {
        return null
      }
      return economicProfilePublicCategorySchema.parse({
        category,
        title: categoryTitles[category],
        path: `/economic-profile/${category}`,
        core: structuredClone(core),
        sections: publicSections,
      })
    },

    async listSections() {
      return economicProfileSectionKeys.map((key) => {
        const section = sections.get(key)
        return economicProfileSectionSummarySchema.parse({
          key,
          category: economicProfileSectionMetadata[key].category,
          isVisible: section?.isVisible ?? false,
          hasContent: section ? valueHasContent(section.payload) : false,
          revision: section?.revision ?? null,
          updatedAt: section?.updatedAt ?? null,
          hasPreservedFields: section
            ? sectionHasPreservedData(section.payload)
            : false,
          reviewWarnings: [],
        })
      })
    },

    async findSection(key) {
      const section = sections.get(key)
      return section ? toAdminSection(section) : null
    },

    async saveSection(input, mutation) {
      const parsed = economicProfileSectionPayloadSchema.safeParse(
        input.payload,
      )
      if (!parsed.success || parsed.data.kind !== input.key) {
        return { kind: 'invalid-payload' }
      }
      if (input.payloadVersion !== 1) {
        return { kind: 'unsupported-payload-version' }
      }

      const current = sections.get(input.key)
      const canonicalPayload = canonicalizeSectionPayload(parsed.data)
      if (!current) {
        if (input.expectedRevision !== 0) {
          return { kind: 'not-found' }
        }
        if (sectionHasPreservedStructure(canonicalPayload)) {
          return { kind: 'invalid-payload' }
        }
        const timestamp = mutation.occurredAt.toISOString()
        const created: EconomicProfileSectionSeed = {
          key: input.key,
          payloadVersion: 1,
          payload: canonicalPayload,
          isVisible: false,
          revision: 1,
          createdAt: timestamp,
          updatedAt: timestamp,
        }
        if (
          !referencesAreBound(created.payload, assets) ||
          territorialUnitReferences(created.payload).some(
            (id) => !territorialUnitIds.has(id),
          )
        ) {
          return { kind: 'invalid-reference' }
        }
        await recordAudit(
          createAudit(
            mutation,
            'economic-profile.section.saved',
            { ...created, revision: 0 },
            1,
            false,
            null,
            ['payload'],
          ),
        )
        sections.set(input.key, created)
        return { kind: 'saved', section: toAdminSection(created) }
      }

      if (current.revision !== input.expectedRevision) {
        return revisionConflict(current)
      }
      if (current.revision >= maximumRevision) {
        return revisionConflict(current)
      }
      if (!preservedFieldsAreUnchanged(current.payload, canonicalPayload)) {
        return { kind: 'invalid-payload' }
      }
      if (
        !referencesAreBound(canonicalPayload, assets) ||
        territorialUnitReferences(canonicalPayload).some(
          (id) => !territorialUnitIds.has(id),
        )
      ) {
        return { kind: 'invalid-reference' }
      }
      const timestamp = mutation.occurredAt.toISOString()
      const reconciledAssets = reconciledSectionAssets(
        input.key,
        canonicalPayload,
        assets,
        timestamp,
      )
      const saved: EconomicProfileSectionSeed = {
        ...bumpSection(current, mutation.occurredAt),
        payload: canonicalPayload,
      }
      await recordAudit(
        createAudit(
          mutation,
          'economic-profile.section.saved',
          current,
          saved.revision,
          saved.isVisible,
          null,
          reconciledAssets.changed ? ['payload', 'assets'] : ['payload'],
        ),
      )
      for (const asset of reconciledAssets.removed) {
        assets.delete(asset.id)
      }
      for (const asset of reconciledAssets.retained) {
        assets.set(asset.id, asset)
      }
      sections.set(input.key, saved)
      return { kind: 'saved', section: toAdminSection(saved) }
    },

    async setSectionVisibility(input, mutation) {
      const current = sections.get(input.key)
      if (!current) {
        return { kind: 'not-found' }
      }
      if (current.revision !== input.expectedRevision) {
        return revisionConflict(current)
      }
      if (current.revision >= maximumRevision) {
        return revisionConflict(current)
      }
      const saved = {
        ...bumpSection(current, mutation.occurredAt),
        isVisible: input.isVisible,
      }
      await recordAudit(
        createAudit(
          mutation,
          'economic-profile.section.visibility-changed',
          current,
          saved.revision,
          saved.isVisible,
          null,
          ['isVisible'],
        ),
      )
      sections.set(input.key, saved)
      return { kind: 'saved', section: toAdminSection(saved) }
    },

    async attachAsset(input, mutation) {
      const section = sections.get(input.sectionKey)
      if (!section) {
        return { kind: 'not-found' }
      }
      if (section.revision !== input.expectedRevision) {
        return assetRevisionConflict(section)
      }
      if (section.revision >= maximumRevision) {
        return assetRevisionConflict(section)
      }
      if (isPreservedAssetRole(input.role)) {
        return { kind: 'invalid-target' }
      }
      const target = {
        sectionKey: input.sectionKey,
        itemKey: input.itemKey,
        role: input.role,
      }
      if (!targetExists(section.payload, target)) {
        return { kind: 'invalid-target' }
      }
      const object = objects.get(input.objectId)
      if (
        !object ||
        object.municipalityId !== seed.municipalityId ||
        object.ownerFeature !== 'economic-profile' ||
        object.state !== 'ready'
      ) {
        return { kind: 'object-not-ready' }
      }
      if (!isSupportedMediaType(input.role, object.mediaType)) {
        return { kind: 'unsupported-media-type' }
      }

      const group = [...assets.values()].filter(
        (asset) =>
          asset.sectionKey === input.sectionKey &&
          asset.itemKey === input.itemKey &&
          asset.role === input.role,
      )
      if (
        (input.role === 'timeline-image' &&
          (group.length >= 5 || input.position > group.length)) ||
        (input.role !== 'timeline-image' && input.position !== 0)
      ) {
        return { kind: 'invalid-target' }
      }
      const id = createId()
      if (assets.has(id)) {
        throw new Error(`Economic Profile asset ID ${id} already exists.`)
      }
      const nextPayload = attachPayloadAssetReference(
        section.payload,
        target,
        id,
        input.position,
      )
      if (!nextPayload) {
        return { kind: 'invalid-target' }
      }

      const nextRevision = section.revision + 1
      const timestamp = mutation.occurredAt.toISOString()
      const replaced = input.role === 'timeline-image' ? [] : group
      const asset: EconomicProfileAssetSeed = {
        id,
        sectionKey: input.sectionKey,
        itemKey: input.itemKey,
        role: input.role,
        position: input.position,
        storedObjectId: input.objectId,
        alt: input.alt,
        caption: input.caption,
        createdAt: timestamp,
        updatedAt: timestamp,
      }
      const prospectiveAssets = new Map(assets)
      for (const replacedAsset of replaced) {
        prospectiveAssets.delete(replacedAsset.id)
      }
      prospectiveAssets.set(id, asset)
      const reconciledAssets = reconciledSectionAssets(
        input.sectionKey,
        nextPayload,
        prospectiveAssets,
        timestamp,
      )
      const reconciledAsset = reconciledAssets.retained.find(
        (candidate) => candidate.id === id,
      )
      if (!reconciledAsset) {
        throw new Error(
          `Economic Profile asset ${id} disappeared during reconciliation.`,
        )
      }
      const outputAsset = economicProfileAssetSchema.parse(
        resolveAsset(reconciledAsset),
      )
      await recordAudit(
        createAudit(
          mutation,
          'economic-profile.asset.attached',
          section,
          nextRevision,
          section.isVisible,
          id,
          ['payload', 'assets'],
        ),
      )
      replaceSectionAssets(input.sectionKey, reconciledAssets.retained)
      sections.set(input.sectionKey, {
        ...section,
        payload: nextPayload,
        revision: nextRevision,
        updatedAt: timestamp,
      })
      return {
        kind: 'saved',
        asset: outputAsset,
        revision: nextRevision,
      }
    },

    async removeAsset(input, mutation) {
      const section = sections.get(input.sectionKey)
      const asset = assets.get(input.id)
      if (!section || !asset || asset.sectionKey !== input.sectionKey) {
        return { kind: 'not-found' }
      }
      if (section.revision !== input.expectedRevision) {
        return {
          kind: 'revision-conflict',
          currentRevision: section.revision,
        }
      }
      if (section.revision >= maximumRevision) {
        return {
          kind: 'revision-conflict',
          currentRevision: section.revision,
        }
      }
      if (isPreservedAssetRole(asset.role)) {
        return { kind: 'invalid-target' }
      }
      const nextPayload = removePayloadAssetReference(
        section.payload,
        asset,
        asset.id,
      )
      if (!nextPayload) {
        throw new Error(
          `Economic Profile asset ${asset.id} has no removable payload reference.`,
        )
      }
      const timestamp = mutation.occurredAt.toISOString()
      const nextRevision = section.revision + 1
      const prospectiveAssets = new Map(assets)
      prospectiveAssets.delete(input.id)
      const reconciledAssets = reconciledSectionAssets(
        input.sectionKey,
        nextPayload,
        prospectiveAssets,
        timestamp,
      )
      await recordAudit(
        createAudit(
          mutation,
          'economic-profile.asset.removed',
          section,
          nextRevision,
          section.isVisible,
          input.id,
          ['payload', 'assets'],
        ),
      )
      replaceSectionAssets(input.sectionKey, reconciledAssets.retained)
      sections.set(input.sectionKey, {
        ...section,
        payload: nextPayload,
        revision: nextRevision,
        updatedAt: timestamp,
      })
      return { kind: 'removed', id: input.id, revision: nextRevision }
    },

    async reorderAssets(input, mutation) {
      const section = sections.get(input.sectionKey)
      if (!section) {
        return { kind: 'not-found' }
      }
      if (section.revision !== input.expectedRevision) {
        return {
          kind: 'revision-conflict',
          currentRevision: section.revision,
        }
      }
      if (section.revision >= maximumRevision) {
        return {
          kind: 'revision-conflict',
          currentRevision: section.revision,
        }
      }
      if (isPreservedAssetRole(input.role)) {
        return { kind: 'invalid-target' }
      }
      if (
        !targetExists(section.payload, {
          sectionKey: input.sectionKey,
          itemKey: input.itemKey,
          role: input.role,
        })
      ) {
        return { kind: 'invalid-target' }
      }
      const group = [...assets.values()]
        .filter(
          (asset) =>
            asset.sectionKey === input.sectionKey &&
            asset.itemKey === input.itemKey &&
            asset.role === input.role,
        )
        .sort(assetOrder)
      if (
        group.length === 0 ||
        group.length !== input.orderedAssetIds.length ||
        input.orderedAssetIds.some(
          (id) => !group.some((asset) => asset.id === id),
        )
      ) {
        return { kind: 'invalid-target' }
      }
      const nextPayload = reorderPayloadAssetReferences(
        section.payload,
        input,
        input.orderedAssetIds,
      )
      if (!nextPayload) {
        return { kind: 'invalid-target' }
      }
      const timestamp = mutation.occurredAt.toISOString()
      const reconciledAssets = reconciledSectionAssets(
        input.sectionKey,
        nextPayload,
        assets,
        timestamp,
      )
      const reordered = reconciledAssets.retained
        .filter(
          (asset) =>
            asset.itemKey === input.itemKey && asset.role === input.role,
        )
        .sort(assetOrder)
      const nextRevision = section.revision + 1
      await recordAudit(
        createAudit(
          mutation,
          'economic-profile.asset.reordered',
          section,
          nextRevision,
          section.isVisible,
          null,
          ['payload', 'asset.position'],
        ),
      )
      replaceSectionAssets(input.sectionKey, reconciledAssets.retained)
      sections.set(input.sectionKey, {
        ...section,
        payload: nextPayload,
        revision: nextRevision,
        updatedAt: timestamp,
      })
      return {
        kind: 'saved',
        assets: reordered.map(resolveAsset).map(cloneEconomicProfileAsset),
        revision: nextRevision,
      }
    },

    async updateAssetMetadata(input, mutation) {
      const section = sections.get(input.sectionKey)
      const current = assets.get(input.id)
      if (!section || !current || current.sectionKey !== input.sectionKey) {
        return { kind: 'not-found' }
      }
      if (section.revision !== input.expectedRevision) {
        return assetRevisionConflict(section)
      }
      if (section.revision >= maximumRevision) {
        return assetRevisionConflict(section)
      }
      if (isPreservedAssetRole(current.role)) {
        return { kind: 'invalid-target' }
      }
      const timestamp = mutation.occurredAt.toISOString()
      const saved = {
        ...current,
        alt: input.alt,
        caption: input.caption,
        updatedAt: timestamp,
      }
      const nextRevision = section.revision + 1
      await recordAudit(
        createAudit(
          mutation,
          'economic-profile.asset.metadata-updated',
          section,
          nextRevision,
          section.isVisible,
          saved.id,
          ['asset.alt', 'asset.caption'],
        ),
      )
      assets.set(saved.id, saved)
      sections.set(input.sectionKey, {
        ...section,
        revision: nextRevision,
        updatedAt: timestamp,
      })
      return {
        kind: 'saved',
        asset: resolveAsset(saved),
        revision: nextRevision,
      }
    },

    listAuditEvents: () => auditEvents.map((event) => structuredClone(event)),
  }
}

export { calculateLandResourceAreas }
