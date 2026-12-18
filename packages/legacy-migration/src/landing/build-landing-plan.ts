import { createHash } from 'node:crypto'

import { landingContributionDefinitions } from '@dosvit/landing/contributions'

import { checksumJson } from '../canonical-json'
import type { JsonValue } from '../migration-model'
import { landingBundledPartners } from './landing-bundled-partners'
import type { LandingTransformDecisions } from './landing-decisions'
import type {
  LandingIssue,
  LandingMigrationValue,
  LandingPlan,
  LandingPlannedObject,
  LandingPlanRecord,
  LandingSettingsValue,
} from './landing-model'
import {
  createLandingSourceCounts,
  type VerifiedLandingSourceExport,
} from './landing-source'
import type {
  LandingSourceObject,
  LandingSourceRecords,
} from './landing-source-schema'

type TargetIdFor = (identity: {
  readonly entityType: string
  readonly legacyId: string
}) => string

const contributionMap = new Map(
  landingContributionDefinitions.map((definition) => [
    `${definition.legacyWidget.applicationName}\u0000${definition.legacyWidget.name}`,
    { key: definition.key, ownerFeature: definition.featureKey },
  ]),
)

const objectExtension = {
  'image/avif': 'avif',
  'image/gif': 'gif',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
} as const

const addIssue = (
  issues: LandingIssue[],
  entityType: string,
  legacyId: string,
  issue: Omit<LandingIssue, 'entityType' | 'legacyId'>,
): void => {
  issues.push({ ...issue, entityType, legacyId })
}

const uniqueMap = <Row extends { readonly id: string }>(
  rows: readonly Row[],
  entityType: string,
  issues: LandingIssue[],
): ReadonlyMap<string, Row> => {
  const result = new Map<string, Row>()
  for (const row of rows) {
    if (result.has(row.id)) {
      addIssue(issues, entityType, row.id, {
        severity: 'blocker',
        code: 'duplicate-source-identity',
        path: 'id',
        message: `Landing ${entityType} contains a duplicate source ID`,
      })
      continue
    }
    result.set(row.id, row)
  }
  return result
}

const timestampOrder = (
  issues: LandingIssue[],
  entityType: string,
  row: {
    readonly id: string
    readonly createdAt: string
    readonly updatedAt: string
  },
): void => {
  if (Date.parse(row.createdAt) <= Date.parse(row.updatedAt)) return
  addIssue(issues, entityType, row.id, {
    severity: 'blocker',
    code: 'invalid-timestamp-order',
    path: 'updatedAt',
    message: `Landing ${entityType} updatedAt precedes createdAt`,
  })
}

const relationIndex = <Edge>(
  edges: readonly Edge[],
  owner: (edge: Edge) => string,
): ReadonlyMap<string, readonly Edge[]> => {
  const result = new Map<string, Edge[]>()
  for (const edge of edges) {
    const key = owner(edge)
    const values = result.get(key) ?? []
    values.push(edge)
    result.set(key, values)
  }
  return result
}

const assertEdges = <Edge>(input: {
  readonly edges: readonly Edge[]
  readonly relation: string
  readonly left: (edge: Edge) => string
  readonly right: (edge: Edge) => string
  readonly leftRows: ReadonlyMap<string, unknown>
  readonly rightRows: ReadonlyMap<string, unknown>
  readonly issues: LandingIssue[]
}): void => {
  const seen = new Set<string>()
  for (const edge of input.edges) {
    const left = input.left(edge)
    const right = input.right(edge)
    const key = `${left}\u0000${right}`
    if (seen.has(key)) {
      addIssue(input.issues, input.relation, key, {
        severity: 'blocker',
        code: 'duplicate-source-identity',
        path: 'relation',
        message: `Landing ${input.relation} contains a duplicate relation`,
      })
    }
    seen.add(key)
    if (!input.leftRows.has(left) || !input.rightRows.has(right)) {
      addIssue(input.issues, input.relation, key, {
        severity: 'blocker',
        code: 'invalid-relation',
        path: 'relation',
        message: `Landing ${input.relation} references a missing row`,
      })
    }
  }
}

const idsChecksum = (values: readonly string[]): string =>
  checksumJson([...values].sort())

const textSha256 = (value: string): string =>
  createHash('sha256').update(value, 'utf8').digest('hex')

const sortedByOrder = <
  Row extends { readonly id: string; readonly order: number | null },
>(
  rows: readonly Row[],
  entityType: string,
  issues: LandingIssue[],
): readonly Row[] => {
  const orders = rows
    .map(({ order }) => order)
    .filter((order): order is number => order !== null)
  if (new Set(orders).size !== orders.length) {
    addIssue(issues, entityType, '*', {
      severity: 'warning',
      code: 'duplicate-order',
      path: 'order',
      message: `Landing ${entityType} duplicate order values were made deterministic by source ID`,
    })
  }
  const unique = [...new Set(orders)].sort((left, right) => left - right)
  if (unique.some((value, index) => value !== index)) {
    addIssue(issues, entityType, '*', {
      severity: 'warning',
      code: 'sparse-order',
      path: 'order',
      message: `Landing ${entityType} sparse order was rewritten to dense zero-based order`,
    })
  }
  return [...rows].sort(
    (left, right) =>
      (left.order ?? Number.MAX_SAFE_INTEGER) -
        (right.order ?? Number.MAX_SAFE_INTEGER) ||
      left.id.localeCompare(right.id),
  )
}

const targetText = (input: {
  readonly value: string
  readonly maximum: number
  readonly nullable?: boolean
  readonly issues: LandingIssue[]
  readonly entityType: string
  readonly legacyId: string
  readonly path: string
}): string | null => {
  const trimmed = input.value.trim()
  if (trimmed.length === 0 && input.nullable) return null
  if (
    trimmed.length === 0 ||
    trimmed.length > input.maximum ||
    trimmed !== input.value
  ) {
    addIssue(input.issues, input.entityType, input.legacyId, {
      severity: 'blocker',
      code: 'invalid-target-value',
      path: input.path,
      message: `Landing ${input.path} cannot be represented without an unreviewed content change`,
    })
  }
  return trimmed || null
}

const selectTranslation = <Translation extends { readonly id: string }>(input: {
  readonly entityType: 'Informer' | 'GalleryItem' | 'Link'
  readonly ownerId: string
  readonly translationIds: readonly string[]
  readonly translations: ReadonlyMap<string, Translation>
  readonly decisions: LandingTransformDecisions
  readonly issues: LandingIssue[]
  readonly used: Set<string>
  readonly required: boolean
}): Translation | null => {
  const key = `${input.entityType}:${input.ownerId}`
  const decision = input.decisions.translations.find(
    ({ entityType, ownerId }) =>
      entityType === input.entityType && ownerId === input.ownerId,
  )
  if (!decision) {
    addIssue(input.issues, input.entityType, input.ownerId, {
      severity: 'blocker',
      code: 'decision-conflict',
      path: 'translations',
      message:
        'Landing aggregate lacks an explicit reviewed translation selection',
    })
    return null
  }
  input.used.add(key)
  if (
    decision.candidateTranslationIdsChecksum !==
      idsChecksum(input.translationIds) ||
    (decision.selectedTranslationId !== null &&
      !input.translationIds.includes(decision.selectedTranslationId)) ||
    (input.required && decision.selectedTranslationId === null)
  ) {
    addIssue(input.issues, input.entityType, input.ownerId, {
      severity: 'blocker',
      code: 'decision-conflict',
      path: 'translations',
      message:
        'Reviewed Landing translation decision does not match source candidates',
    })
    return null
  }
  if (decision.selectedTranslationId === null) return null
  const selected = input.translations.get(decision.selectedTranslationId)
  if (selected) return selected
  addIssue(input.issues, input.entityType, input.ownerId, {
    severity: 'blocker',
    code: 'invalid-relation',
    path: 'translations',
    message: 'Selected Landing translation row is missing',
  })
  return null
}

const defaultSettings = (capturedAt: string): LandingSettingsValue => ({
  kind: 'settings',
  singleton: true,
  emblemSize: 'medium',
  titleSize: 'medium',
  emblemAlignment: 'left',
  identitySurface: 'cover',
  informersSurface: 'separate',
  coverMode: 'single',
  coverObjectId: null,
  showCommunityHead: true,
  informerSize: 'large',
  informerCardsHaveBackground: true,
  welcomeEnabled: false,
  welcomeText: null,
  shortcutCorner: 'medium',
  shortcutShape: 'square',
  shortcutSize: 'large',
  youtubeVideoId: null,
  createdAt: capturedAt,
  updatedAt: capturedAt,
})

const sizeMap = { SMALL: 'small', MIDDLE: 'medium', BIG: 'large' } as const

const settingValue = (input: {
  readonly settings: LandingSourceRecords['settings'][number]
  readonly coverObjectId: string | null
  readonly decisions: LandingTransformDecisions
  readonly issues: LandingIssue[]
  readonly usedVideos: Set<string>
  readonly usedWelcome: Set<string>
}): LandingSettingsValue => {
  const source = input.settings
  const rawWelcome = source.welcomeMessage?.replace(/\r\n?/gu, '\n') ?? ''
  const replacement = input.decisions.welcomeTextReplacements.find(
    ({ settingsId }) => settingsId === source.id,
  )
  const requiresReplacement =
    /<[^>]+>/u.test(rawWelcome) ||
    rawWelcome.trim().length > 300 ||
    rawWelcome.trim() !== rawWelcome
  let welcomeText = rawWelcome.trim() || null
  if (requiresReplacement) {
    if (
      !replacement ||
      replacement.sourceTextSha256 !== textSha256(rawWelcome)
    ) {
      addIssue(input.issues, 'Settings', source.id, {
        severity: 'blocker',
        code: 'decision-conflict',
        path: 'welcomeMessage',
        message:
          'Landing markup, boundary whitespace, or overlong welcome text lacks a matching reviewed replacement',
      })
    } else {
      input.usedWelcome.add(source.id)
      welcomeText = replacement.targetText
      addIssue(input.issues, 'Settings', source.id, {
        severity: 'warning',
        code: 'reviewed-replacement',
        path: 'welcomeMessage',
        message:
          'Landing welcome text uses a checksummed reviewed plain-text replacement',
      })
    }
  }
  const videoDecision = input.decisions.videos.find(
    ({ settingsId }) => settingsId === source.id,
  )
  let youtubeVideoId: string | null = null
  if (!videoDecision || videoDecision.sourceValue !== source.video) {
    addIssue(input.issues, 'Settings', source.id, {
      severity: 'blocker',
      code: 'decision-conflict',
      path: 'video',
      message: 'Landing Settings lacks an exact reviewed YouTube decision',
    })
  } else {
    input.usedVideos.add(source.id)
    youtubeVideoId = videoDecision.youtubeVideoId
  }
  const value: LandingSettingsValue = {
    kind: 'settings',
    singleton: true,
    emblemSize:
      source.blazonSize === 'INACTIVE'
        ? 'hidden'
        : sizeMap[source.blazonSize ?? 'MIDDLE'],
    titleSize: sizeMap[source.titleFontSize ?? 'MIDDLE'],
    emblemAlignment: source.blazonPosition === 'CENTER' ? 'center' : 'left',
    identitySurface:
      source.blazonTitleView === 'OVER_COVER' ? 'separate' : 'cover',
    informersSurface:
      source.informersView === 'ON_THE_COVER' ? 'cover' : 'separate',
    coverMode:
      source.coverType === 'SLIDER'
        ? 'slider'
        : source.coverType === 'VIDEO'
          ? 'video'
          : 'single',
    coverObjectId: input.coverObjectId,
    showCommunityHead: source.displayHead ?? true,
    informerSize: sizeMap[source.informerSize ?? 'BIG'],
    informerCardsHaveBackground: source.informerWithCover ?? true,
    welcomeEnabled:
      (source.displayWelcomeMessage ?? true) && welcomeText !== null,
    welcomeText,
    shortcutCorner:
      source.tilesCornerType === 'SHARP'
        ? 'sharp'
        : source.tilesCornerType === 'CURLED'
          ? 'rounded'
          : 'medium',
    shortcutShape:
      source.tilesShape === 'RECTANGULAR' ? 'rectangular' : 'square',
    shortcutSize: source.tilesSize === 'SMALL' ? 'small' : 'large',
    youtubeVideoId,
    createdAt: source.createdAt,
    updatedAt: source.updatedAt,
  }
  if (
    (value.emblemAlignment === 'center' && value.showCommunityHead) ||
    (value.identitySurface === 'separate' &&
      value.informersSurface === 'separate') ||
    (value.shortcutShape === 'rectangular' && value.shortcutSize !== 'large') ||
    (value.shortcutSize === 'small' && value.shortcutShape !== 'square') ||
    (value.coverMode === 'video' && value.youtubeVideoId === null)
  ) {
    addIssue(input.issues, 'Settings', source.id, {
      severity: 'blocker',
      code: 'invalid-settings',
      path: 'appearance',
      message: 'Landing Settings violates a target appearance invariant',
    })
  }
  return value
}

const emptyCounts = (): Record<LandingMigrationValue['kind'], number> => ({
  settings: 0,
  'stored-object': 0,
  'gallery-item': 0,
  informer: 0,
  shortcut: 0,
  section: 0,
  partner: 0,
  'useful-link': 0,
})

export const buildLandingPlan = (
  verified: VerifiedLandingSourceExport,
  decisions: LandingTransformDecisions,
  targetIdFor: TargetIdFor,
): LandingPlan => {
  const source = verified.source
  const records = source.records
  const issues: LandingIssue[] = []
  const planned: LandingPlanRecord[] = []
  const objects: LandingPlannedObject[] = []
  const files = uniqueMap(records.files, 'File', issues)
  const settings = uniqueMap(records.settings, 'Settings', issues)
  const informers = uniqueMap(records.informers, 'Informer', issues)
  const informerTranslations = uniqueMap(
    records.informerTranslations,
    'InformerTranslation',
    issues,
  )
  uniqueMap(records.tiles, 'Tile', issues)
  uniqueMap(records.widgets, 'Widget', issues)
  const partners = uniqueMap(records.partners, 'Partner', issues)
  const links = uniqueMap(records.links, 'Link', issues)
  const linkTranslations = uniqueMap(
    records.linkTranslations,
    'LinkTranslation',
    issues,
  )
  const attachments = uniqueMap(records.attachments, 'Attachment', issues)
  const attachmentTranslations = uniqueMap(
    records.attachmentTranslations,
    'AttachmentTranslation',
    issues,
  )
  const galleries = uniqueMap(records.galleries, 'Gallery', issues)
  const galleryItems = uniqueMap(records.galleryItems, 'GalleryItem', issues)
  const galleryTranslations = uniqueMap(
    records.galleryItemTranslations,
    'GalleryItemTranslation',
    issues,
  )

  for (const [entityType, rows] of [
    ['Settings', records.settings],
    ['File', records.files],
    ['Informer', records.informers],
    ['InformerTranslation', records.informerTranslations],
    ['Tile', records.tiles],
    ['Widget', records.widgets],
    ['Partner', records.partners],
    ['Link', records.links],
    ['LinkTranslation', records.linkTranslations],
    ['Attachment', records.attachments],
    ['AttachmentTranslation', records.attachmentTranslations],
    ['Gallery', records.galleries],
    ['GalleryItem', records.galleryItems],
    ['GalleryItemTranslation', records.galleryItemTranslations],
  ] as const)
    for (const row of rows) timestampOrder(issues, entityType, row)

  assertEdges({
    edges: records.informerTranslationEdges,
    relation: '_InformerTranslation',
    left: (edge) => edge.informerId,
    right: (edge) => edge.translationId,
    leftRows: informers,
    rightRows: informerTranslations,
    issues,
  })
  assertEdges({
    edges: records.linkTranslationEdges,
    relation: '_LinkToLinkTranslation',
    left: (edge) => edge.linkId,
    right: (edge) => edge.translationId,
    leftRows: links,
    rightRows: linkTranslations,
    issues,
  })
  assertEdges({
    edges: records.attachmentFileEdges,
    relation: '_AttachmentToFile',
    left: (edge) => edge.attachmentId,
    right: (edge) => edge.fileId,
    leftRows: attachments,
    rightRows: files,
    issues,
  })
  assertEdges({
    edges: records.attachmentTranslationEdges,
    relation: '_AttachmentTranslations',
    left: (edge) => edge.attachmentId,
    right: (edge) => edge.translationId,
    leftRows: attachments,
    rightRows: attachmentTranslations,
    issues,
  })
  assertEdges({
    edges: records.galleryItemEdges,
    relation: '_GalleryItem',
    left: (edge) => edge.galleryId,
    right: (edge) => edge.galleryItemId,
    leftRows: galleries,
    rightRows: galleryItems,
    issues,
  })
  assertEdges({
    edges: records.galleryItemFileEdges,
    relation: '_FileToGalleryItem',
    left: (edge) => edge.galleryItemId,
    right: (edge) => edge.fileId,
    leftRows: galleryItems,
    rightRows: files,
    issues,
  })
  assertEdges({
    edges: records.galleryItemTranslationEdges,
    relation: '_GalleryItemTranslation',
    left: (edge) => edge.galleryItemId,
    right: (edge) => edge.translationId,
    leftRows: galleryItems,
    rightRows: galleryTranslations,
    issues,
  })
  assertEdges({
    edges: records.settingsCoverEdges,
    relation: '_FileToSettings',
    left: (edge) => edge.settingsId,
    right: (edge) => edge.fileId,
    leftRows: settings,
    rightRows: files,
    issues,
  })
  assertEdges({
    edges: records.settingsGalleryEdges,
    relation: '_ArticleGallery',
    left: (edge) => edge.settingsId,
    right: (edge) => edge.galleryId,
    leftRows: settings,
    rightRows: galleries,
    issues,
  })
  assertEdges({
    edges: records.settingsAttachmentEdges,
    relation: '_SettingsAttachments',
    left: (edge) => edge.settingsId,
    right: (edge) => edge.attachmentId,
    leftRows: settings,
    rightRows: attachments,
    issues,
  })
  assertEdges({
    edges: records.partnerFileEdges,
    relation: '_FileToPartner',
    left: (edge) => edge.partnerId,
    right: (edge) => edge.fileId,
    leftRows: partners,
    rightRows: files,
    issues,
  })

  const used = {
    translations: new Set<string>(),
    urls: new Set<string>(),
    videos: new Set<string>(),
    tiles: new Set<string>(),
    widgets: new Set<string>(),
    labels: new Set<string>(),
    galleryOrders: new Set<string>(),
    welcome: new Set<string>(),
    omissions: new Set<string>(),
  }
  const settingsIds = [...settings.keys()].sort()
  const singleton = decisions.settingsSingleton
  if (
    singleton.sourceSettingsIdsChecksum !== idsChecksum(settingsIds) ||
    (settingsIds.length === 0 && singleton.selectedSettingsId !== null) ||
    (settingsIds.length > 0 &&
      (singleton.selectedSettingsId === null ||
        !settings.has(singleton.selectedSettingsId)))
  ) {
    addIssue(
      issues,
      'Settings',
      singleton.selectedSettingsId ?? '__default__',
      {
        severity: 'blocker',
        code: 'decision-conflict',
        path: 'singleton',
        message:
          'Landing Settings singleton decision does not match the source row set',
      },
    )
  }
  if (settingsIds.length > 1) {
    addIssue(issues, 'Settings', singleton.selectedSettingsId ?? '*', {
      severity: 'warning',
      code: 'reviewed-replacement',
      path: 'singleton',
      message: 'Landing multiple Settings rows use an explicit reviewed winner',
    })
  }

  const retainedObjects = new Map<string, string>()
  const planFile = (input: {
    readonly fileId: string
    readonly role: 'cover' | 'gallery' | 'partner'
    readonly ownerId: string
    readonly required: boolean
  }): string | null => {
    const sourceFile = files.get(input.fileId)
    if (!sourceFile) return null
    if (sourceFile.sourceObject === null) {
      const omissionKey = `${input.ownerId}:${input.fileId}`
      const omission = decisions.optionalCoverOmissions.find(
        ({ settingsId, fileId }) =>
          settingsId === input.ownerId && fileId === input.fileId,
      )
      if (!input.required && input.role === 'cover' && omission) {
        used.omissions.add(omissionKey)
        addIssue(issues, 'Settings', input.ownerId, {
          severity: 'warning',
          code: 'reviewed-omission',
          path: 'cover',
          message:
            'Landing optional cover is omitted by an explicit reviewed decision',
        })
        return null
      }
      addIssue(issues, 'File', sourceFile.id, {
        severity: 'blocker',
        code: 'missing-object-evidence',
        path: input.role,
        message: `Landing ${input.role} file lacks verified immutable source bytes`,
      })
      return null
    }
    const existing = retainedObjects.get(sourceFile.id)
    if (existing) return existing
    const originalName = targetText({
      value: sourceFile.filename,
      maximum: 1_024,
      issues,
      entityType: 'File',
      legacyId: sourceFile.id,
      path: 'filename',
    })
    if (!originalName) return null
    const identity = { entityType: 'File', legacyId: sourceFile.id }
    const objectId = targetIdFor(identity)
    const evidence: LandingSourceObject = sourceFile.sourceObject
    const extension = objectExtension[evidence.detectedMediaType]
    const targetObjectKey = `originals/${source.manifest.municipalityId}/landing/${objectId}.${extension}`
    planned.push({
      identity,
      value: {
        kind: 'stored-object',
        municipalityId: source.manifest.municipalityId,
        ownerFeature: 'landing',
        objectKey: targetObjectKey,
        originalName,
        mediaType: evidence.detectedMediaType,
        sizeBytes: evidence.byteSize,
        sha256: evidence.sha256,
        state: 'ready',
        createdAt: sourceFile.createdAt,
        readyAt: source.manifest.capturedAt,
      },
    })
    objects.push({
      source: {
        kind: 'legacy-file',
        legacyId: sourceFile.id,
        storageArea: evidence.storageArea,
        objectKey: evidence.objectKey,
        byteSize: evidence.byteSize,
        sha256: evidence.sha256,
        mediaType: evidence.detectedMediaType,
      },
      target: {
        municipalityId: source.manifest.municipalityId,
        objectId,
        objectKey: targetObjectKey,
        mediaType: evidence.detectedMediaType,
      },
    })
    if (
      sourceFile.legacySize !== null &&
      sourceFile.legacySize !== evidence.byteSize
    ) {
      addIssue(issues, 'File', sourceFile.id, {
        severity: 'warning',
        code: 'invalid-object-evidence',
        path: 'legacySize',
        message:
          'Landing legacy file size disagrees with verified object bytes; verified bytes win',
      })
    }
    retainedObjects.set(sourceFile.id, objectId)
    return objectId
  }

  for (const builtIn of landingBundledPartners) {
    const objectIdentity = {
      entityType: 'BundledPartnerObject',
      legacyId: builtIn.key,
    }
    const objectId = targetIdFor(objectIdentity)
    const targetObjectKey = `originals/${source.manifest.municipalityId}/landing/${objectId}.png`
    planned.push({
      identity: objectIdentity,
      value: {
        kind: 'stored-object',
        municipalityId: source.manifest.municipalityId,
        ownerFeature: 'landing',
        objectKey: targetObjectKey,
        originalName: builtIn.originalName,
        mediaType: 'image/png',
        sizeBytes: builtIn.source.byteSize,
        sha256: builtIn.source.sha256,
        state: 'ready',
        createdAt: source.manifest.capturedAt,
        readyAt: source.manifest.capturedAt,
      },
    })
    objects.push({
      source: {
        kind: 'bundled-partner',
        legacyId: builtIn.key,
        storageArea: builtIn.source.storageArea,
        objectKey: builtIn.source.objectKey,
        byteSize: builtIn.source.byteSize,
        sha256: builtIn.source.sha256,
        mediaType: builtIn.source.detectedMediaType,
      },
      target: {
        municipalityId: source.manifest.municipalityId,
        objectId,
        objectKey: targetObjectKey,
        mediaType: 'image/png',
      },
    })
  }

  const selectedSettings = singleton.selectedSettingsId
    ? (settings.get(singleton.selectedSettingsId) ?? null)
    : null
  let coverObjectId: string | null = null
  if (selectedSettings) {
    const edges = records.settingsCoverEdges.filter(
      ({ settingsId }) => settingsId === selectedSettings.id,
    )
    if (edges.length > 1)
      addIssue(issues, 'Settings', selectedSettings.id, {
        severity: 'blocker',
        code: 'invalid-relation',
        path: 'cover',
        message: 'Landing Settings has multiple cover relations',
      })
    const fileId = edges[0]?.fileId
    if (fileId)
      coverObjectId = planFile({
        fileId,
        role: 'cover',
        ownerId: selectedSettings.id,
        required: false,
      })
  }
  const settingsIdentity = selectedSettings
    ? { entityType: 'Settings', legacyId: selectedSettings.id }
    : { entityType: 'Settings', legacyId: '__default__' }
  planned.push({
    identity: settingsIdentity,
    value: selectedSettings
      ? settingValue({
          settings: selectedSettings,
          coverObjectId,
          decisions,
          issues,
          usedVideos: used.videos,
          usedWelcome: used.welcome,
        })
      : defaultSettings(source.manifest.capturedAt),
  })

  const translationEdges = {
    informer: relationIndex(
      records.informerTranslationEdges,
      (edge) => edge.informerId,
    ),
    link: relationIndex(records.linkTranslationEdges, (edge) => edge.linkId),
    gallery: relationIndex(
      records.galleryItemTranslationEdges,
      (edge) => edge.galleryItemId,
    ),
  }

  const orderedInformers = sortedByOrder(records.informers, 'Informer', issues)
  if (orderedInformers.length > 6)
    addIssue(issues, 'Informer', '*', {
      severity: 'blocker',
      code: 'invalid-target-value',
      path: 'count',
      message: 'Landing target supports at most six Informers',
    })
  orderedInformers.forEach((informer, sortOrder) => {
    const ids = (translationEdges.informer.get(informer.id) ?? []).map(
      ({ translationId }) => translationId,
    )
    const translation = selectTranslation({
      entityType: 'Informer',
      ownerId: informer.id,
      translationIds: ids,
      translations: informerTranslations,
      decisions,
      issues,
      used: used.translations,
      required: true,
    })
    if (!translation) return
    const value = targetText({
      value: translation.value,
      maximum: 6,
      issues,
      entityType: 'Informer',
      legacyId: informer.id,
      path: 'value',
    })
    const title = targetText({
      value: translation.title,
      maximum: 70,
      issues,
      entityType: 'Informer',
      legacyId: informer.id,
      path: 'title',
    })
    const description =
      translation.description === null
        ? null
        : targetText({
            value: translation.description,
            maximum: 90,
            nullable: true,
            issues,
            entityType: 'Informer',
            legacyId: informer.id,
            path: 'description',
          })
    if (!value || !title) return
    planned.push({
      identity: { entityType: 'Informer', legacyId: informer.id },
      value: {
        kind: 'informer',
        value,
        title,
        description,
        sortOrder,
        createdAt: informer.createdAt,
        updatedAt: informer.updatedAt,
      },
    })
  })

  const tileKeys = new Set<string>()
  const orderedTiles = sortedByOrder(records.tiles, 'Tile', issues)
  if (orderedTiles.length > 12)
    addIssue(issues, 'Tile', '*', {
      severity: 'blocker',
      code: 'invalid-target-value',
      path: 'count',
      message: 'Landing target supports at most twelve Shortcuts',
    })
  orderedTiles.forEach((tile, sortOrder) => {
    const decision = decisions.tileMappings.find(
      ({ tileId }) => tileId === tile.id,
    )
    if (!decision || decision.sourceApplicationName !== tile.applicationName) {
      addIssue(issues, 'Tile', tile.id, {
        severity: 'blocker',
        code: 'decision-conflict',
        path: 'applicationName',
        message: 'Landing Tile lacks an exact reviewed feature-key mapping',
      })
      return
    }
    used.tiles.add(tile.id)
    if (
      decision.targetFeatureKey === 'cc-structure' ||
      decision.targetFeatureKey === 'pb-integration' ||
      (tile.applicationName === 'cc-structure' &&
        decision.targetFeatureKey !== 'community-structure') ||
      (tile.applicationName === 'pb-integration' &&
        decision.targetFeatureKey !== 'participation-budget')
    ) {
      addIssue(issues, 'Tile', tile.id, {
        severity: 'blocker',
        code: 'decision-conflict',
        path: 'featureKey',
        message:
          'Landing Tile mapping retains a legacy feature key instead of its canonical target key',
      })
    }
    if (tileKeys.has(decision.targetFeatureKey))
      addIssue(issues, 'Tile', tile.id, {
        severity: 'blocker',
        code: 'duplicate-target-key',
        path: 'featureKey',
        message: 'Landing Tiles collapse to one target feature key',
      })
    tileKeys.add(decision.targetFeatureKey)
    planned.push({
      identity: { entityType: 'Tile', legacyId: tile.id },
      value: {
        kind: 'shortcut',
        featureKey: decision.targetFeatureKey,
        sortOrder,
        createdAt: tile.createdAt,
        updatedAt: tile.updatedAt,
      },
    })
  })

  const widgetTuples = new Set<string>()
  const contributionKeys = new Set<string>()
  const orderedWidgets = sortedByOrder(records.widgets, 'Widget', issues)
  if (orderedWidgets.length > 7)
    addIssue(issues, 'Widget', '*', {
      severity: 'blocker',
      code: 'invalid-target-value',
      path: 'count',
      message: 'Landing target supports at most seven sections',
    })
  orderedWidgets.forEach((widget, sortOrder) => {
    const tuple = `${widget.applicationName}\u0000${widget.name}`
    if (widgetTuples.has(tuple))
      addIssue(issues, 'Widget', widget.id, {
        severity: 'blocker',
        code: 'duplicate-target-key',
        path: 'tuple',
        message: 'Landing contains duplicate Widget tuples',
      })
    widgetTuples.add(tuple)
    const approved = contributionMap.get(tuple)
    const decision = decisions.widgetMappings.find(
      ({ widgetId }) => widgetId === widget.id,
    )
    if (
      !approved ||
      !decision ||
      decision.sourceApplicationName !== widget.applicationName ||
      decision.sourceName !== widget.name ||
      decision.targetContributionKey !== approved.key
    ) {
      addIssue(issues, 'Widget', widget.id, {
        severity: 'blocker',
        code: 'decision-conflict',
        path: 'contributionKey',
        message:
          'Landing Widget lacks the exact reviewed seven-entry contribution mapping',
      })
      return
    }
    used.widgets.add(widget.id)
    if (contributionKeys.has(approved.key))
      addIssue(issues, 'Widget', widget.id, {
        severity: 'blocker',
        code: 'duplicate-target-key',
        path: 'contributionKey',
        message: 'Landing Widgets collapse to one contribution key',
      })
    contributionKeys.add(approved.key)
    planned.push({
      identity: { entityType: 'Widget', legacyId: widget.id },
      value: {
        kind: 'section',
        contributionKey: approved.key,
        sortOrder,
        createdAt: widget.createdAt,
        updatedAt: widget.updatedAt,
      },
    })
  })

  let galleryCount = 0
  const galleryObjectIds = new Set<string>()
  if (selectedSettings) {
    const galleryEdges = records.settingsGalleryEdges.filter(
      ({ settingsId }) => settingsId === selectedSettings.id,
    )
    if (galleryEdges.length > 1)
      addIssue(issues, 'Settings', selectedSettings.id, {
        severity: 'blocker',
        code: 'invalid-relation',
        path: 'gallery',
        message: 'Landing Settings has multiple Gallery relations',
      })
    const selectedGalleryId = galleryEdges[0]?.galleryId
    const sourceItemEdges = selectedGalleryId
      ? records.galleryItemEdges
          .filter(({ galleryId }) => galleryId === selectedGalleryId)
          .sort(
            (left, right) =>
              left.sourcePosition - right.sourcePosition ||
              left.galleryItemId.localeCompare(right.galleryItemId),
          )
      : []
    const galleryOrder = selectedGalleryId
      ? decisions.galleryOrders.find(
          ({ galleryId }) => galleryId === selectedGalleryId,
        )
      : undefined
    let itemEdges = sourceItemEdges
    if (selectedGalleryId) {
      const sourceIds = sourceItemEdges.map(
        ({ galleryItemId }) => galleryItemId,
      )
      const orderingEvidence = sourceItemEdges.map(
        ({ galleryItemId, sourcePosition }) => ({
          galleryItemId,
          sourcePosition,
        }),
      )
      if (
        !galleryOrder ||
        galleryOrder.sourceItemsChecksum !== idsChecksum(sourceIds) ||
        galleryOrder.sourceOrderingChecksum !==
          checksumJson(orderingEvidence) ||
        idsChecksum(galleryOrder.orderedItemIds) !== idsChecksum(sourceIds) ||
        galleryOrder.orderedItemIds.length !== sourceIds.length
      ) {
        addIssue(issues, 'Gallery', selectedGalleryId, {
          severity: 'blocker',
          code: 'decision-conflict',
          path: 'order',
          message:
            'Landing Gallery lacks an exact checksummed reviewed item order',
        })
        itemEdges = [...sourceItemEdges].sort((left, right) =>
          left.galleryItemId.localeCompare(right.galleryItemId),
        )
      } else {
        used.galleryOrders.add(selectedGalleryId)
        const rank = new Map(
          galleryOrder.orderedItemIds.map((itemId, index) => [itemId, index]),
        )
        itemEdges = [...sourceItemEdges].sort(
          (left, right) =>
            (rank.get(left.galleryItemId) ?? Number.MAX_SAFE_INTEGER) -
            (rank.get(right.galleryItemId) ?? Number.MAX_SAFE_INTEGER),
        )
      }
    }
    if (
      new Set(itemEdges.map(({ sourcePosition }) => sourcePosition)).size !==
      itemEdges.length
    )
      addIssue(issues, 'Gallery', selectedGalleryId ?? '*', {
        severity: 'warning',
        code: 'duplicate-order',
        path: 'sourcePosition',
        message:
          'Landing Gallery duplicate return positions were made deterministic by source ID',
      })
    if (itemEdges.length > 4)
      addIssue(issues, 'Gallery', selectedGalleryId ?? '*', {
        severity: 'blocker',
        code: 'invalid-target-value',
        path: 'count',
        message: 'Landing target supports at most four Gallery items',
      })
    itemEdges.forEach((edge, sortOrder) => {
      const item = galleryItems.get(edge.galleryItemId)
      if (!item) return
      const fileEdges = records.galleryItemFileEdges.filter(
        ({ galleryItemId }) => galleryItemId === item.id,
      )
      const [fileEdge] = fileEdges
      if (fileEdges.length !== 1 || !fileEdge) {
        addIssue(issues, 'GalleryItem', item.id, {
          severity: 'blocker',
          code: 'invalid-relation',
          path: 'image',
          message:
            'Retained Landing Gallery item requires exactly one image File',
        })
        return
      }
      const objectId = planFile({
        fileId: fileEdge.fileId,
        role: 'gallery',
        ownerId: item.id,
        required: true,
      })
      if (!objectId) return
      if (galleryObjectIds.has(objectId)) {
        addIssue(issues, 'GalleryItem', item.id, {
          severity: 'blocker',
          code: 'duplicate-target-key',
          path: 'objectId',
          message: 'Landing Gallery items collapse to one target image object',
        })
      }
      galleryObjectIds.add(objectId)
      const ids = (translationEdges.gallery.get(item.id) ?? []).map(
        ({ translationId }) => translationId,
      )
      const translation = selectTranslation({
        entityType: 'GalleryItem',
        ownerId: item.id,
        translationIds: ids,
        translations: galleryTranslations,
        decisions,
        issues,
        used: used.translations,
        required: false,
      })
      const altText = translation
        ? targetText({
            value: translation.title,
            maximum: 300,
            nullable: true,
            issues,
            entityType: 'GalleryItem',
            legacyId: item.id,
            path: 'altText',
          })
        : null
      planned.push({
        identity: { entityType: 'GalleryItem', legacyId: item.id },
        value: {
          kind: 'gallery-item',
          objectId,
          altText,
          sortOrder,
          createdAt: item.createdAt,
          updatedAt: item.updatedAt,
        },
      })
      galleryCount += 1
    })
  }

  landingBundledPartners.forEach((builtIn, sortOrder) => {
    planned.push({
      identity: { entityType: 'BundledPartner', legacyId: builtIn.key },
      value: {
        kind: 'partner',
        logoObjectId: targetIdFor({
          entityType: 'BundledPartnerObject',
          legacyId: builtIn.key,
        }),
        label: builtIn.label,
        url: builtIn.url,
        isActive: true,
        sortOrder,
        origin: 'bundled',
        createdAt: source.manifest.capturedAt,
        updatedAt: source.manifest.capturedAt,
      },
    })
  })
  const orderedPartners = sortedByOrder(records.partners, 'Partner', issues)
  if (orderedPartners.length + landingBundledPartners.length > 1_000)
    addIssue(issues, 'Partner', '*', {
      severity: 'blocker',
      code: 'invalid-target-value',
      path: 'count',
      message:
        'Landing target supports at most one thousand bundled and custom Partners',
    })
  orderedPartners.forEach((partner, index) => {
    const url = decisions.urls.find(
      ({ entityType, legacyId }) =>
        entityType === 'Partner' && legacyId === partner.id,
    )
    const label = decisions.partnerLabels.find(
      ({ partnerId }) => partnerId === partner.id,
    )
    if (!url || url.sourceValue !== partner.link || !label) {
      addIssue(issues, 'Partner', partner.id, {
        severity: 'blocker',
        code: 'decision-conflict',
        path: 'url/label',
        message:
          'Landing Partner lacks exact reviewed URL and accessible-label decisions',
      })
      return
    }
    used.urls.add(`Partner:${partner.id}`)
    used.labels.add(partner.id)
    const fileEdges = records.partnerFileEdges.filter(
      ({ partnerId }) => partnerId === partner.id,
    )
    const [fileEdge] = fileEdges
    if (fileEdges.length !== 1 || !fileEdge) {
      addIssue(issues, 'Partner', partner.id, {
        severity: 'blocker',
        code: 'invalid-relation',
        path: 'image',
        message: 'Landing Partner requires exactly one image File',
      })
      return
    }
    const logoObjectId = planFile({
      fileId: fileEdge.fileId,
      role: 'partner',
      ownerId: partner.id,
      required: true,
    })
    if (!logoObjectId) return
    planned.push({
      identity: { entityType: 'Partner', legacyId: partner.id },
      value: {
        kind: 'partner',
        logoObjectId,
        label: label.label,
        url: url.targetUrl,
        isActive: partner.status === 'ACTIVE',
        sortOrder: landingBundledPartners.length + index,
        origin: 'custom',
        createdAt: partner.createdAt,
        updatedAt: partner.updatedAt,
      },
    })
  })

  const orderedLinks = sortedByOrder(records.links, 'Link', issues)
  if (orderedLinks.length > 1_000)
    addIssue(issues, 'Link', '*', {
      severity: 'blocker',
      code: 'invalid-target-value',
      path: 'count',
      message: 'Landing target supports at most one thousand useful Links',
    })
  orderedLinks.forEach((link, sortOrder) => {
    const url = decisions.urls.find(
      ({ entityType, legacyId }) =>
        entityType === 'Link' && legacyId === link.id,
    )
    if (!url || url.sourceValue !== link.link) {
      addIssue(issues, 'Link', link.id, {
        severity: 'blocker',
        code: 'decision-conflict',
        path: 'url',
        message: 'Landing useful Link lacks an exact reviewed URL decision',
      })
      return
    }
    used.urls.add(`Link:${link.id}`)
    const ids = (translationEdges.link.get(link.id) ?? []).map(
      ({ translationId }) => translationId,
    )
    const translation = selectTranslation({
      entityType: 'Link',
      ownerId: link.id,
      translationIds: ids,
      translations: linkTranslations,
      decisions,
      issues,
      used: used.translations,
      required: true,
    })
    if (!translation) return
    const title = targetText({
      value: translation.title,
      maximum: 100,
      issues,
      entityType: 'Link',
      legacyId: link.id,
      path: 'title',
    })
    if (!title) return
    planned.push({
      identity: { entityType: 'Link', legacyId: link.id },
      value: {
        kind: 'useful-link',
        title,
        url: url.targetUrl,
        isActive: link.status === 'ACTIVE',
        sortOrder,
        createdAt: link.createdAt,
        updatedAt: link.updatedAt,
      },
    })
  })

  const retainedAttachmentEdges = selectedSettings
    ? records.settingsAttachmentEdges.filter(
        ({ settingsId }) => settingsId === selectedSettings.id,
      )
    : []
  if (retainedAttachmentEdges.length > 0)
    addIssue(issues, 'Attachment', '*', {
      severity: 'blocker',
      code: 'invalid-attachment-inventory',
      path: 'attachments',
      message:
        'Reachable Landing Attachments require a product-approved retention target',
    })

  const decisionCoverage: readonly [
    string,
    readonly string[],
    ReadonlySet<string>,
  ][] = [
    [
      'translation',
      decisions.translations.map(
        ({ entityType, ownerId }) => `${entityType}:${ownerId}`,
      ),
      used.translations,
    ],
    [
      'URL',
      decisions.urls.map(
        ({ entityType, legacyId }) => `${entityType}:${legacyId}`,
      ),
      used.urls,
    ],
    [
      'video',
      decisions.videos.map(({ settingsId }) => settingsId),
      used.videos,
    ],
    [
      'Tile mapping',
      decisions.tileMappings.map(({ tileId }) => tileId),
      used.tiles,
    ],
    [
      'Widget mapping',
      decisions.widgetMappings.map(({ widgetId }) => widgetId),
      used.widgets,
    ],
    [
      'Partner label',
      decisions.partnerLabels.map(({ partnerId }) => partnerId),
      used.labels,
    ],
    [
      'Gallery order',
      decisions.galleryOrders.map(({ galleryId }) => galleryId),
      used.galleryOrders,
    ],
    [
      'welcome replacement',
      decisions.welcomeTextReplacements.map(({ settingsId }) => settingsId),
      used.welcome,
    ],
    [
      'cover omission',
      decisions.optionalCoverOmissions.map(
        ({ settingsId, fileId }) => `${settingsId}:${fileId}`,
      ),
      used.omissions,
    ],
  ]
  for (const [kind, values, usedValues] of decisionCoverage)
    for (const value of values)
      if (!usedValues.has(value))
        addIssue(issues, 'Decision', value, {
          severity: 'blocker',
          code: 'unused-decision',
          path: kind,
          message: `Landing ${kind} decision does not apply to the selected source graph`,
        })

  if (
    source.manifest.coreRouting.defaultFeatureKey === 'landing' &&
    source.manifest.featureAssignment !== 'active'
  )
    addIssue(issues, 'CoreRouting', 'landing', {
      severity: 'blocker',
      code: 'invalid-default-feature',
      path: 'defaultFeatureKey',
      message: 'Disabled Landing cannot be the Core default feature',
    })

  const counts = emptyCounts()
  for (const record of planned) counts[record.value.kind] += 1
  const enabled = new Set(source.manifest.coreEnabledFeatureKeys)
  const sectionOwners = orderedWidgets.flatMap((widget) => {
    const definition = contributionMap.get(
      `${widget.applicationName}\u0000${widget.name}`,
    )
    return definition ? [definition.ownerFeature] : []
  })
  return {
    sourceAdapter: verified.adapter,
    coreAssignment: {
      assignmentId: source.manifest.coreAssignment.assignmentId,
      applicationVersionId: source.manifest.coreAssignment.applicationVersionId,
      applicationRegistrationId:
        source.manifest.coreAssignment.applicationRegistrationId,
      status: source.manifest.coreAssignment.status,
    },
    coreRouting: source.manifest.coreRouting,
    featureEnabled: source.manifest.featureAssignment === 'active',
    enabledFeatureKeys: [
      ...new Set(source.manifest.coreEnabledFeatureKeys),
    ].sort(),
    records: planned,
    objects,
    issues,
    counts,
    sourceCounts: createLandingSourceCounts(records),
    statusCounts: {
      partnerActive: records.partners.filter(
        ({ status }) => status === 'ACTIVE',
      ).length,
      partnerInactive: records.partners.filter(
        ({ status }) => status === 'INACTIVE',
      ).length,
      partnerNull: records.partners.filter(({ status }) => status === null)
        .length,
      linkActive: records.links.filter(({ status }) => status === 'ACTIVE')
        .length,
      linkInactive: records.links.filter(({ status }) => status === 'INACTIVE')
        .length,
      linkNull: records.links.filter(({ status }) => status === null).length,
    },
    placementCounts: {
      shortcuts: orderedTiles.length,
      sections: orderedWidgets.length,
      dormantShortcuts: orderedTiles.filter((tile) => {
        const mapping = decisions.tileMappings.find(
          ({ tileId }) => tileId === tile.id,
        )
        return mapping ? !enabled.has(mapping.targetFeatureKey) : false
      }).length,
      dormantSections: sectionOwners.filter((owner) => !enabled.has(owner))
        .length,
    },
    publicRoutes:
      source.manifest.featureAssignment === 'active'
        ? source.manifest.coreRouting.defaultFeatureKey === 'landing'
          ? ['/', '/landing']
          : ['/landing']
        : [],
    sourceInventoryChecksum: checksumJson({
      sourceCounts: createLandingSourceCounts(records),
      settingsWinner: singleton,
      orderedKeys: {
        shortcuts: orderedTiles.map(({ id }) => id),
        sections: orderedWidgets.map(({ id }) => id),
        partners: orderedPartners.map(({ id }) => id),
        links: orderedLinks.map(({ id }) => id),
      },
      galleryCount,
      attachmentCount: retainedAttachmentEdges.length,
      bundledPartners: landingBundledPartners,
    } as unknown as JsonValue),
  }
}
