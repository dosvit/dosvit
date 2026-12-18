import { createOriginalObjectKey } from '@dosvit/storage/object-key'

import { checksumJson } from '../canonical-json'
import type { LegacyRecordIdentity } from '../migration-model'
import type {
  ServicesMigrationValue,
  ServicesPlan,
  ServicesPlannedObject,
  ServicesPlanRecord,
} from './services-model'
import {
  addDuplicateSlugIssues,
  canonicalFallbackRelationIds,
  exactUkrainianTranslation,
  orderedRelationIds,
  ServicesPlanIssues,
  targetExternalUrl,
  targetIcon,
  targetNullableText,
  targetSlug,
  targetSort,
  targetText,
  uniqueLegacyIndex,
} from './services-plan-validation'
import { convertLegacyServicesHtml } from './services-rich-text'
import type {
  ServicesSourceExport,
  ServicesSourceRecords,
} from './services-source'

type TargetIdFor = (identity: LegacyRecordIdentity) => string
type LegacySection = ServicesSourceRecords['sections'][number]
type LegacyService = ServicesSourceRecords['services'][number]
type LegacyMirror = ServicesSourceRecords['documentMirrors'][number]
type ReferenceKind = keyof ServicesSourceRecords['resolvedReferences']

const sourceOrder = <Record extends { readonly id: string }>(
  left: Record,
  right: Record,
): number => left.id.localeCompare(right.id)

const stableCreatedOrder = <
  Record extends { readonly createdAt: string; readonly id: string },
>(
  left: Record,
  right: Record,
): number =>
  left.createdAt.localeCompare(right.createdAt) ||
  left.id.localeCompare(right.id)

const addRichText = (
  records: ServicesPlanIssues,
  input: {
    readonly entityType: string
    readonly legacyId: string
    readonly path: string
    readonly html: string | null
  },
) => {
  const converted = convertLegacyServicesHtml(input.html, input)
  records.values.push(...converted.issues)
  return converted
}

const referenceIndexes = (
  records: ServicesSourceRecords,
  issues: ServicesPlanIssues,
): Readonly<Record<ReferenceKind, ReadonlyMap<string, string>>> => {
  const create = (kind: ReferenceKind): ReadonlyMap<string, string> => {
    const result = new Map<string, string>()
    const targetOwners = new Map<string, string>()
    for (const reference of records.resolvedReferences[kind]) {
      if (result.has(reference.legacyId)) {
        issues.add(
          { entityType: `resolved-${kind}`, legacyId: reference.legacyId },
          {
            severity: 'blocker',
            code: 'invalid-reference',
            path: `resolvedReferences.${kind}`,
            message: `Resolved ${kind} reference is duplicated`,
          },
        )
        continue
      }
      const priorLegacyId = targetOwners.get(reference.targetId)
      if (priorLegacyId && priorLegacyId !== reference.legacyId) {
        issues.add(
          { entityType: `resolved-${kind}`, legacyId: reference.legacyId },
          {
            severity: 'blocker',
            code: 'invalid-reference',
            path: `resolvedReferences.${kind}`,
            message: `Target ${reference.targetId} is assigned to multiple legacy ${kind} identities`,
          },
        )
      }
      result.set(reference.legacyId, reference.targetId)
      targetOwners.set(reference.targetId, reference.legacyId)
    }
    return result
  }

  return {
    communityStructureUnits: create('communityStructureUnits'),
    enterprises: create('enterprises'),
    newsTags: create('newsTags'),
    documentTags: create('documentTags'),
    documents: create('documents'),
  }
}

const resolveReference = (
  indexes: Readonly<Record<ReferenceKind, ReadonlyMap<string, string>>>,
  kind: ReferenceKind,
  legacyId: string | null,
  identity: LegacyRecordIdentity,
  path: string,
  issues: ServicesPlanIssues,
): string | null => {
  if (legacyId === null) {
    return null
  }
  const targetId = indexes[kind].get(legacyId)
  if (targetId) {
    return targetId
  }
  issues.add(identity, {
    severity: 'blocker',
    code: 'invalid-reference',
    path,
    message: `${kind} legacy identity ${legacyId} has no reviewed target mapping`,
  })
  return null
}

const uniqueMirrorIndex = (
  entityType: string,
  mirrors: readonly LegacyMirror[],
  issues: ServicesPlanIssues,
): ReadonlyMap<string, LegacyMirror> => {
  const result = new Map<string, LegacyMirror>()
  const owningIds = new Map<string, string>()
  for (const mirror of mirrors) {
    if (result.has(mirror.entityId)) {
      issues.add(
        { entityType, legacyId: mirror.entityId },
        {
          severity: 'blocker',
          code: 'duplicate-source-identity',
          path: 'entityId',
          message: `${entityType} mirror identity is duplicated`,
        },
      )
      continue
    }
    const priorEntityId = owningIds.get(mirror.id)
    if (priorEntityId && priorEntityId !== mirror.entityId) {
      issues.add(
        { entityType, legacyId: mirror.entityId },
        {
          severity: 'blocker',
          code: 'invalid-reference',
          path: 'id',
          message: `Owning identity ${mirror.id} appears in multiple mirror rows`,
        },
      )
    }
    result.set(mirror.entityId, mirror)
    owningIds.set(mirror.id, mirror.entityId)
  }
  return result
}

const buildSettingsRecord = (
  source: ServicesSourceExport,
  issues: ServicesPlanIssues,
): ServicesPlanRecord => {
  const identity = {
    entityType: 'service-catalog-settings',
    legacyId: 'default',
  }
  if (source.records.abouts.length > 1) {
    issues.add(identity, {
      severity: 'blocker',
      code: 'invalid-about-cardinality',
      path: 'records.abouts',
      message:
        'Multiple legacy About rows require one reviewed winner; none is discarded automatically',
    })
  }
  const about = [...source.records.abouts].sort(sourceOrder)[0]
  const translation = about
    ? exactUkrainianTranslation(identity, about.translations, issues)
    : null
  const richText = addRichText(issues, {
    ...identity,
    path: translation
      ? `records.abouts.${about?.id}.translations.${translation.id}.body`
      : 'records.abouts.empty.body',
    html: translation?.body ?? '',
  })
  return {
    identity,
    value: {
      kind: 'settings',
      about: richText.document,
      aboutHtml: richText.html,
      createdAt: about?.createdAt ?? source.manifest.capturedAt,
      updatedAt: about?.updatedAt ?? source.manifest.capturedAt,
    },
  }
}

const validateSectionHierarchy = (
  sections: readonly LegacySection[],
  sectionById: ReadonlyMap<string, LegacySection>,
  issues: ServicesPlanIssues,
): void => {
  for (const section of sections) {
    const identity = { entityType: 'service-section', legacyId: section.id }
    if (section.parentId === null) {
      continue
    }
    const parent = sectionById.get(section.parentId)
    if (!parent || parent.id === section.id || parent.parentId !== null) {
      issues.add(identity, {
        severity: 'blocker',
        code: 'invalid-hierarchy',
        path: 'parentId',
        message:
          'A Section parent must exist, differ from the child, and itself be a root',
      })
    }
  }
}

const resolveResponsible = (
  section: LegacySection,
  references: ReturnType<typeof referenceIndexes>,
  issues: ServicesPlanIssues,
): {
  readonly communityUnitId: string | null
  readonly enterpriseId: string | null
} => {
  const identity = { entityType: 'service-section', legacyId: section.id }
  if (section.responsibleType === null && section.responsibleId === null) {
    return { communityUnitId: null, enterpriseId: null }
  }
  if (section.responsibleType === null || section.responsibleId === null) {
    issues.add(identity, {
      severity: 'blocker',
      code: 'invalid-reference',
      path: 'responsible',
      message:
        'Responsible type and identity must either both exist or both be null',
    })
    return { communityUnitId: null, enterpriseId: null }
  }
  if (section.responsibleType === 'CcStructureUnit') {
    return {
      communityUnitId: resolveReference(
        references,
        'communityStructureUnits',
        section.responsibleId,
        identity,
        'responsibleId',
        issues,
      ),
      enterpriseId: null,
    }
  }
  if (section.responsibleType === 'EnterprisesRegistryEnterprise') {
    return {
      communityUnitId: null,
      enterpriseId: resolveReference(
        references,
        'enterprises',
        section.responsibleId,
        identity,
        'responsibleId',
        issues,
      ),
    }
  }
  issues.add(identity, {
    severity: 'blocker',
    code: 'invalid-reference',
    path: 'responsibleType',
    message: `Unknown responsible discriminator ${section.responsibleType}`,
  })
  return { communityUnitId: null, enterpriseId: null }
}

const buildSectionRecords = (
  source: ServicesSourceExport,
  targetIdFor: TargetIdFor,
  references: ReturnType<typeof referenceIndexes>,
  issues: ServicesPlanIssues,
): readonly ServicesPlanRecord[] => {
  const sectionById = uniqueLegacyIndex(
    'service-section',
    source.records.sections,
    issues,
  )
  validateSectionHierarchy(source.records.sections, sectionById, issues)

  const sectionValues = source.records.sections.map((section) => {
    const identity = { entityType: 'service-section', legacyId: section.id }
    const translation = exactUkrainianTranslation(
      identity,
      section.translations,
      issues,
    )
    const slug = targetSlug(identity, 'slug', section.slug, issues)
    const title = targetText(
      identity,
      'title',
      translation?.title ?? '',
      300,
      issues,
    )
    const welcome = addRichText(issues, {
      ...identity,
      path: translation
        ? `translations.${translation.id}.welcome`
        : 'translations.missing.welcome',
      html: translation?.welcome ?? '',
    })
    const iconKey = targetIcon(identity, section.icon, issues)
    if (
      section.status === 'ACTIVE' &&
      section.parentId === null &&
      iconKey === null
    ) {
      issues.add(identity, {
        severity: 'blocker',
        code: 'invalid-target-value',
        path: 'icon',
        message: 'A published root Section requires a reviewed icon key',
      })
    }
    const responsible = resolveResponsible(section, references, issues)
    return {
      source: section,
      slug,
      record: {
        identity,
        value: {
          kind: 'section',
          state: section.status === 'ACTIVE' ? 'published' : 'draft',
          slug: slug ?? '',
          title,
          welcome: welcome.document,
          welcomeHtml: welcome.html,
          iconKey,
          sortOrder: targetSort(identity, 'sort', section.sort, issues),
          parentId: section.parentId
            ? targetIdFor({
                entityType: 'service-section',
                legacyId: section.parentId,
              })
            : null,
          responsibleCommunityUnitId: responsible.communityUnitId,
          responsibleEnterpriseId: responsible.enterpriseId,
          newsTagId: resolveReference(
            references,
            'newsTags',
            section.newsTagId,
            identity,
            'newsTagId',
            issues,
          ),
          documentTagId: resolveReference(
            references,
            'documentTags',
            section.documentsTagId,
            identity,
            'documentsTagId',
            issues,
          ),
          createdAt: section.createdAt,
          updatedAt: section.updatedAt,
        },
      } satisfies ServicesPlanRecord,
    }
  })
  addDuplicateSlugIssues(
    'Section',
    sectionValues.map(({ source, slug }) => ({ id: source.id, slug })),
    issues,
  )

  return sectionValues
    .sort((left, right) => {
      const leftDepth = left.source.parentId === null ? 0 : 1
      const rightDepth = right.source.parentId === null ? 0 : 1
      return leftDepth - rightDepth || sourceOrder(left.source, right.source)
    })
    .map(({ record }) => record)
}

const buildServiceRecord = (
  service: LegacyService,
  sortOrder: number,
  targetIdFor: TargetIdFor,
  issues: ServicesPlanIssues,
): { readonly record: ServicesPlanRecord; readonly slug: string | null } => {
  const identity = { entityType: 'citizen-service', legacyId: service.id }
  const internal = service.type === 'INTERNAL'
  const slug = internal
    ? targetSlug(identity, 'slug', service.slug, issues)
    : service.slug === null
      ? null
      : targetSlug(identity, 'slug', service.slug, issues)
  const body = addRichText(issues, {
    ...identity,
    path: 'body',
    html: service.body,
  })
  const instructions = addRichText(issues, {
    ...identity,
    path: 'howToGet',
    html: service.howToGet,
  })
  const refusal = addRichText(issues, {
    ...identity,
    path: 'refusalGrounds',
    html: service.refusalGrounds,
  })
  if (service.sectionId === null) {
    issues.add(identity, {
      severity: 'blocker',
      code: 'invalid-relation',
      path: 'sectionId',
      message: 'Every Service requires an existing Section',
    })
  }
  return {
    slug,
    record: {
      identity,
      value: {
        kind: 'service',
        state: service.status === 'ACTIVE' ? 'published' : 'draft',
        serviceKind: internal ? 'internal' : 'external',
        sectionId: service.sectionId
          ? targetIdFor({
              entityType: 'service-section',
              legacyId: service.sectionId,
            })
          : '',
        slug,
        externalUrl: targetExternalUrl(
          identity,
          'externalUrl',
          service.externalUrl,
          !internal,
          issues,
        ),
        title: targetText(identity, 'title', service.title, 150, issues),
        sortOrder,
        body: body.document,
        bodyHtml: body.html,
        instructions: instructions.document,
        instructionsHtml: instructions.html,
        serviceTerm: targetNullableText(
          identity,
          'serviceTerm',
          service.serviceTerm,
          300,
          issues,
        ),
        refusal: refusal.document,
        refusalHtml: refusal.html,
        resultText: targetNullableText(
          identity,
          'results',
          service.results,
          300,
          issues,
        ),
        mapUrl: targetExternalUrl(identity, 'map', service.map, false, issues),
        createdAt: service.createdAt,
        updatedAt: service.updatedAt,
      },
    },
  }
}

const serviceSortOrders = (
  services: readonly LegacyService[],
): ReadonlyMap<string, number> => {
  const bySection = new Map<string, LegacyService[]>()
  for (const service of services) {
    const key = service.sectionId ?? '__missing__'
    bySection.set(key, [...(bySection.get(key) ?? []), service])
  }
  const result = new Map<string, number>()
  for (const sectionServices of bySection.values()) {
    sectionServices.sort(stableCreatedOrder).forEach((service, index) => {
      result.set(service.id, index)
    })
  }
  return result
}

const resolveOwnedRecord = <Record extends { readonly id: string }>(
  index: ReadonlyMap<string, Record>,
  legacyId: string,
  identity: LegacyRecordIdentity,
  path: string,
  issues: ServicesPlanIssues,
): Record | null => {
  const record = index.get(legacyId)
  if (record) {
    return record
  }
  issues.add(identity, {
    severity: 'blocker',
    code: 'invalid-relation',
    path,
    message: `${path} references missing owned legacy row ${legacyId}`,
  })
  return null
}

const relationRecord = (
  relationKind: 'online-link' | 'regulatory-link',
  serviceId: string,
  link: ServicesSourceRecords['externalItems'][number],
  sortOrder: number,
  issues: ServicesPlanIssues,
): ServicesPlanRecord => {
  const identity = {
    entityType: `citizen-service-${relationKind}`,
    legacyId: link.id,
  }
  return {
    identity,
    value: {
      kind: relationKind,
      serviceId,
      title: targetText(identity, 'title', link.title, 300, issues),
      url:
        targetExternalUrl(identity, 'url', link.url, true, issues) ?? link.url,
      sortOrder,
      createdAt: link.createdAt,
      updatedAt: link.updatedAt,
    },
  }
}

const fileExtension = (
  filename: string,
  identity: LegacyRecordIdentity,
  issues: ServicesPlanIssues,
): string | null => {
  const dotIndex = filename.lastIndexOf('.')
  const extension =
    dotIndex > 0 ? filename.slice(dotIndex + 1).toLowerCase() : ''
  if (!/^[a-z0-9]{1,10}$/u.test(extension)) {
    issues.add(identity, {
      severity: 'blocker',
      code: 'invalid-target-value',
      path: 'filename',
      message: 'Template filename has no safe explicit extension',
    })
    return null
  }
  return extension
}

type RelationBuildContext = {
  readonly source: ServicesSourceExport
  readonly targetIdFor: TargetIdFor
  readonly references: ReturnType<typeof referenceIndexes>
  readonly issues: ServicesPlanIssues
  readonly records: ServicesPlanRecord[]
  readonly objects: ServicesPlannedObject[]
  readonly usedExternalItems: Map<string, string>
  readonly usedRates: Set<string>
  readonly usedAttachments: Set<string>
  readonly usedFiles: Set<string>
}

const buildSimpleOwnedRelations = (
  service: LegacyService,
  serviceId: string,
  context: RelationBuildContext,
): void => {
  const identity = { entityType: 'citizen-service', legacyId: service.id }
  const links = uniqueLegacyIndex(
    'service-external-item',
    context.source.records.externalItems,
    context.issues,
  )
  for (const [relationKind, path, ids] of [
    ['online-link', 'onlineLinkIds', service.onlineLinkIds],
    ['regulatory-link', 'regulatoryLinkIds', service.regulatoryLinkIds],
  ] as const) {
    const uniqueIds = orderedRelationIds(identity, path, ids, context.issues)
    const canonicalIds = canonicalFallbackRelationIds(
      identity,
      path,
      uniqueIds,
      links,
      context.issues,
    )
    for (const [sortOrder, legacyId] of canonicalIds.entries()) {
      const link = resolveOwnedRecord(
        links,
        legacyId,
        identity,
        path,
        context.issues,
      )
      const priorRole = context.usedExternalItems.get(legacyId)
      if (priorRole) {
        context.issues.add(identity, {
          severity: 'blocker',
          code: 'invalid-relation',
          path,
          message: `ExternalItem ${legacyId} is already owned by ${priorRole}`,
        })
      } else {
        context.usedExternalItems.set(legacyId, `${service.id}/${relationKind}`)
      }
      if (link) {
        context.records.push(
          relationRecord(
            relationKind,
            serviceId,
            link,
            sortOrder,
            context.issues,
          ),
        )
      }
    }
  }

  const rates = uniqueLegacyIndex(
    'service-rate',
    context.source.records.rates,
    context.issues,
  )
  const uniqueRateIds = orderedRelationIds(
    identity,
    'rateIds',
    service.rateIds,
    context.issues,
  )
  const canonicalRateIds = canonicalFallbackRelationIds(
    identity,
    'rateIds',
    uniqueRateIds,
    rates,
    context.issues,
  )
  for (const [sortOrder, legacyId] of canonicalRateIds.entries()) {
    const rate = resolveOwnedRecord(
      rates,
      legacyId,
      identity,
      'rateIds',
      context.issues,
    )
    if (context.usedRates.has(legacyId)) {
      context.issues.add(identity, {
        severity: 'blocker',
        code: 'invalid-relation',
        path: 'rateIds',
        message: `RateItem ${legacyId} is related more than once`,
      })
    }
    context.usedRates.add(legacyId)
    if (!rate) {
      continue
    }
    const rateIdentity = { entityType: 'citizen-service-rate', legacyId }
    context.records.push({
      identity: rateIdentity,
      value: {
        kind: 'rate',
        serviceId,
        title: targetText(
          rateIdentity,
          'title',
          rate.title,
          300,
          context.issues,
        ),
        unit: targetText(rateIdentity, 'unit', rate.unit, 100, context.issues),
        rateText: targetText(
          rateIdentity,
          'rate',
          rate.rate,
          300,
          context.issues,
        ),
        note: targetNullableText(
          rateIdentity,
          'note',
          rate.note,
          500,
          context.issues,
        ),
        sortOrder,
        createdAt: rate.createdAt,
        updatedAt: rate.updatedAt,
      },
    })
  }
}

const buildTemplateRelations = (
  service: LegacyService,
  serviceId: string,
  context: RelationBuildContext,
): void => {
  const identity = { entityType: 'citizen-service', legacyId: service.id }
  const attachments = uniqueLegacyIndex(
    'service-template',
    context.source.records.attachments,
    context.issues,
  )
  const files = uniqueLegacyIndex(
    'service-template-file',
    context.source.records.files,
    context.issues,
  )
  const uniqueTemplateIds = orderedRelationIds(
    identity,
    'templateIds',
    service.templateIds,
    context.issues,
  )
  const canonicalTemplateIds = canonicalFallbackRelationIds(
    identity,
    'templateIds',
    uniqueTemplateIds,
    attachments,
    context.issues,
  )
  for (const [sortOrder, legacyId] of canonicalTemplateIds.entries()) {
    const attachment = resolveOwnedRecord(
      attachments,
      legacyId,
      identity,
      'templateIds',
      context.issues,
    )
    if (context.usedAttachments.has(legacyId)) {
      context.issues.add(identity, {
        severity: 'blocker',
        code: 'invalid-relation',
        path: 'templateIds',
        message: `Attachment ${legacyId} is owned by more than one Service`,
      })
    }
    context.usedAttachments.add(legacyId)
    if (!attachment || attachment.fileId === null) {
      if (attachment) {
        context.issues.add(identity, {
          severity: 'blocker',
          code: 'invalid-relation',
          path: 'templateIds',
          message: `Attachment ${legacyId} has no required File relation`,
        })
      }
      continue
    }
    const file = resolveOwnedRecord(
      files,
      attachment.fileId,
      identity,
      'templateIds.fileId',
      context.issues,
    )
    if (context.usedFiles.has(attachment.fileId)) {
      context.issues.add(identity, {
        severity: 'blocker',
        code: 'invalid-relation',
        path: 'templateIds.fileId',
        message: `File ${attachment.fileId} is owned by more than one Attachment`,
      })
    }
    context.usedFiles.add(attachment.fileId)
    if (!file) {
      continue
    }
    if (file.attachmentId !== attachment.id) {
      context.issues.add(identity, {
        severity: 'blocker',
        code: 'invalid-relation',
        path: 'templateIds.fileId',
        message: `Attachment ${legacyId} and File ${file.id} inverse relations disagree`,
      })
    }
    if (
      file.legacySize !== null &&
      file.legacySize !== file.sourceObject.byteSize
    ) {
      context.issues.add(
        { entityType: 'service-template-file', legacyId: file.id },
        {
          severity: 'blocker',
          code: 'invalid-relation',
          path: 'sourceObject.byteSize',
          message: 'Checksummed bytes disagree with legacy File.size',
        },
      )
    }
    if (file.updatedAt < file.createdAt) {
      context.issues.add(
        { entityType: 'service-template-file', legacyId: file.id },
        {
          severity: 'blocker',
          code: 'invalid-target-value',
          path: 'updatedAt',
          message:
            'Ready object timestamp cannot precede its creation timestamp',
        },
      )
    }
    const fileIdentity = {
      entityType: 'service-template-file',
      legacyId: file.id,
    }
    const extension = fileExtension(file.filename, fileIdentity, context.issues)
    if (!extension) {
      continue
    }
    const objectId = context.targetIdFor(fileIdentity)
    const objectKey = createOriginalObjectKey({
      municipalityId: context.source.manifest.municipalityId,
      featureKey: 'services',
      objectId,
      extension,
    })
    context.records.push({
      identity: fileIdentity,
      value: {
        kind: 'stored-object',
        municipalityId: context.source.manifest.municipalityId,
        ownerFeature: 'services',
        objectKey,
        originalName: targetText(
          fileIdentity,
          'filename',
          file.filename,
          1_024,
          context.issues,
        ),
        mediaType: targetText(
          fileIdentity,
          'mimetype',
          file.mimetype,
          255,
          context.issues,
        ),
        sizeBytes: file.sourceObject.byteSize,
        sha256: file.sourceObject.sha256,
        state: 'ready',
        createdAt: file.createdAt,
        readyAt: file.updatedAt,
      },
    })
    context.objects.push({
      source: { ...file.sourceObject },
      target: {
        municipalityId: context.source.manifest.municipalityId,
        objectId,
        objectKey,
        mediaType: file.mimetype,
      },
    })
    context.records.push({
      identity: { entityType: 'citizen-service-template', legacyId },
      value: {
        kind: 'template',
        serviceId,
        objectId,
        title: targetNullableText(
          { entityType: 'citizen-service-template', legacyId },
          'title',
          attachment.title,
          300,
          context.issues,
        ),
        sortOrder,
        createdAt: attachment.createdAt,
        updatedAt: attachment.updatedAt,
      },
    })
  }
}

const resolveMirrorReference = (
  mirrorIndex: ReadonlyMap<string, LegacyMirror>,
  mirrorEntityId: string,
  references: ReturnType<typeof referenceIndexes>,
  referenceKind: 'enterprises' | 'documents',
  identity: LegacyRecordIdentity,
  path: string,
  issues: ServicesPlanIssues,
): string | null => {
  const mirror = mirrorIndex.get(mirrorEntityId)
  if (!mirror) {
    issues.add(identity, {
      severity: 'blocker',
      code: 'invalid-reference',
      path,
      message: `Mirror identity ${mirrorEntityId} does not exist`,
    })
    return null
  }
  return resolveReference(
    references,
    referenceKind,
    mirror.id,
    identity,
    path,
    issues,
  )
}

const buildCrossFeatureRelations = (
  service: LegacyService,
  serviceId: string,
  context: RelationBuildContext,
): void => {
  const identity = { entityType: 'citizen-service', legacyId: service.id }
  const enterpriseMirrors = uniqueMirrorIndex(
    'service-enterprise-mirror',
    context.source.records.enterpriseMirrors,
    context.issues,
  )
  const documentMirrors = uniqueMirrorIndex(
    'service-document-mirror',
    context.source.records.documentMirrors,
    context.issues,
  )
  const relationTimestamp = service.updatedAt
  const uniqueProviderIds = orderedRelationIds(
    identity,
    'providerMirrorEntityIds',
    service.providerMirrorEntityIds,
    context.issues,
  )
  const canonicalProviderIds = canonicalFallbackRelationIds(
    identity,
    'providerMirrorEntityIds',
    uniqueProviderIds,
    enterpriseMirrors,
    context.issues,
  )
  for (const [sortOrder, mirrorEntityId] of canonicalProviderIds.entries()) {
    const enterpriseId = resolveMirrorReference(
      enterpriseMirrors,
      mirrorEntityId,
      context.references,
      'enterprises',
      identity,
      'providerMirrorEntityIds',
      context.issues,
    )
    if (!enterpriseId) {
      continue
    }
    context.records.push({
      identity: {
        entityType: 'citizen-service-provider-link',
        legacyId: `${service.id}:${mirrorEntityId}`,
      },
      value: {
        kind: 'provider-link',
        serviceId,
        enterpriseId,
        sortOrder,
        createdAt: service.createdAt,
        updatedAt: relationTimestamp,
      },
    })
  }

  for (const [purpose, path, ids] of [
    [
      'related',
      'relatedDocumentMirrorEntityIds',
      service.relatedDocumentMirrorEntityIds,
    ],
    [
      'rate-regulation',
      'rateRegulationDocumentMirrorEntityIds',
      service.rateRegulationDocumentMirrorEntityIds,
    ],
  ] as const) {
    const uniqueIds = orderedRelationIds(identity, path, ids, context.issues)
    const canonicalIds = canonicalFallbackRelationIds(
      identity,
      path,
      uniqueIds,
      documentMirrors,
      context.issues,
    )
    for (const [sortOrder, mirrorEntityId] of canonicalIds.entries()) {
      const documentId = resolveMirrorReference(
        documentMirrors,
        mirrorEntityId,
        context.references,
        'documents',
        identity,
        path,
        context.issues,
      )
      if (!documentId) {
        continue
      }
      context.records.push({
        identity: {
          entityType: 'citizen-service-document-link',
          legacyId: `${service.id}:${purpose}:${mirrorEntityId}`,
        },
        value: {
          kind: 'document-link',
          serviceId,
          documentId,
          purpose,
          sortOrder,
          createdAt: service.createdAt,
          updatedAt: relationTimestamp,
        },
      })
    }
  }
}

const addUnreferencedOwnedIssues = (
  source: ServicesSourceExport,
  context: RelationBuildContext,
): void => {
  for (const item of source.records.externalItems) {
    if (!context.usedExternalItems.has(item.id)) {
      context.issues.add(
        { entityType: 'service-external-item', legacyId: item.id },
        {
          severity: 'blocker',
          code: 'invalid-relation',
          path: 'records.externalItems',
          message: 'Unreferenced ExternalItem requires an explicit disposition',
        },
      )
    }
  }
  for (const rate of source.records.rates) {
    if (!context.usedRates.has(rate.id)) {
      context.issues.add(
        { entityType: 'service-rate', legacyId: rate.id },
        {
          severity: 'blocker',
          code: 'invalid-relation',
          path: 'records.rates',
          message: 'Unreferenced RateItem requires an explicit disposition',
        },
      )
    }
  }
  for (const attachment of source.records.attachments) {
    if (!context.usedAttachments.has(attachment.id)) {
      context.issues.add(
        { entityType: 'service-template', legacyId: attachment.id },
        {
          severity: 'blocker',
          code: 'invalid-relation',
          path: 'records.attachments',
          message: 'Unreferenced Attachment requires an explicit disposition',
        },
      )
    }
  }
  for (const file of source.records.files) {
    if (!context.usedFiles.has(file.id)) {
      context.issues.add(
        { entityType: 'service-template-file', legacyId: file.id },
        {
          severity: 'blocker',
          code: 'invalid-relation',
          path: 'records.files',
          message: 'Unreferenced File requires an explicit disposition',
        },
      )
    }
  }
}

const buildServiceRecords = (
  source: ServicesSourceExport,
  targetIdFor: TargetIdFor,
  references: ReturnType<typeof referenceIndexes>,
  issues: ServicesPlanIssues,
): {
  readonly records: readonly ServicesPlanRecord[]
  readonly objects: readonly ServicesPlannedObject[]
} => {
  const records: ServicesPlanRecord[] = []
  const objects: ServicesPlannedObject[] = []
  uniqueLegacyIndex('citizen-service', source.records.services, issues)
  const sectionById = new Map(
    source.records.sections.map((section) => [section.id, section]),
  )
  const sortOrders = serviceSortOrders(source.records.services)
  const relationContext: RelationBuildContext = {
    source,
    targetIdFor,
    references,
    issues,
    records,
    objects,
    usedExternalItems: new Map(),
    usedRates: new Set(),
    usedAttachments: new Set(),
    usedFiles: new Set(),
  }
  const serviceSlugs: { readonly id: string; readonly slug: string | null }[] =
    []
  for (const service of [...source.records.services].sort(sourceOrder)) {
    const identity = { entityType: 'citizen-service', legacyId: service.id }
    if (service.sectionId && !sectionById.has(service.sectionId)) {
      issues.add(identity, {
        severity: 'blocker',
        code: 'invalid-relation',
        path: 'sectionId',
        message: `Service Section ${service.sectionId} does not exist`,
      })
    }
    const built = buildServiceRecord(
      service,
      sortOrders.get(service.id) ?? 0,
      targetIdFor,
      issues,
    )
    records.push(built.record)
    serviceSlugs.push({ id: service.id, slug: built.slug })
    const serviceId = targetIdFor(built.record.identity)
    buildSimpleOwnedRelations(service, serviceId, relationContext)
    buildTemplateRelations(service, serviceId, relationContext)
    buildCrossFeatureRelations(service, serviceId, relationContext)
  }
  addDuplicateSlugIssues('Service', serviceSlugs, issues)
  addUnreferencedOwnedIssues(source, relationContext)
  return { records, objects }
}

const planCounts = (
  records: readonly ServicesPlanRecord[],
): ServicesPlan['counts'] => {
  const values = records.map(({ value }) => value)
  const count = (kind: ServicesMigrationValue['kind']): number =>
    values.filter((value) => value.kind === kind).length
  const sections = values.filter(
    (value): value is Extract<ServicesMigrationValue, { kind: 'section' }> =>
      value.kind === 'section',
  )
  const services = values.filter(
    (value): value is Extract<ServicesMigrationValue, { kind: 'service' }> =>
      value.kind === 'service',
  )
  const documentLinks = values.filter(
    (
      value,
    ): value is Extract<ServicesMigrationValue, { kind: 'document-link' }> =>
      value.kind === 'document-link',
  )
  return {
    settings: count('settings'),
    sections: sections.length,
    publishedSections: sections.filter(({ state }) => state === 'published')
      .length,
    draftSections: sections.filter(({ state }) => state === 'draft').length,
    services: services.length,
    publishedServices: services.filter(({ state }) => state === 'published')
      .length,
    draftServices: services.filter(({ state }) => state === 'draft').length,
    onlineLinks: count('online-link'),
    regulatoryLinks: count('regulatory-link'),
    rates: count('rate'),
    templates: count('template'),
    providerLinks: count('provider-link'),
    relatedDocumentLinks: documentLinks.filter(
      ({ purpose }) => purpose === 'related',
    ).length,
    rateRegulationDocumentLinks: documentLinks.filter(
      ({ purpose }) => purpose === 'rate-regulation',
    ).length,
  }
}

const publicRoutes = (
  records: readonly ServicesPlanRecord[],
  targetIdFor: TargetIdFor,
): readonly string[] => {
  const sectionById = new Map(
    records
      .filter(
        (
          record,
        ): record is ServicesPlanRecord & {
          readonly value: Extract<ServicesMigrationValue, { kind: 'section' }>
        } => record.value.kind === 'section',
      )
      .map((record) => [targetIdFor(record.identity), record.value]),
  )
  const isPublicSection = (
    section: Extract<ServicesMigrationValue, { kind: 'section' }>,
  ): boolean => {
    if (section.state !== 'published') {
      return false
    }
    if (section.parentId === null) {
      return true
    }
    return sectionById.get(section.parentId)?.state === 'published'
  }
  const routes = new Set<string>(['/services'])
  for (const section of sectionById.values()) {
    if (isPublicSection(section) && section.slug.length > 0) {
      routes.add(`/services/${section.slug}`)
    }
  }
  for (const record of records) {
    if (
      record.value.kind !== 'service' ||
      record.value.state !== 'published' ||
      record.value.serviceKind !== 'internal' ||
      !record.value.slug
    ) {
      continue
    }
    const section = sectionById.get(record.value.sectionId)
    if (section && isPublicSection(section)) {
      routes.add(`/services/${section.slug}/${record.value.slug}`)
    }
  }
  return [...routes].sort()
}

export const buildServicesPlan = (
  source: ServicesSourceExport & {
    readonly manifest: ServicesSourceExport['manifest'] & {
      readonly sourceVersion: '0.0.1-beta.18'
    }
  },
  targetIdFor: TargetIdFor,
): ServicesPlan => {
  const issues = new ServicesPlanIssues()
  if (source.manifest.abandonedPrefixedTables.length > 0) {
    for (const table of source.manifest.abandonedPrefixedTables) {
      issues.add(
        { entityType: 'services-source-schema', legacyId: table },
        {
          severity: 'blocker',
          code: 'abandoned-migration-residue',
          path: 'manifest.abandonedPrefixedTables',
          message:
            'A ___ or ____ table from the abandoned migration exists; source sets are never merged heuristically',
        },
      )
    }
  }
  const references = referenceIndexes(source.records, issues)
  const settings = buildSettingsRecord(source, issues)
  const sections = buildSectionRecords(source, targetIdFor, references, issues)
  const services = buildServiceRecords(source, targetIdFor, references, issues)
  const records = [settings, ...sections, ...services.records]
  return {
    sourceVersion: source.manifest.sourceVersion,
    featureEnabled: source.manifest.featureAssignment === 'active',
    records,
    objects: services.objects,
    issues: issues.values,
    counts: planCounts(records),
    routes: publicRoutes(records, targetIdFor),
    sourceInventoryChecksum: checksumJson(source.records),
  }
}
