import { extname } from 'node:path'

import {
  type EconomicProfileSectionKey,
  type EconomicProfileSectionPayload,
  economicProfileAssetTargetSchema,
  economicProfileSectionKeys,
  economicProfileSectionPayloadSchema,
} from '@dosvit/contracts/economic-profile'

import type { JsonValue, LegacyRecordIdentity } from '../migration-model'
import type {
  EconomicProfileIssue,
  EconomicProfileMigrationValue,
  EconomicProfilePlan,
  EconomicProfilePlanRecord,
  EconomicProfileTargetIdFor,
} from './economic-profile-model'
import type { EconomicProfileSourceExport } from './economic-profile-source-schema'
import {
  transformEconomicProfileEconomicBase,
  transformEconomicProfileLandResources,
  transformEconomicProfileMarkets,
  transformEconomicProfilePopulation,
  transformEconomicProfileWorkforce,
} from './economic-profile-transform-economy'
import {
  transformEconomicProfileDescription,
  transformEconomicProfileGeneral,
  transformEconomicProfileStrategy,
} from './economic-profile-transform-general'
import {
  transformEconomicProfileEnvironment,
  transformEconomicProfileQualityOfLife,
  transformEconomicProfileTransport,
  transformEconomicProfileUtilities,
} from './economic-profile-transform-society-infrastructure'
import {
  createEconomicProfileTransformContext,
  economicProfileBindingLegacyId,
} from './economic-profile-transform-values'

const asJson = (value: unknown): JsonValue => value as JsonValue

const record = (
  identity: LegacyRecordIdentity,
  value: EconomicProfileMigrationValue,
): EconomicProfilePlanRecord => ({ identity, value })

const canonicalTimestamp = (value: string): string =>
  new Date(value).toISOString()

const objectExtension = (
  filename: string,
  fileId: string,
  addIssue: (issue: EconomicProfileIssue) => void,
): string => {
  const extension = extname(filename).slice(1).toLowerCase()
  if (extension === '') {
    return ''
  }
  if (!/^[a-z0-9]{1,16}$/u.test(extension)) {
    addIssue({
      severity: 'blocker',
      code: 'invalid-target-value',
      entityType: 'File',
      legacyId: fileId,
      path: 'filename',
      message: 'Economic Profile filename has no safe deterministic extension',
    })
    return ''
  }
  return `.${extension}`
}

const valueHasContent = (value: unknown): boolean => {
  if (value === null || typeof value === 'undefined') {
    return false
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return true
  }
  if (typeof value === 'string') {
    return value.trim().length > 0
  }
  if (Array.isArray(value)) {
    return value.some(valueHasContent)
  }
  if (typeof value !== 'object') {
    return false
  }
  return Object.entries(value).some(
    ([key, child]) =>
      !['id', 'kind', 'marks', 'position', 'sourceUnit', 'type'].includes(
        key,
      ) && valueHasContent(child),
  )
}

const approvedPublicSnapshot = (
  payload: EconomicProfileSectionPayload,
): unknown => {
  switch (payload.kind) {
    case 'general':
    case 'transport':
      return payload
    case 'description':
      return {
        history: payload.history,
        traditions: payload.traditions,
        location: payload.location,
        regionalSignificance: payload.regionalSignificance,
        timeline: payload.timeline.map(
          ({ excerpt: _excerpt, ...item }) => item,
        ),
      }
    case 'strategy': {
      const { financialSources: _financialSources, ...publicPayload } = payload
      return publicPayload
    }
    case 'land-resources':
      return {
        categories: payload.categories,
        freeLandDocumentAssetId: payload.freeLandDocumentAssetId,
      }
    case 'population':
      return {
        yearly: payload.yearly,
        demographicTrends: payload.demographicTrends,
        ageGroups: payload.ageGroups,
      }
    case 'workforce': {
      const {
        unemploymentByUnit: _unemploymentByUnit,
        employmentSpheres: _employmentSpheres,
        ...publicPayload
      } = payload
      return publicPayload
    }
    case 'markets': {
      const { biggestEmployers: _biggestEmployers, ...publicPayload } = payload
      return publicPayload
    }
    case 'economic-base':
      return {
        overview: payload.overview,
        production: payload.production,
        forecast: payload.forecast,
        investments: payload.investments,
        businesses: payload.businesses,
      }
    case 'environment':
      return {
        environmentalStrategy: payload.environmentalStrategy,
        commercialConstruction: payload.commercialConstruction,
      }
    case 'quality-of-life':
      return {
        educationalInstitutions: payload.educationalInstitutions,
        counts: payload.counts,
        communications: payload.communications,
      }
    case 'utilities':
      return {
        water: payload.water
          ? {
              networkLengthKilometres: payload.water.networkLengthKilometres,
              suppliedVolume: payload.water.suppliedVolume,
              wastewaterNetworkLengthKilometres:
                payload.water.wastewaterNetworkLengthKilometres,
              type: payload.water.type,
              quality: payload.water.quality,
              state: payload.water.state,
            }
          : payload.water,
        sewerage: payload.sewerage,
        heat: payload.heat
          ? {
              populationNetworkLengthKilometres:
                payload.heat.populationNetworkLengthKilometres,
              enterpriseNetworkLengthKilometres:
                payload.heat.enterpriseNetworkLengthKilometres,
            }
          : payload.heat,
        electricityYearly: payload.electricityYearly,
        gas: payload.gas,
        waste: payload.waste,
      }
  }
}

const sectionByKey = <Key extends EconomicProfileSectionKey>(
  source: EconomicProfileSourceExport,
  key: Key,
) =>
  source.sections.find(({ sectionKey }) => sectionKey === key) as Extract<
    EconomicProfileSourceExport['sections'][number],
    { readonly sectionKey: Key }
  >

const transformSections = (
  source: EconomicProfileSourceExport,
  context: ReturnType<typeof createEconomicProfileTransformContext>,
): readonly EconomicProfileSectionPayload[] => [
  transformEconomicProfileGeneral(sectionByKey(source, 'general')),
  transformEconomicProfileDescription(
    sectionByKey(source, 'description'),
    context,
  ),
  transformEconomicProfileStrategy(sectionByKey(source, 'strategy'), context),
  transformEconomicProfileLandResources(
    sectionByKey(source, 'land-resources'),
    context,
  ),
  transformEconomicProfilePopulation(
    sectionByKey(source, 'population'),
    context,
  ),
  transformEconomicProfileWorkforce(sectionByKey(source, 'workforce'), context),
  transformEconomicProfileMarkets(sectionByKey(source, 'markets'), context),
  transformEconomicProfileEconomicBase(
    sectionByKey(source, 'economic-base'),
    context,
  ),
  transformEconomicProfileEnvironment(
    sectionByKey(source, 'environment'),
    context,
  ),
  transformEconomicProfileQualityOfLife(
    sectionByKey(source, 'quality-of-life'),
    context,
  ),
  transformEconomicProfileTransport(sectionByKey(source, 'transport'), context),
  transformEconomicProfileUtilities(sectionByKey(source, 'utilities'), context),
]

const itemKeyForBinding = (
  binding: EconomicProfileSourceExport['assets']['bindings'][number],
  targetIdFor: EconomicProfileTargetIdFor,
): string => {
  if (binding.itemLegacyId === 'root') {
    return 'root'
  }
  const model =
    binding.role === 'timeline-image'
      ? 'historytimelineentry'
      : binding.role === 'brother-city-image'
        ? 'brothercity'
        : 'financialsource'
  return targetIdFor({
    entityType: `economic-profile-${model}`,
    legacyId: binding.itemLegacyId,
  })
}

export const buildEconomicProfilePlan = (
  source: EconomicProfileSourceExport,
  targetIdFor: EconomicProfileTargetIdFor,
): EconomicProfilePlan => {
  const issues: EconomicProfileIssue[] = source.exceptions.map((exception) => ({
    severity: exception.reason === 'ambiguous-relation' ? 'blocker' : 'warning',
    code: 'source-exception',
    entityType: exception.table,
    legacyId: exception.legacyId,
    path: exception.reason,
    message: 'Economic Profile source row is classified outside target content',
  }))
  const addIssue = (issue: EconomicProfileIssue): void => {
    issues.push(issue)
  }
  const context = createEconomicProfileTransformContext({
    source,
    targetIdFor,
    addIssue,
  })
  const transformed = transformSections(source, context)
  const payloadByKey = new Map<
    EconomicProfileSectionKey,
    EconomicProfileSectionPayload
  >()
  transformed.forEach((candidate) => {
    const parsed = economicProfileSectionPayloadSchema.safeParse(candidate)
    if (!parsed.success) {
      addIssue({
        severity: 'blocker',
        code: 'invalid-target-value',
        entityType: 'EconomicProfileSection',
        legacyId: candidate.kind,
        path: parsed.error.issues[0]?.path.join('.') ?? candidate.kind,
        message:
          'Economic Profile transformed section violates the target v1 schema',
      })
      payloadByKey.set(candidate.kind, candidate)
      return
    }
    payloadByKey.set(candidate.kind, parsed.data)
  })

  const fileById = new Map(source.assets.files.map((file) => [file.id, file]))
  const storedObjectRecords = source.assets.files.map((file) => {
    const objectId = targetIdFor({
      entityType: 'economic-profile-file',
      legacyId: file.id,
    })
    return record(
      { entityType: 'economic-profile-file', legacyId: file.id },
      {
        kind: 'stored-object',
        municipalityId: source.manifest.municipalityId,
        ownerFeature: 'economic-profile',
        objectKey: `economic-profile/legacy/${objectId}${objectExtension(
          file.filename,
          file.id,
          addIssue,
        )}`,
        originalName: file.filename,
        mediaType: file.sourceObject.detectedMediaType,
        sizeBytes: file.sourceObject.byteSize,
        sha256: file.sourceObject.sha256,
        state: 'ready',
        createdAt: canonicalTimestamp(file.createdAt),
        readyAt: canonicalTimestamp(source.manifest.capturedAt),
      },
    )
  })

  const sectionRecords = economicProfileSectionKeys.map((key) => {
    const envelope = sectionByKey(source, key)
    const payload = payloadByKey.get(key)
    if (!payload) {
      throw new Error(`Missing transformed Economic Profile section ${key}.`)
    }
    return record(
      { entityType: 'economic-profile-section', legacyId: key },
      {
        kind: 'section',
        key,
        payloadVersion: 1,
        payload: asJson(payload),
        isVisible: valueHasContent(approvedPublicSnapshot(payload)),
        revision: 1,
        createdAt: canonicalTimestamp(
          envelope.sourceCreatedAt ?? source.manifest.capturedAt,
        ),
        updatedAt: canonicalTimestamp(
          envelope.sourceUpdatedAt ?? source.manifest.capturedAt,
        ),
      },
    )
  })

  const timelineEdgeById = new Map(
    (
      sectionByKey(source, 'description').content?.historyTimeline ?? []
    ).flatMap((item) => item.images.map((image) => [image.id, image] as const)),
  )
  const assetRecords = source.assets.bindings.map((binding) => {
    const file = fileById.get(binding.fileId)
    if (!file) {
      throw new Error('Verified Economic Profile binding lost its File row.')
    }
    const itemKey = itemKeyForBinding(binding, targetIdFor)
    const target = economicProfileAssetTargetSchema.safeParse({
      sectionKey: binding.sectionKey,
      itemKey,
      role: binding.role,
    })
    if (!target.success) {
      addIssue({
        severity: 'blocker',
        code: 'invalid-target-value',
        entityType: 'File',
        legacyId: binding.fileId,
        path: 'assetTarget',
        message:
          'Economic Profile source binding cannot use a legal target asset slot',
      })
    }
    const legacyBindingId = economicProfileBindingLegacyId(binding)
    const sourceEdge = binding.sourceEdgeLegacyId
      ? timelineEdgeById.get(binding.sourceEdgeLegacyId)
      : undefined
    return record(
      {
        entityType: 'economic-profile-asset-binding',
        legacyId: legacyBindingId,
      },
      {
        kind: 'asset',
        sectionKey: binding.sectionKey,
        itemKey,
        role: binding.role,
        position: binding.position,
        storedObjectId: targetIdFor({
          entityType: 'economic-profile-file',
          legacyId: file.id,
        }),
        alt: binding.alt ?? null,
        caption: binding.caption ?? null,
        createdAt: canonicalTimestamp(sourceEdge?.createdAt ?? file.createdAt),
        updatedAt: canonicalTimestamp(sourceEdge?.updatedAt ?? file.updatedAt),
      },
    )
  })

  const objects = source.assets.files.map((file) => {
    const targetRecord = storedObjectRecords.find(
      ({ identity }) => identity.legacyId === file.id,
    )
    if (targetRecord?.value.kind !== 'stored-object') {
      throw new Error('Economic Profile target object plan is incomplete.')
    }
    return {
      source: {
        storageArea: file.sourceObject.storageArea,
        objectKey: file.sourceObject.objectKey,
        byteSize: file.sourceObject.byteSize,
        sha256: file.sourceObject.sha256,
      },
      target: {
        municipalityId: source.manifest.municipalityId,
        objectId: targetIdFor({
          entityType: 'economic-profile-file',
          legacyId: file.id,
        }),
        objectKey: targetRecord.value.objectKey,
        mediaType: targetRecord.value.mediaType,
      },
    }
  })

  const records = [...storedObjectRecords, ...sectionRecords, ...assetRecords]
  return {
    sourceAdapter: 'prisma1-beta5',
    featureEnabled: source.manifest.featureAssignment === 'active',
    records,
    objects,
    issues,
    counts: {
      sections: 12,
      storedObjects: storedObjectRecords.length,
      assets: assetRecords.length,
      exceptions: source.exceptions.length,
    },
    sourceManifests: {
      content: source.manifest.contentManifest.sectionsChecksum,
      assets: source.manifest.assetManifest.bindingsChecksum,
      references:
        source.manifest.referenceManifest.territorialUnitMappingsChecksum,
      exceptions: source.manifest.exceptionManifest.checksum,
    },
  }
}
