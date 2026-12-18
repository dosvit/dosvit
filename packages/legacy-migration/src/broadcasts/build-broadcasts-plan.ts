import {
  emptyBroadcastAboutDocument,
  normalizeBroadcastYoutubeSource,
} from '@dosvit/contracts/broadcasts'
import { createOriginalObjectKey } from '@dosvit/storage/object-key'

import { checksumJson } from '../canonical-json'
import type { JsonValue, LegacyRecordIdentity } from '../migration-model'
import type {
  BroadcastsAboutSelection,
  BroadcastsGovernanceMapping,
  BroadcastsTransformDecisions,
  BroadcastsYoutubeResolution,
} from './broadcasts-decisions'
import { legacyKindForTarget } from './broadcasts-decisions'
import type {
  BroadcastsIssue,
  BroadcastsMigrationValue,
  BroadcastsPlan,
  BroadcastsPlannedObject,
  BroadcastsPlanRecord,
  BroadcastsReferenceRequirement,
} from './broadcasts-model'
import { convertBroadcastsAboutBody } from './broadcasts-rich-text'
import type { VerifiedBroadcastsSourceExport } from './broadcasts-source'

type Source = VerifiedBroadcastsSourceExport['source']
type SourceVideo = Source['records']['videos'][number]
type SourceFile = Source['records']['files'][number]

const youtubeIdPattern = /^[A-Za-z0-9_-]{11}$/u

const issueSort = (left: BroadcastsIssue, right: BroadcastsIssue): number =>
  `${left.entityType}:${left.legacyId}:${left.path}:${left.code}`.localeCompare(
    `${right.entityType}:${right.legacyId}:${right.path}:${right.code}`,
  )

const sameSet = (left: Iterable<string>, right: Iterable<string>): boolean => {
  const leftValues = [...left].sort()
  const rightValues = [...right].sort()
  return checksumJson(leftValues) === checksumJson(rightValues)
}

const addIssue = (issues: BroadcastsIssue[], issue: BroadcastsIssue): void => {
  issues.push(issue)
}

const duplicateIds = (
  rows: readonly { readonly id: string }[],
  entityType: BroadcastsIssue['entityType'],
  issues: BroadcastsIssue[],
): void => {
  const seen = new Set<string>()
  for (const row of rows) {
    if (seen.has(row.id)) {
      addIssue(issues, {
        severity: 'blocker',
        code: 'duplicate-source-identity',
        entityType,
        legacyId: row.id,
        path: 'id',
        message: `Legacy Broadcasts ${entityType} identity is duplicated`,
      })
    }
    seen.add(row.id)
  }
}

const validateTimestampOrder = (
  row: {
    readonly id: string
    readonly createdAt: string
    readonly updatedAt: string
  },
  entityType: BroadcastsIssue['entityType'],
  issues: BroadcastsIssue[],
): void => {
  if (Date.parse(row.updatedAt) >= Date.parse(row.createdAt)) return
  addIssue(issues, {
    severity: 'blocker',
    code: 'invalid-timestamp-order',
    entityType,
    legacyId: row.id,
    path: 'updatedAt',
    message: `Legacy Broadcasts ${entityType} timestamps are not monotonic`,
  })
}

const exactRequiredText = (input: {
  readonly value: string
  readonly maximum: number
  readonly entityType: BroadcastsIssue['entityType']
  readonly legacyId: string
  readonly path: string
  readonly issues: BroadcastsIssue[]
}): string => {
  const trimmed = input.value.trim()
  if (
    trimmed.length === 0 ||
    trimmed.length > input.maximum ||
    trimmed !== input.value
  ) {
    addIssue(input.issues, {
      severity: 'blocker',
      code: 'invalid-target-value',
      entityType: input.entityType,
      legacyId: input.legacyId,
      path: input.path,
      message: `Legacy Broadcasts ${input.path} is not an exact target-safe value`,
    })
  }
  return trimmed.slice(0, input.maximum)
}

const exactOptionalText = (input: {
  readonly value: string | null
  readonly maximum: number
  readonly legacyId: string
  readonly path: string
  readonly issues: BroadcastsIssue[]
}): string | null => {
  if (input.value === null) return null
  const value = exactRequiredText({
    value: input.value,
    maximum: input.maximum,
    entityType: 'Video',
    legacyId: input.legacyId,
    path: input.path,
    issues: input.issues,
  })
  return value.length > 0 ? value : null
}

const resolveYoutubeVideoId = (input: {
  readonly video: SourceVideo
  readonly decision: BroadcastsYoutubeResolution | undefined
  readonly issues: BroadcastsIssue[]
}): string | null => {
  const sourceId = input.video.videoId
  const sourceUrl = input.video.url
  const exactId =
    sourceId !== null && youtubeIdPattern.test(sourceId) ? sourceId : null
  const parsedUrl =
    sourceUrl === null ? null : normalizeBroadcastYoutubeSource(sourceUrl)
  const clean =
    (exactId !== null && sourceUrl === null) ||
    (exactId !== null && parsedUrl === exactId)
  const derivable =
    sourceId === null && sourceUrl !== null && parsedUrl !== null

  if (clean || derivable) {
    if (input.decision) {
      addIssue(input.issues, {
        severity: 'blocker',
        code: 'unused-decision',
        entityType: 'Video',
        legacyId: input.video.id,
        path: 'youtubeResolutions',
        message:
          'YouTube decision is unnecessary for unambiguous source evidence',
      })
    }
    if (derivable) {
      addIssue(input.issues, {
        severity: 'warning',
        code: 'youtube-id-derived',
        entityType: 'Video',
        legacyId: input.video.id,
        path: 'url',
        message:
          'Target YouTube ID was deterministically parsed from an approved URL',
      })
    }
    return exactId ?? parsedUrl
  }

  if (!input.decision) {
    addIssue(input.issues, {
      severity: 'blocker',
      code: 'missing-decision',
      entityType: 'Video',
      legacyId: input.video.id,
      path: 'videoId',
      message:
        'Ambiguous or invalid YouTube evidence needs an exact reviewed resolution',
    })
    return null
  }
  if (
    input.decision.expectedUrl !== sourceUrl ||
    input.decision.expectedVideoId !== sourceId
  ) {
    addIssue(input.issues, {
      severity: 'blocker',
      code: 'decision-conflict',
      entityType: 'Video',
      legacyId: input.video.id,
      path: 'youtubeResolutions',
      message:
        'Reviewed YouTube resolution does not bind the exact source values',
    })
    return null
  }
  return input.decision.targetYoutubeVideoId
}

const resolveGovernance = (input: {
  readonly video: SourceVideo
  readonly decision: BroadcastsGovernanceMapping | undefined
  readonly issues: BroadcastsIssue[]
  readonly references: BroadcastsReferenceRequirement[]
}): {
  readonly sessionId: string | null
  readonly convocationId: string | null
} => {
  const hasSource =
    input.video.session !== null || input.video.convocation !== null
  if (!hasSource) {
    if (input.decision) {
      addIssue(input.issues, {
        severity: 'blocker',
        code: 'unused-decision',
        entityType: 'Video',
        legacyId: input.video.id,
        path: 'governanceMappings',
        message:
          'Governance decision exists for empty source governance fields',
      })
    }
    return { sessionId: null, convocationId: null }
  }
  if (!input.decision) {
    addIssue(input.issues, {
      severity: 'blocker',
      code: 'missing-decision',
      entityType: 'Video',
      legacyId: input.video.id,
      path: 'governanceMappings',
      message:
        'Legacy governance scalars require an exact Documents identity mapping',
    })
    return { sessionId: null, convocationId: null }
  }
  if (
    input.decision.expectedSession !== input.video.session ||
    input.decision.expectedConvocation !== input.video.convocation
  ) {
    addIssue(input.issues, {
      severity: 'blocker',
      code: 'decision-conflict',
      entityType: 'Video',
      legacyId: input.video.id,
      path: 'governanceMappings',
      message:
        'Reviewed governance mapping does not bind the exact source scalars',
    })
    return { sessionId: null, convocationId: null }
  }
  if (
    input.video.type === 'SURVEILLANCE' &&
    (input.decision.targetSessionId !== null ||
      input.decision.targetConvocationId !== null)
  ) {
    addIssue(input.issues, {
      severity: 'blocker',
      code: 'decision-conflict',
      entityType: 'Video',
      legacyId: input.video.id,
      path: 'governanceMappings',
      message:
        'Target surveillance broadcasts cannot retain governance references',
    })
    return { sessionId: null, convocationId: null }
  }
  if (
    input.video.type === 'SURVEILLANCE' ||
    (input.decision.targetSessionId === null &&
      input.decision.targetConvocationId === null)
  ) {
    addIssue(input.issues, {
      severity: 'warning',
      code: 'reviewed-governance-normalization',
      entityType: 'Video',
      legacyId: input.video.id,
      path: 'governanceMappings',
      message: 'Reviewed mapping explicitly clears legacy governance evidence',
    })
  }
  input.references.push({
    videoLegacyId: input.video.id,
    sessionId: input.decision.targetSessionId,
    convocationId: input.decision.targetConvocationId,
  })
  return {
    sessionId: input.decision.targetSessionId,
    convocationId: input.decision.targetConvocationId,
  }
}

const safeSourceObjectKey = (value: string): boolean =>
  !value.startsWith('/') &&
  !value.includes('\\') &&
  !value.includes('\0') &&
  value
    .split('/')
    .every((segment) => segment !== '' && segment !== '.' && segment !== '..')

const extensionFor = (
  mediaType: 'image/jpeg' | 'image/png' | 'image/webp',
): 'jpg' | 'png' | 'webp' => {
  if (mediaType === 'image/jpeg') return 'jpg'
  return mediaType === 'image/png' ? 'png' : 'webp'
}

const buildCover = (input: {
  readonly file: SourceFile
  readonly municipalityId: string
  readonly targetIdFor: (identity: LegacyRecordIdentity) => string
  readonly issues: BroadcastsIssue[]
}): {
  readonly record: BroadcastsPlanRecord | null
  readonly object: BroadcastsPlannedObject | null
  readonly objectId: string | null
} => {
  const sourceObject = input.file.sourceObject
  if (!sourceObject) {
    addIssue(input.issues, {
      severity: 'blocker',
      code: 'missing-object-evidence',
      entityType: 'File',
      legacyId: input.file.id,
      path: 'sourceObject',
      message: 'Connected Broadcasts cover has no immutable object evidence',
    })
    return { record: null, object: null, objectId: null }
  }
  if (!safeSourceObjectKey(sourceObject.objectKey)) {
    addIssue(input.issues, {
      severity: 'blocker',
      code: 'missing-object-evidence',
      entityType: 'File',
      legacyId: input.file.id,
      path: 'sourceObject.objectKey',
      message: 'Broadcasts source object key escapes its reviewed storage area',
    })
  }
  if (input.file.size !== null && input.file.size !== sourceObject.byteSize) {
    addIssue(input.issues, {
      severity: 'blocker',
      code: 'missing-object-evidence',
      entityType: 'File',
      legacyId: input.file.id,
      path: 'size',
      message: 'Legacy File size disagrees with checksummed cover evidence',
    })
  }
  if (input.file.mimetype !== sourceObject.detectedMediaType) {
    addIssue(input.issues, {
      severity: 'blocker',
      code: 'missing-object-evidence',
      entityType: 'File',
      legacyId: input.file.id,
      path: 'mimetype',
      message: 'Legacy File MIME disagrees with detected cover bytes',
    })
  }
  const originalName = exactRequiredText({
    value: input.file.filename,
    maximum: 1_024,
    entityType: 'File',
    legacyId: input.file.id,
    path: 'filename',
    issues: input.issues,
  })
  if (/[/\\\0]/u.test(originalName)) {
    addIssue(input.issues, {
      severity: 'blocker',
      code: 'invalid-target-value',
      entityType: 'File',
      legacyId: input.file.id,
      path: 'filename',
      message: 'Broadcasts cover filename must be a basename',
    })
  }

  const identity = {
    entityType: 'broadcast-cover-object',
    legacyId: input.file.id,
  }
  const objectId = input.targetIdFor(identity)
  const objectKey = createOriginalObjectKey({
    municipalityId: input.municipalityId,
    featureKey: 'broadcasts',
    objectId,
    extension: extensionFor(sourceObject.detectedMediaType),
  })
  const createdAt = new Date(input.file.createdAt).toISOString()
  const readyAt = new Date(input.file.updatedAt).toISOString()
  return {
    objectId,
    record: {
      identity,
      value: {
        kind: 'stored-object',
        legacyFileId: input.file.id,
        municipalityId: input.municipalityId,
        ownerFeature: 'broadcasts',
        objectKey,
        originalName,
        mediaType: sourceObject.detectedMediaType,
        sizeBytes: sourceObject.byteSize,
        sha256: sourceObject.sha256,
        state: 'ready',
        createdAt,
        readyAt,
      },
    },
    object: {
      source: {
        legacyFileId: input.file.id,
        storageArea: sourceObject.storageArea,
        objectKey: sourceObject.objectKey,
        byteSize: sourceObject.byteSize,
        sha256: sourceObject.sha256,
        mediaType: sourceObject.detectedMediaType,
      },
      target: {
        municipalityId: input.municipalityId,
        objectId,
        objectKey,
        mediaType: sourceObject.detectedMediaType,
      },
    },
  }
}

const validateRelations = (
  source: Source,
  issues: BroadcastsIssue[],
): {
  readonly fileByVideoId: ReadonlyMap<string, string>
  readonly translationIdsByAboutId: ReadonlyMap<string, readonly string[]>
} => {
  const videos = new Set(source.records.videos.map(({ id }) => id))
  const files = new Set(source.records.files.map(({ id }) => id))
  const abouts = new Set(source.records.abouts.map(({ id }) => id))
  const translations = new Set(source.records.translations.map(({ id }) => id))
  const coverPairs = new Set<string>()
  const filesByVideo = new Map<string, string[]>()
  const videosByFile = new Map<string, string[]>()
  for (const edge of source.records.videoCovers) {
    const key = `${edge.fileId}\u001f${edge.videoId}`
    if (
      coverPairs.has(key) ||
      !files.has(edge.fileId) ||
      !videos.has(edge.videoId)
    ) {
      addIssue(issues, {
        severity: 'blocker',
        code: 'invalid-cover-graph',
        entityType: 'File',
        legacyId: edge.fileId,
        path: '_VideoCover',
        message: 'Broadcasts cover relation is duplicated or dangling',
      })
    }
    coverPairs.add(key)
    filesByVideo.set(edge.videoId, [
      ...(filesByVideo.get(edge.videoId) ?? []),
      edge.fileId,
    ])
    videosByFile.set(edge.fileId, [
      ...(videosByFile.get(edge.fileId) ?? []),
      edge.videoId,
    ])
  }
  for (const [videoId, fileIds] of filesByVideo) {
    if (fileIds.length <= 1) continue
    addIssue(issues, {
      severity: 'blocker',
      code: 'invalid-cover-graph',
      entityType: 'Video',
      legacyId: videoId,
      path: '_VideoCover',
      message: 'Legacy Video has multiple physical cover edges',
    })
  }
  for (const [fileId, videoIds] of videosByFile) {
    if (videoIds.length <= 1) continue
    addIssue(issues, {
      severity: 'blocker',
      code: 'invalid-cover-graph',
      entityType: 'File',
      legacyId: fileId,
      path: '_VideoCover',
      message: 'Legacy File is shared by multiple Videos',
    })
  }

  const aboutPairs = new Set<string>()
  const translationIdsByAbout = new Map<string, string[]>()
  for (const edge of source.records.aboutTranslations) {
    const key = `${edge.aboutId}\u001f${edge.translationId}`
    if (
      aboutPairs.has(key) ||
      !abouts.has(edge.aboutId) ||
      !translations.has(edge.translationId)
    ) {
      addIssue(issues, {
        severity: 'blocker',
        code: 'invalid-about-graph',
        entityType: 'AboutTranslation',
        legacyId: edge.translationId,
        path: '_AboutTranslation',
        message: 'Broadcasts About relation is duplicated or dangling',
      })
    }
    aboutPairs.add(key)
    translationIdsByAbout.set(edge.aboutId, [
      ...(translationIdsByAbout.get(edge.aboutId) ?? []),
      edge.translationId,
    ])
  }
  return {
    fileByVideoId: new Map(
      [...filesByVideo].flatMap(([videoId, fileIds]) =>
        fileIds.length === 1 ? [[videoId, fileIds[0] as string] as const] : [],
      ),
    ),
    translationIdsByAboutId: translationIdsByAbout,
  }
}

const buildAboutRecord = (input: {
  readonly source: Source
  readonly selection: BroadcastsAboutSelection
  readonly translationIdsByAboutId: ReadonlyMap<string, readonly string[]>
  readonly replacements: ReadonlyMap<
    string,
    BroadcastsTransformDecisions['richTextReplacements'][number]
  >
  readonly usedReplacements: Set<string>
  readonly issues: BroadcastsIssue[]
}): BroadcastsPlanRecord => {
  const legacyKind = legacyKindForTarget(input.selection.kind)
  const defaultValue: Extract<
    BroadcastsMigrationValue,
    { readonly kind: 'broadcast-about' }
  > = {
    kind: 'broadcast-about',
    legacyAboutId: null,
    legacyTranslationId: null,
    aboutKind: input.selection.kind,
    body: emptyBroadcastAboutDocument as unknown as JsonValue,
    bodyHtml: '<p></p>',
    createdAt: new Date(input.source.manifest.capturedAt).toISOString(),
    updatedAt: new Date(input.source.manifest.capturedAt).toISOString(),
  }
  if (
    input.selection.sourceAboutId === null ||
    input.selection.sourceTranslationId === null ||
    input.selection.timestampSource === null
  ) {
    return {
      identity: {
        entityType: 'broadcast-about',
        legacyId: `__default__:${input.selection.kind}`,
      },
      value: defaultValue,
    }
  }
  const about = input.source.records.abouts.find(
    ({ id }) => id === input.selection.sourceAboutId,
  )
  const translation = input.source.records.translations.find(
    ({ id }) => id === input.selection.sourceTranslationId,
  )
  const connected = new Set(
    input.translationIdsByAboutId.get(input.selection.sourceAboutId) ?? [],
  )
  if (
    !about ||
    !translation ||
    about.type !== legacyKind ||
    translation.lang !== 'uk' ||
    !connected.has(input.selection.sourceTranslationId)
  ) {
    addIssue(input.issues, {
      severity: 'blocker',
      code: 'decision-conflict',
      entityType: 'About',
      legacyId: input.selection.sourceAboutId,
      path: 'aboutSelections',
      message:
        'Reviewed About choice is missing, wrong-kind, non-Ukrainian, or disconnected',
    })
    return {
      identity: {
        entityType: 'broadcast-about',
        legacyId: input.selection.sourceAboutId,
      },
      value: defaultValue,
    }
  }
  const replacement = input.replacements.get(translation.id)
  if (replacement) input.usedReplacements.add(translation.id)
  const converted = convertBroadcastsAboutBody({
    translationId: translation.id,
    sourceBody: translation.body,
    ...(replacement ? { replacement } : {}),
    addIssue: (value) =>
      addIssue(input.issues, {
        ...value,
        entityType: 'AboutTranslation',
        legacyId: translation.id,
      }),
  })
  const timestampRow =
    input.selection.timestampSource === 'about' ? about : translation
  return {
    identity: { entityType: 'broadcast-about', legacyId: about.id },
    value: {
      kind: 'broadcast-about',
      legacyAboutId: about.id,
      legacyTranslationId: translation.id,
      aboutKind: input.selection.kind,
      body: converted.body as unknown as JsonValue,
      bodyHtml: converted.bodyHtml,
      createdAt: new Date(timestampRow.createdAt).toISOString(),
      updatedAt: new Date(timestampRow.updatedAt).toISOString(),
    },
  }
}

export const buildBroadcastsPlan = (
  verified: VerifiedBroadcastsSourceExport,
  decisions: BroadcastsTransformDecisions,
  targetIdFor: (identity: LegacyRecordIdentity) => string,
): BroadcastsPlan => {
  const source = verified.source
  const issues: BroadcastsIssue[] = []
  const references: BroadcastsReferenceRequirement[] = []
  duplicateIds(source.records.videos, 'Video', issues)
  duplicateIds(source.records.abouts, 'About', issues)
  duplicateIds(source.records.translations, 'AboutTranslation', issues)
  duplicateIds(source.records.files, 'File', issues)
  for (const row of source.records.videos)
    validateTimestampOrder(row, 'Video', issues)
  for (const row of source.records.abouts)
    validateTimestampOrder(row, 'About', issues)
  for (const row of source.records.translations)
    validateTimestampOrder(row, 'AboutTranslation', issues)
  for (const row of source.records.files)
    validateTimestampOrder(row, 'File', issues)

  const graph = validateRelations(source, issues)
  const selectedAboutIds = decisions.aboutSelections.flatMap(
    ({ sourceAboutId }) => (sourceAboutId === null ? [] : [sourceAboutId]),
  )
  const selectedTranslationIds = decisions.aboutSelections.flatMap(
    ({ sourceTranslationId }) =>
      sourceTranslationId === null ? [] : [sourceTranslationId],
  )
  if (
    !sameSet(
      source.records.abouts.map(({ id }) => id),
      [...selectedAboutIds, ...decisions.discardedAboutIds],
    ) ||
    !sameSet(
      source.records.translations.map(({ id }) => id),
      [...selectedTranslationIds, ...decisions.discardedTranslationIds],
    ) ||
    decisions.discardedAboutIds.some((id) => selectedAboutIds.includes(id)) ||
    decisions.discardedTranslationIds.some((id) =>
      selectedTranslationIds.includes(id),
    )
  ) {
    addIssue(issues, {
      severity: 'blocker',
      code: 'decision-conflict',
      entityType: 'Source',
      legacyId: source.manifest.sourceDatabase,
      path: 'aboutSelections',
      message:
        'About decisions do not partition every About and translation exactly once',
    })
  }

  const replacements = new Map(
    decisions.richTextReplacements.map((value) => [value.translationId, value]),
  )
  const usedReplacements = new Set<string>()
  const aboutRecords = decisions.aboutSelections
    .map((selection) =>
      buildAboutRecord({
        source,
        selection,
        translationIdsByAboutId: graph.translationIdsByAboutId,
        replacements,
        usedReplacements,
        issues,
      }),
    )
    .sort((left, right) =>
      (left.value.kind === 'broadcast-about'
        ? left.value.aboutKind
        : ''
      ).localeCompare(
        right.value.kind === 'broadcast-about' ? right.value.aboutKind : '',
      ),
    )
  for (const replacement of decisions.richTextReplacements) {
    if (usedReplacements.has(replacement.translationId)) continue
    addIssue(issues, {
      severity: 'blocker',
      code: 'unused-decision',
      entityType: 'AboutTranslation',
      legacyId: replacement.translationId,
      path: 'richTextReplacements',
      message:
        'Reviewed rich-text replacement is not used by a selected About translation',
    })
  }

  const governance = new Map(
    decisions.governanceMappings.map((value) => [value.videoId, value]),
  )
  const youtube = new Map(
    decisions.youtubeResolutions.map((value) => [value.videoId, value]),
  )
  const usedGovernance = new Set<string>()
  const usedYoutube = new Set<string>()
  const fileById = new Map(source.records.files.map((file) => [file.id, file]))
  const selectedFileIds = new Set(graph.fileByVideoId.values())
  if (
    !sameSet(
      source.records.files.map(({ id }) => id),
      [...selectedFileIds, ...decisions.discardedFileIds],
    ) ||
    decisions.discardedFileIds.some((id) => selectedFileIds.has(id))
  ) {
    addIssue(issues, {
      severity: 'blocker',
      code: 'decision-conflict',
      entityType: 'Source',
      legacyId: source.manifest.sourceDatabase,
      path: 'discardedFileIds',
      message: 'File decisions do not partition every source File exactly once',
    })
  }
  for (const fileId of decisions.discardedFileIds) {
    if (!fileById.has(fileId)) continue
    addIssue(issues, {
      severity: 'warning',
      code: 'orphan-source-row',
      entityType: 'File',
      legacyId: fileId,
      path: 'discardedFileIds',
      message:
        'Unretained legacy File is explicitly preserved as discarded evidence',
    })
  }
  const sourceObjectCoordinates = new Map<string, string>()
  const sourceObjectHashes = new Map<string, string>()
  for (const file of source.records.files) {
    if (!file.sourceObject) continue
    const coordinate = `${file.sourceObject.storageArea}\u001f${file.sourceObject.objectKey}`
    const owner = sourceObjectCoordinates.get(coordinate)
    if (owner) {
      addIssue(issues, {
        severity: 'blocker',
        code: 'invalid-cover-graph',
        entityType: 'File',
        legacyId: file.id,
        path: 'sourceObject.objectKey',
        message: 'Multiple File rows claim the same source object coordinate',
      })
    }
    sourceObjectCoordinates.set(coordinate, file.id)
    const contentOwner = sourceObjectHashes.get(file.sourceObject.sha256)
    if (contentOwner && contentOwner !== file.id) {
      addIssue(issues, {
        severity: 'warning',
        code: 'invalid-cover-graph',
        entityType: 'File',
        legacyId: file.id,
        path: 'sourceObject.sha256',
        message: 'Multiple legacy Files contain identical cover bytes',
      })
    }
    sourceObjectHashes.set(file.sourceObject.sha256, file.id)
  }

  const coverRecords: BroadcastsPlanRecord[] = []
  const objects: BroadcastsPlannedObject[] = []
  const coverObjectIdByVideo = new Map<string, string>()
  for (const [videoId, fileId] of [...graph.fileByVideoId].sort()) {
    const file = fileById.get(fileId)
    if (!file) continue
    const cover = buildCover({
      file,
      municipalityId: source.manifest.municipalityId,
      targetIdFor,
      issues,
    })
    if (cover.record) coverRecords.push(cover.record)
    if (cover.object) objects.push(cover.object)
    if (cover.objectId) coverObjectIdByVideo.set(videoId, cover.objectId)
  }

  const videoRecords: BroadcastsPlanRecord[] = []
  for (const video of [...source.records.videos].sort((left, right) =>
    left.id.localeCompare(right.id),
  )) {
    const governanceDecision = governance.get(video.id)
    if (governanceDecision) usedGovernance.add(video.id)
    const mappedGovernance = resolveGovernance({
      video,
      decision: governanceDecision,
      issues,
      references,
    })
    const youtubeDecision = youtube.get(video.id)
    if (youtubeDecision) usedYoutube.add(video.id)
    const youtubeVideoId = resolveYoutubeVideoId({
      video,
      decision: youtubeDecision,
      issues,
    })
    if (video.isPin === true) {
      addIssue(issues, {
        severity: 'warning',
        code: 'unsupported-pin-evidence',
        entityType: 'Video',
        legacyId: video.id,
        path: 'isPin',
        message:
          'Legacy pin evidence is counted but has no observable target behavior',
      })
    }
    if (!youtubeVideoId) continue
    videoRecords.push({
      identity: { entityType: 'broadcast-video', legacyId: video.id },
      value: {
        kind: 'broadcast-video',
        legacyVideoId: video.id,
        videoKind:
          video.type === 'BOARD_MEETINGS' ? 'board_meeting' : 'surveillance',
        state: video.status === 'ACTIVE' ? 'published' : 'draft',
        title: exactRequiredText({
          value: video.title,
          maximum: 100,
          entityType: 'Video',
          legacyId: video.id,
          path: 'title',
          issues,
        }),
        description: exactOptionalText({
          value: video.description,
          maximum: 300,
          legacyId: video.id,
          path: 'description',
          issues,
        }),
        durationLabel: exactOptionalText({
          value: video.duration,
          maximum: 50,
          legacyId: video.id,
          path: 'duration',
          issues,
        }),
        youtubeVideoId,
        eventAt: new Date(video.publishedAt).toISOString(),
        sessionId: mappedGovernance.sessionId,
        convocationId: mappedGovernance.convocationId,
        coverObjectId: coverObjectIdByVideo.get(video.id) ?? null,
        createdAt: new Date(video.createdAt).toISOString(),
        updatedAt: new Date(video.updatedAt).toISOString(),
        archivedAt: null,
      },
    })
  }
  for (const decision of decisions.governanceMappings) {
    if (usedGovernance.has(decision.videoId)) continue
    addIssue(issues, {
      severity: 'blocker',
      code: 'unused-decision',
      entityType: 'Video',
      legacyId: decision.videoId,
      path: 'governanceMappings',
      message: 'Reviewed governance decision names no source Video',
    })
  }
  for (const decision of decisions.youtubeResolutions) {
    if (usedYoutube.has(decision.videoId)) continue
    addIssue(issues, {
      severity: 'blocker',
      code: 'unused-decision',
      entityType: 'Video',
      legacyId: decision.videoId,
      path: 'youtubeResolutions',
      message: 'Reviewed YouTube decision names no source Video',
    })
  }

  const records = [
    ...coverRecords.sort((left, right) =>
      left.identity.legacyId.localeCompare(right.identity.legacyId),
    ),
    ...videoRecords,
    ...aboutRecords,
  ]
  const featureEnabled = source.manifest.featureAssignment === 'active'
  const publicRoutes = featureEnabled
    ? [
        '/broadcasts',
        ...videoRecords
          .filter(
            ({ value }) =>
              value.kind === 'broadcast-video' && value.state === 'published',
          )
          .map((record) => `/broadcasts/${targetIdFor(record.identity)}`),
      ].sort()
    : []
  const legacyRedirects = videoRecords.flatMap((record) =>
    record.value.kind === 'broadcast-video'
      ? [
          {
            id: targetIdFor({
              entityType: 'platform-legacy-redirect',
              legacyId: `Video:${record.identity.legacyId}`,
            }),
            municipalityId: source.manifest.municipalityId,
            featureKey: 'broadcasts' as const,
            fromPath: `/broadcasts/${encodeURIComponent(record.identity.legacyId)}`,
            toPath: `/broadcasts/${targetIdFor(record.identity)}`,
            createdAt: record.value.createdAt,
            updatedAt: record.value.updatedAt,
          },
        ]
      : [],
  )
  const countKind = (kind: BroadcastsMigrationValue['kind']): number =>
    records.filter(({ value }) => value.kind === kind).length
  return {
    sourceAdapter: verified.adapter,
    coreAssignment: {
      ...source.manifest.coreAssignment,
      applicationVersionId: verified.adapter.applicationVersionId,
      applicationRegistrationId: verified.adapter.applicationRegistrationId,
      sourceVersion: verified.adapter.version,
      sourceCommit: verified.adapter.sourceCommit,
    },
    featureEnabled,
    records,
    objects: objects.sort((left, right) =>
      left.target.objectId.localeCompare(right.target.objectId),
    ),
    references: references.sort((left, right) =>
      left.videoLegacyId.localeCompare(right.videoLegacyId),
    ),
    issues: issues.sort(issueSort),
    counts: {
      'broadcast-video': countKind('broadcast-video'),
      'broadcast-about': countKind('broadcast-about'),
      'stored-object': countKind('stored-object'),
    },
    sourceCounts: source.manifest.sourceCounts,
    statusCounts: {
      active: source.records.videos.filter(({ status }) => status === 'ACTIVE')
        .length,
      inactive: source.records.videos.filter(
        ({ status }) => status === 'INACTIVE',
      ).length,
    },
    kindCounts: {
      boardMeetings: source.records.videos.filter(
        ({ type }) => type === 'BOARD_MEETINGS',
      ).length,
      surveillance: source.records.videos.filter(
        ({ type }) => type === 'SURVEILLANCE',
      ).length,
    },
    pinCounts: {
      null: source.records.videos.filter(({ isPin }) => isPin === null).length,
      false: source.records.videos.filter(({ isPin }) => isPin === false)
        .length,
      true: source.records.videos.filter(({ isPin }) => isPin === true).length,
    },
    publicRoutes,
    legacyRedirects,
    sourceInventoryChecksum: checksumJson({
      sourceVersion: source.manifest.sourceVersion,
      sourceCommit: source.manifest.sourceCommit,
      sourceRootTree: source.manifest.sourceRootTree,
      coreAssignment: source.manifest.coreAssignment,
      rolloutHistory: source.manifest.rolloutHistory,
      datamodelTreeFingerprint: source.manifest.datamodelTreeFingerprint,
      datamodelBlobFingerprints: source.manifest.datamodelBlobFingerprints,
      schemaFingerprint: source.manifest.schemaFingerprint,
      physicalDatabaseFingerprint: source.manifest.physicalDatabaseFingerprint,
      physicalTableFingerprints: source.manifest.physicalTableFingerprints,
      tableNames: source.manifest.tableNames,
      residue: {
        abandonedPrefixedTables: source.manifest.abandonedPrefixedTables,
        migrationMetadataTables: source.manifest.migrationMetadataTables,
        unexpectedBusinessTables: source.manifest.unexpectedBusinessTables,
      },
      sourceCounts: source.manifest.sourceCounts,
      recordsChecksum: source.manifest.recordsChecksum,
      objectsChecksum: source.manifest.objectsChecksum,
    } as unknown as JsonValue),
  }
}
