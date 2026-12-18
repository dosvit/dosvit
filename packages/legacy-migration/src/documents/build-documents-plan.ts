import { checksumJson } from '../canonical-json'
import type { JsonValue, LegacyRecordIdentity } from '../migration-model'
import type {
  DocumentsGovernanceDecision,
  DocumentsIssue,
  DocumentsMigrationValue,
  DocumentsPlan,
  DocumentsPlannedObject,
  DocumentsPlanRecord,
} from './documents-model'
import type {
  DocumentsSourceDecisions,
  DocumentsSourceRecords,
  VerifiedDocumentsSourceExport,
} from './documents-source'

type Source = VerifiedDocumentsSourceExport['source']
type TargetIdFor = (identity: LegacyRecordIdentity) => string

const byId = <Row extends { readonly id: string }>(left: Row, right: Row) =>
  left.id.localeCompare(right.id)

const canonicalTimestamp = (value: string): string =>
  new Date(value).toISOString()

const localDate = (instant: string, timezone: string): string => {
  const parts = new Intl.DateTimeFormat('en-CA-u-ca-gregory', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(instant))
  const values = Object.fromEntries(
    parts.map((part) => [part.type, part.value]),
  )
  return `${values.year}-${values.month}-${values.day}`
}

const nullableLocalDate = (
  instant: string | null,
  timezone: string,
): string | null => (instant === null ? null : localDate(instant, timezone))

const identity = (
  entityType: string,
  legacyId: string,
): LegacyRecordIdentity => ({ entityType, legacyId })

const relationIdentity = (
  entityType: string,
  ...legacyIds: readonly string[]
): LegacyRecordIdentity => identity(entityType, JSON.stringify(legacyIds))

const addIssue = (
  issues: DocumentsIssue[],
  sourceIdentity: LegacyRecordIdentity,
  issue: Omit<DocumentsIssue, 'entityType' | 'legacyId'>,
): void => {
  issues.push({ ...issue, ...sourceIdentity })
}

const uniqueIndex = <Row>(
  rows: readonly Row[],
  keyFor: (row: Row) => string,
  entityType: string,
  issues: DocumentsIssue[],
): Map<string, Row> => {
  const index = new Map<string, Row>()
  for (const row of rows) {
    const key = keyFor(row)
    if (index.has(key)) {
      addIssue(issues, identity(entityType, key), {
        severity: 'blocker',
        code: 'duplicate-source-identity',
        path: 'id',
        message: `Documents export contains a duplicate ${entityType} identity`,
      })
      continue
    }
    index.set(key, row)
  }
  return index
}

type Translated = {
  readonly id: string
  readonly translations: readonly {
    readonly lang: string
    readonly title: string
  }[]
}

const ukrainianTitle = (
  row: Translated,
  entityType: string,
  maximum: number,
  issues: DocumentsIssue[],
  optional = false,
): string | null => {
  const translations = row.translations.filter(({ lang }) => lang === 'uk')
  if (translations.length === 0 && optional) {
    if (row.translations.length > 0) {
      addIssue(issues, identity(entityType, row.id), {
        severity: 'warning',
        code: 'normalized-value',
        path: 'translations',
        message:
          'A non-Ukrainian optional translation is retained as evidence only',
      })
    }
    return null
  }
  if (translations.length !== 1) {
    addIssue(issues, identity(entityType, row.id), {
      severity: 'blocker',
      code: 'invalid-ukrainian-translation',
      path: 'translations',
      message: `${entityType} must have exactly one Ukrainian translation`,
    })
    return null
  }
  const raw = translations[0]?.title ?? ''
  const title = raw.trim()
  if (title.length === 0 || title.length > maximum) {
    addIssue(issues, identity(entityType, row.id), {
      severity: 'blocker',
      code: 'invalid-target-value',
      path: 'translations.uk.title',
      message: `${entityType} Ukrainian title cannot fit the target contract`,
    })
    return null
  }
  if (title !== raw) {
    addIssue(issues, identity(entityType, row.id), {
      severity: 'warning',
      code: 'normalized-value',
      path: 'translations.uk.title',
      message: `${entityType} Ukrainian title has surrounding whitespace removed`,
    })
  }
  if (row.translations.some(({ lang }) => lang !== 'uk')) {
    addIssue(issues, identity(entityType, row.id), {
      severity: 'warning',
      code: 'normalized-value',
      path: 'translations',
      message: `${entityType} non-Ukrainian translations remain source evidence only`,
    })
  }
  return title
}

type DecisionIndexes = {
  readonly responsible: ReadonlyMap<
    string,
    DocumentsSourceDecisions['responsibleUnits'][number]
  >
  readonly sessionScalar: ReadonlyMap<
    string,
    DocumentsSourceDecisions['sessionTitleToScalar'][number]
  >
  readonly colors: ReadonlyMap<
    string,
    DocumentsSourceDecisions['colorMappings'][number]
  >
  readonly orders: ReadonlyMap<
    string,
    DocumentsSourceDecisions['orderMappings'][number]
  >
  readonly slugs: ReadonlyMap<
    string,
    DocumentsSourceDecisions['archiveSlugMappings'][number]
  >
  readonly fileless: ReadonlyMap<
    string,
    DocumentsSourceDecisions['filelessPublishedDocuments'][number]
  >
  readonly allKeys: readonly string[]
}

const decisionIndexes = (
  decisions: DocumentsSourceDecisions,
  issues: DocumentsIssue[],
): DecisionIndexes => {
  const responsible = uniqueIndex(
    decisions.responsibleUnits,
    ({ externalLegacyId }) => externalLegacyId,
    'ResponsibleUnitDecision',
    issues,
  )
  const sessionScalar = uniqueIndex(
    decisions.sessionTitleToScalar,
    ({ sessionLegacyId }) => sessionLegacyId,
    'SessionScalarDecision',
    issues,
  )
  const colors = uniqueIndex(
    decisions.colorMappings,
    ({ entityType, legacyId }) => `${entityType}\u001f${legacyId}`,
    'ColorDecision',
    issues,
  )
  const orders = uniqueIndex(
    decisions.orderMappings,
    ({ entityType, legacyId }) => `${entityType}\u001f${legacyId}`,
    'OrderDecision',
    issues,
  )
  const slugs = uniqueIndex(
    decisions.archiveSlugMappings,
    ({ archiveLegacyId }) => archiveLegacyId,
    'ArchiveSlugDecision',
    issues,
  )
  const fileless = uniqueIndex(
    decisions.filelessPublishedDocuments,
    ({ documentLegacyId }) => documentLegacyId,
    'FilelessDocumentDecision',
    issues,
  )
  return {
    responsible,
    sessionScalar,
    colors,
    orders,
    slugs,
    fileless,
    allKeys: [
      ...[...responsible.keys()].map((key) => `responsible:${key}`),
      ...[...sessionScalar.keys()].map((key) => `session:${key}`),
      ...[...colors.keys()].map((key) => `color:${key}`),
      ...[...orders.keys()].map((key) => `order:${key}`),
      ...[...slugs.keys()].map((key) => `slug:${key}`),
      ...[...fileless.keys()].map((key) => `fileless:${key}`),
    ],
  }
}

const normalizedColor = (
  entityType: 'Type' | 'Status' | 'Tag',
  legacyId: string,
  raw: string | null,
  decisions: DecisionIndexes,
  usedDecisions: Set<string>,
  issues: DocumentsIssue[],
): string | null => {
  if (raw === null || raw.trim() === '') {
    if (raw !== null) {
      addIssue(issues, identity(entityType, legacyId), {
        severity: 'warning',
        code: 'normalized-value',
        path: 'color',
        message: 'Blank legacy color maps to null',
      })
    }
    return null
  }
  const normalized = raw.trim().toLowerCase()
  if (/^#[0-9a-f]{6}$/u.test(normalized)) {
    if (normalized !== raw) {
      addIssue(issues, identity(entityType, legacyId), {
        severity: 'warning',
        code: 'normalized-value',
        path: 'color',
        message: 'Legacy hexadecimal color is canonicalized',
      })
    }
    return normalized
  }
  const key = `${entityType}\u001f${legacyId}`
  const decision = decisions.colors.get(key)
  if (decision?.sourceColor === raw) {
    usedDecisions.add(`color:${key}`)
    return decision.targetColor
  }
  addIssue(issues, identity(entityType, legacyId), {
    severity: 'blocker',
    code: 'invalid-color',
    path: 'color',
    message: 'Non-hexadecimal legacy color needs an exact reviewed mapping',
  })
  return null
}

const normalizedOrder = (
  entityType:
    | 'Type'
    | 'Category'
    | 'Convocation'
    | 'Session'
    | 'Attachment'
    | 'Archive'
    | 'Directory',
  legacyId: string,
  raw: number | null,
  optional: boolean,
  decisions: DecisionIndexes,
  usedDecisions: Set<string>,
  issues: DocumentsIssue[],
): number | null => {
  if (raw === null) {
    if (optional) return null
    addIssue(issues, identity(entityType, legacyId), {
      severity: 'warning',
      code: 'normalized-value',
      path: 'order',
      message: 'Null legacy default order is materialized as zero',
    })
    return 0
  }
  if (raw >= 0) return raw
  const key = `${entityType}\u001f${legacyId}`
  const decision = decisions.orders.get(key)
  if (decision?.sourceOrder === raw) {
    usedDecisions.add(`order:${key}`)
    return decision.targetOrder
  }
  addIssue(issues, identity(entityType, legacyId), {
    severity: 'blocker',
    code: 'invalid-order',
    path: 'order',
    message: 'Negative legacy order needs an exact reviewed mapping',
  })
  return optional ? null : 0
}

const sourceDisplay = (
  raw: 'ACTIVE' | 'INACTIVE' | null,
  sourceIdentity: LegacyRecordIdentity,
  issues: DocumentsIssue[],
): boolean => {
  if (raw === null) {
    addIssue(issues, sourceIdentity, {
      severity: 'warning',
      code: 'normalized-value',
      path: 'display',
      message: 'Null legacy display default is treated as inactive',
    })
  }
  return raw === 'ACTIVE'
}

const approvedFileMedia = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
} as const

const fileExtension = (filename: string): string | null => {
  const match = /\.([a-z0-9]+)$/iu.exec(filename.trim())
  return match?.[1]?.toLowerCase() ?? null
}

type PlannedFile = {
  readonly objectId: string
  readonly usable: boolean
}

const planFiles = (
  source: Source,
  targetIdFor: TargetIdFor,
  records: DocumentsPlanRecord[],
  objects: DocumentsPlannedObject[],
  issues: DocumentsIssue[],
): ReadonlyMap<string, PlannedFile> => {
  const planned = new Map<string, PlannedFile>()
  const coordinateHashes = new Map<
    string,
    { readonly id: string; readonly sha256: string }
  >()
  for (const file of [...source.records.files].sort(byId)) {
    const sourceIdentity = identity('File', file.id)
    const objectId = targetIdFor(sourceIdentity)
    const ownerCount = [
      file.archiveAttachmentId,
      file.directoryId,
      file.attachmentId,
      file.documentId,
    ].filter((value) => value !== null).length
    if (ownerCount !== 1) {
      addIssue(issues, sourceIdentity, {
        severity: 'blocker',
        code: ownerCount === 0 ? 'orphan-source-row' : 'invalid-reference',
        path: 'relations',
        message:
          ownerCount === 0
            ? 'Documents File has no owning relation'
            : 'Documents File has more than one owning relation',
      })
    }
    if (file.sourceObject === null) {
      addIssue(issues, sourceIdentity, {
        severity: 'blocker',
        code: 'missing-source-object',
        path: 'sourceObject',
        message: 'Connected Documents File has no verified source bytes',
      })
      planned.set(file.id, { objectId, usable: false })
      continue
    }
    const extension = fileExtension(file.filename)
    const approved =
      extension === null
        ? undefined
        : approvedFileMedia[extension as keyof typeof approvedFileMedia]
    const declared = file.mimetype.trim().toLowerCase()
    const detected = file.sourceObject.detectedMediaType.trim().toLowerCase()
    let usable = ownerCount === 1
    if (!approved || declared !== approved || detected !== approved) {
      usable = false
      addIssue(issues, sourceIdentity, {
        severity: 'blocker',
        code: 'file-policy-rejected',
        path: 'mimetype',
        message:
          'Documents file extension, declared MIME, and detected MIME disagree with the allow-list',
      })
    }
    if (
      file.legacySize !== null &&
      file.legacySize !== file.sourceObject.byteSize
    ) {
      usable = false
      addIssue(issues, sourceIdentity, {
        severity: 'blocker',
        code: 'file-metadata-mismatch',
        path: 'legacySize',
        message: 'Documents File size disagrees with measured source bytes',
      })
    }
    const coordinate = `${file.sourceObject.storageArea}\u001f${file.sourceObject.objectKey}`
    const previous = coordinateHashes.get(coordinate)
    if (previous && previous.sha256 !== file.sourceObject.sha256) {
      usable = false
      addIssue(issues, sourceIdentity, {
        severity: 'blocker',
        code: 'file-metadata-mismatch',
        path: 'sourceObject.objectKey',
        message: 'One source object coordinate has contradictory checksums',
      })
      addIssue(issues, identity('File', previous.id), {
        severity: 'blocker',
        code: 'file-metadata-mismatch',
        path: 'sourceObject.objectKey',
        message: 'One source object coordinate has contradictory checksums',
      })
    } else if (!previous) {
      coordinateHashes.set(coordinate, {
        id: file.id,
        sha256: file.sourceObject.sha256,
      })
    }
    const createdAt = canonicalTimestamp(file.createdAt)
    const readyAt = canonicalTimestamp(source.manifest.objectCutoff)
    if (readyAt < createdAt) {
      usable = false
      addIssue(issues, sourceIdentity, {
        severity: 'blocker',
        code: 'file-metadata-mismatch',
        path: 'sourceObject',
        message: 'Documents object cutoff predates its File row',
      })
    }
    planned.set(file.id, { objectId, usable })
    if (!usable || !approved || extension === null) continue
    const targetObjectKey = `originals/${source.manifest.municipalityId}/documents/${objectId}.${extension}`
    records.push({
      identity: sourceIdentity,
      value: {
        kind: 'stored-object',
        municipalityId: source.manifest.municipalityId,
        ownerFeature: 'documents',
        objectKey: targetObjectKey,
        originalName: file.filename.trim(),
        mediaType: approved,
        sizeBytes: file.sourceObject.byteSize,
        sha256: file.sourceObject.sha256,
        state: 'ready',
        createdAt,
        readyAt,
      },
    })
    objects.push({
      source: {
        storageArea: file.sourceObject.storageArea,
        objectKey: file.sourceObject.objectKey,
        byteSize: file.sourceObject.byteSize,
        sha256: file.sourceObject.sha256,
      },
      target: {
        municipalityId: source.manifest.municipalityId,
        objectId,
        objectKey: targetObjectKey,
        mediaType: approved,
      },
    })
  }
  return planned
}

const makeSourceIndexes = (
  records: DocumentsSourceRecords,
  issues: DocumentsIssue[],
) => ({
  types: uniqueIndex(records.types, ({ id }) => id, 'Type', issues),
  statuses: uniqueIndex(records.statuses, ({ id }) => id, 'Status', issues),
  categories: uniqueIndex(
    records.categories,
    ({ id }) => id,
    'Category',
    issues,
  ),
  tags: uniqueIndex(records.tags, ({ id }) => id, 'Tag', issues),
  keywords: uniqueIndex(records.keywords, ({ id }) => id, 'Keyword', issues),
  convocations: uniqueIndex(
    records.convocations,
    ({ id }) => id,
    'Convocation',
    issues,
  ),
  sessions: uniqueIndex(records.sessions, ({ id }) => id, 'Session', issues),
  documents: uniqueIndex(records.documents, ({ id }) => id, 'Document', issues),
  files: uniqueIndex(records.files, ({ id }) => id, 'File', issues),
  attachments: uniqueIndex(
    records.attachments,
    ({ id }) => id,
    'Attachment',
    issues,
  ),
  archives: uniqueIndex(records.archives, ({ id }) => id, 'Archive', issues),
  archiveAttachments: uniqueIndex(
    records.archiveAttachments,
    ({ id }) => id,
    'ArchiveAttachment',
    issues,
  ),
  directories: uniqueIndex(
    records.directories,
    ({ id }) => id,
    'Directory',
    issues,
  ),
  responsibleUnits: uniqueIndex(
    records.responsibleUnits,
    ({ entityId }) => entityId,
    'CcStructureUnit',
    issues,
  ),
})

type SourceIndexes = ReturnType<typeof makeSourceIndexes>

const validateSourceRelationReferences = (
  source: Source,
  indexes: SourceIndexes,
  issues: DocumentsIssue[],
): void => {
  for (const session of source.records.sessions) {
    if (
      session.documentId !== null &&
      !indexes.documents.has(session.documentId)
    ) {
      addIssue(issues, identity('Session', session.id), {
        severity: 'blocker',
        code: 'invalid-reference',
        path: 'documentId',
        message: 'Relational Session references an unknown Document',
      })
    }
  }

  for (const mirror of source.records.responsibleUnits) {
    if (
      mirror.documentId !== null &&
      !indexes.documents.has(mirror.documentId)
    ) {
      addIssue(issues, identity('CcStructureUnit', mirror.entityId), {
        severity: 'blocker',
        code: 'invalid-reference',
        path: 'documentId',
        message: 'Responsible-unit mirror references an unknown Document',
      })
    }
  }

  for (const file of source.records.files) {
    const sourceIdentity = identity('File', file.id)
    if (
      file.archiveAttachmentId !== null &&
      !indexes.archiveAttachments.has(file.archiveAttachmentId)
    ) {
      addIssue(issues, sourceIdentity, {
        severity: 'blocker',
        code: 'invalid-reference',
        path: 'archiveAttachmentId',
        message: 'File references an unknown ArchiveAttachment',
      })
    }
    if (
      file.directoryId !== null &&
      !indexes.directories.has(file.directoryId)
    ) {
      addIssue(issues, sourceIdentity, {
        severity: 'blocker',
        code: 'invalid-reference',
        path: 'directoryId',
        message: 'File references an unknown Directory',
      })
    }
    if (
      file.attachmentId !== null &&
      !indexes.attachments.has(file.attachmentId)
    ) {
      addIssue(issues, sourceIdentity, {
        severity: 'blocker',
        code: 'invalid-reference',
        path: 'attachmentId',
        message: 'File references an unknown Attachment',
      })
    }
    if (file.documentId !== null && !indexes.documents.has(file.documentId)) {
      addIssue(issues, sourceIdentity, {
        severity: 'blocker',
        code: 'invalid-reference',
        path: 'documentId',
        message: 'File references an unknown Document',
      })
    }
  }
}

type GovernanceResolution = {
  readonly sessionId: string | null
  readonly convocationId: string | null
  readonly decision: DocumentsGovernanceDecision
}

export const buildDocumentsPlan = (
  source: Source,
  targetIdFor: TargetIdFor,
): DocumentsPlan => {
  const issues: DocumentsIssue[] = []
  const records: DocumentsPlanRecord[] = []
  const objects: DocumentsPlannedObject[] = []
  const governanceDecisions: DocumentsGovernanceDecision[] = []
  const indexes = makeSourceIndexes(source.records, issues)
  validateSourceRelationReferences(source, indexes, issues)
  const decisions = decisionIndexes(source.decisions, issues)
  const usedDecisions = new Set<string>()

  for (const table of source.manifest.abandonedPrefixedTables) {
    addIssue(issues, identity('SourceTable', table), {
      severity: 'blocker',
      code: 'abandoned-migration-residue',
      path: 'tableName',
      message:
        'Abandoned new-fw ___/____ table residue makes the serving layout ambiguous',
    })
  }

  for (const row of [...source.records.types].sort(byId)) {
    const title = ukrainianTitle(row, 'Type', 200, issues)
    const sortOrder = normalizedOrder(
      'Type',
      row.id,
      row.sort,
      false,
      decisions,
      usedDecisions,
      issues,
    )
    if (title === null || sortOrder === null) continue
    records.push({
      identity: identity('Type', row.id),
      value: {
        kind: 'type',
        title,
        color: normalizedColor(
          'Type',
          row.id,
          row.color,
          decisions,
          usedDecisions,
          issues,
        ),
        sortOrder,
        isActive: sourceDisplay(row.display, identity('Type', row.id), issues),
        createdAt: canonicalTimestamp(row.createdAt),
        updatedAt: canonicalTimestamp(row.updatedAt),
      },
    })
  }

  for (const row of [...source.records.statuses].sort(byId)) {
    const title = ukrainianTitle(row, 'Status', 200, issues)
    if (title === null) continue
    records.push({
      identity: identity('Status', row.id),
      value: {
        kind: 'business-status',
        title,
        color: normalizedColor(
          'Status',
          row.id,
          row.color,
          decisions,
          usedDecisions,
          issues,
        ),
        isActive: sourceDisplay(
          row.display,
          identity('Status', row.id),
          issues,
        ),
        createdAt: canonicalTimestamp(row.createdAt),
        updatedAt: canonicalTimestamp(row.updatedAt),
      },
    })
  }

  for (const row of [...source.records.categories].sort(byId)) {
    const title = ukrainianTitle(row, 'Category', 200, issues)
    const sortOrder = normalizedOrder(
      'Category',
      row.id,
      row.sort,
      false,
      decisions,
      usedDecisions,
      issues,
    )
    if (title === null || sortOrder === null) continue
    records.push({
      identity: identity('Category', row.id),
      value: {
        kind: 'category',
        title,
        sortOrder,
        isActive: sourceDisplay(
          row.display,
          identity('Category', row.id),
          issues,
        ),
        createdAt: canonicalTimestamp(row.createdAt),
        updatedAt: canonicalTimestamp(row.updatedAt),
      },
    })
  }

  for (const row of [...source.records.tags].sort(byId)) {
    const title = ukrainianTitle(row, 'Tag', 200, issues)
    if (title === null) continue
    records.push({
      identity: identity('Tag', row.id),
      value: {
        kind: 'tag',
        title,
        color: normalizedColor(
          'Tag',
          row.id,
          row.color,
          decisions,
          usedDecisions,
          issues,
        ),
        isActive: sourceDisplay(row.display, identity('Tag', row.id), issues),
        createdAt: canonicalTimestamp(row.createdAt),
        updatedAt: canonicalTimestamp(row.updatedAt),
      },
    })
  }

  for (const row of [...source.records.keywords].sort(byId)) {
    const title = ukrainianTitle(row, 'Keyword', 200, issues)
    if (title === null) continue
    records.push({
      identity: identity('Keyword', row.id),
      value: {
        kind: 'keyword',
        title,
        createdAt: canonicalTimestamp(row.createdAt),
        updatedAt: canonicalTimestamp(row.updatedAt),
      },
    })
  }

  const sourceConvocationTargets = new Map<string, string>()
  const convocationsByTitle = new Map<string, string[]>()
  for (const row of [...source.records.convocations].sort(byId)) {
    const title = row.title.trim()
    if (title !== row.title) {
      addIssue(issues, identity('Convocation', row.id), {
        severity: 'warning',
        code: 'normalized-value',
        path: 'title',
        message: 'Convocation title has surrounding whitespace removed',
      })
    }
    if (title.length === 0 || title.length > 200) {
      addIssue(issues, identity('Convocation', row.id), {
        severity: 'blocker',
        code: 'invalid-target-value',
        path: 'title',
        message: 'Convocation title cannot fit the target contract',
      })
      continue
    }
    const targetId = targetIdFor(identity('Convocation', row.id))
    sourceConvocationTargets.set(row.id, targetId)
    convocationsByTitle.set(title, [
      ...(convocationsByTitle.get(title) ?? []),
      row.id,
    ])
    records.push({
      identity: identity('Convocation', row.id),
      value: {
        kind: 'convocation',
        title,
        sortOrder: normalizedOrder(
          'Convocation',
          row.id,
          row.sort,
          true,
          decisions,
          usedDecisions,
          issues,
        ),
        createdAt: canonicalTimestamp(row.createdAt),
        updatedAt: canonicalTimestamp(row.updatedAt),
      },
    })
  }

  const scalarConvocationTargets = new Map<string, string | null>()
  const scalarConvocationRows = new Map<
    string,
    { createdAt: string; updatedAt: string }
  >()
  for (const document of source.records.documents) {
    const raw = document.scalarConvocation
    if (raw === null) continue
    const title = raw.trim()
    if (title !== raw) {
      addIssue(issues, identity('Document', document.id), {
        severity: 'warning',
        code: 'normalized-value',
        path: 'scalarConvocation',
        message: 'Scalar Convocation has surrounding whitespace removed',
      })
    }
    if (title === '') continue
    if (title.length > 200) {
      scalarConvocationTargets.set(title, null)
      addIssue(issues, identity('Document', document.id), {
        severity: 'blocker',
        code: 'invalid-target-value',
        path: 'scalarConvocation',
        message: 'Scalar Convocation cannot fit the target contract',
      })
      continue
    }
    const matches = convocationsByTitle.get(title) ?? []
    if (matches.length === 1) {
      scalarConvocationTargets.set(
        title,
        sourceConvocationTargets.get(matches[0] ?? '') ?? null,
      )
      continue
    }
    if (matches.length > 1) {
      scalarConvocationTargets.set(title, null)
      addIssue(issues, identity('Document', document.id), {
        severity: 'blocker',
        code: 'ambiguous-governance-value',
        path: 'scalarConvocation',
        message: 'Scalar convocation matches more than one legacy Convocation',
      })
      continue
    }
    const existing = scalarConvocationRows.get(title)
    const createdAt = canonicalTimestamp(document.createdAt)
    const updatedAt = canonicalTimestamp(document.updatedAt)
    scalarConvocationRows.set(title, {
      createdAt:
        existing && existing.createdAt < createdAt
          ? existing.createdAt
          : createdAt,
      updatedAt:
        existing && existing.updatedAt > updatedAt
          ? existing.updatedAt
          : updatedAt,
    })
    scalarConvocationTargets.set(
      title,
      targetIdFor(identity('ScalarConvocation', title)),
    )
  }
  for (const [title, times] of [...scalarConvocationRows].sort(
    ([left], [right]) => left.localeCompare(right),
  )) {
    records.push({
      identity: identity('ScalarConvocation', title),
      value: {
        kind: 'convocation',
        title,
        sortOrder: null,
        createdAt: times.createdAt,
        updatedAt: times.updatedAt,
      },
    })
  }

  const sessionsByDocument = new Map<
    string,
    DocumentsSourceRecords['sessions'][number][]
  >()
  const sourceSessionTargets = new Map<string, string>()
  for (const row of [...source.records.sessions].sort(byId)) {
    const title = row.title.trim()
    if (title !== row.title) {
      addIssue(issues, identity('Session', row.id), {
        severity: 'warning',
        code: 'normalized-value',
        path: 'title',
        message: 'Session title has surrounding whitespace removed',
      })
    }
    const convocationId =
      row.convocationId === null
        ? null
        : (sourceConvocationTargets.get(row.convocationId) ?? null)
    if (title.length === 0 || title.length > 200) {
      addIssue(issues, identity('Session', row.id), {
        severity: 'blocker',
        code: 'invalid-target-value',
        path: 'title',
        message: 'Session title cannot fit the target contract',
      })
    }
    if (row.convocationId === null || convocationId === null) {
      addIssue(issues, identity('Session', row.id), {
        severity: 'blocker',
        code: 'invalid-reference',
        path: 'convocationId',
        message: 'Relational Session must reference one exported Convocation',
      })
    }
    const targetId = targetIdFor(identity('Session', row.id))
    sourceSessionTargets.set(row.id, targetId)
    if (row.documentId !== null) {
      if (indexes.documents.has(row.documentId)) {
        sessionsByDocument.set(row.documentId, [
          ...(sessionsByDocument.get(row.documentId) ?? []),
          row,
        ])
      }
    }
    if (title.length === 0 || title.length > 200 || convocationId === null) {
      continue
    }
    records.push({
      identity: identity('Session', row.id),
      value: {
        kind: 'session',
        convocationId,
        title,
        sortOrder: normalizedOrder(
          'Session',
          row.id,
          row.sort,
          true,
          decisions,
          usedDecisions,
          issues,
        ),
        createdAt: canonicalTimestamp(row.createdAt),
        updatedAt: canonicalTimestamp(row.updatedAt),
      },
    })
  }

  const syntheticSessions = new Map<
    string,
    {
      readonly sourceIdentity: LegacyRecordIdentity
      readonly targetId: string
      readonly scalar: number
      readonly convocationId: string | null
      createdAt: string
      updatedAt: string
    }
  >()
  const governanceByDocument = new Map<string, GovernanceResolution>()
  for (const document of [...source.records.documents].sort(byId)) {
    const relatedSessions = sessionsByDocument.get(document.id) ?? []
    if (relatedSessions.length > 1) {
      addIssue(issues, identity('Document', document.id), {
        severity: 'blocker',
        code: 'session-representation-mismatch',
        path: 'sessionRel',
        message: 'Document has more than one relational Session',
      })
    }
    const relational = relatedSessions[0] ?? null
    const scalarConvocation = document.scalarConvocation?.trim() || null
    const scalarConvocationId =
      scalarConvocation === null
        ? null
        : (scalarConvocationTargets.get(scalarConvocation) ?? null)
    let targetSessionId: string | null = null
    let targetConvocationId: string | null = scalarConvocationId
    let outcome: DocumentsGovernanceDecision['outcome'] = 'none'
    if (relational) {
      targetSessionId = sourceSessionTargets.get(relational.id) ?? null
      targetConvocationId =
        relational.convocationId === null
          ? null
          : (sourceConvocationTargets.get(relational.convocationId) ?? null)
      outcome = document.scalarSession === null ? 'relational' : 'matched-both'
      if (document.scalarSession !== null) {
        const decision = decisions.sessionScalar.get(relational.id)
        if (decision?.scalar === document.scalarSession) {
          usedDecisions.add(`session:${relational.id}`)
        } else {
          outcome = 'blocked'
          addIssue(issues, identity('Document', document.id), {
            severity: 'blocker',
            code: 'session-representation-mismatch',
            path: 'scalarSession',
            message:
              'Scalar and relational Session need an exact reviewed normalization',
          })
        }
      }
      if (scalarConvocation !== null && relational.convocationId !== null) {
        const relationalTitle = indexes.convocations.get(
          relational.convocationId,
        )?.title
        if (relationalTitle?.trim() !== scalarConvocation) {
          outcome = 'blocked'
          addIssue(issues, identity('Document', document.id), {
            severity: 'blocker',
            code: 'session-representation-mismatch',
            path: 'scalarConvocation',
            message: 'Scalar and relational Convocation values disagree',
          })
        }
      }
    } else if (document.scalarSession !== null) {
      outcome = 'scalar-only'
      const sourceIdentity = relationIdentity(
        'ScalarSession',
        String(document.scalarSession),
        targetConvocationId ?? '',
      )
      const key = sourceIdentity.legacyId
      const createdAt = canonicalTimestamp(document.createdAt)
      const updatedAt = canonicalTimestamp(document.updatedAt)
      const existing = syntheticSessions.get(key)
      const targetId = targetIdFor(sourceIdentity)
      syntheticSessions.set(key, {
        sourceIdentity,
        targetId,
        scalar: document.scalarSession,
        convocationId: targetConvocationId,
        createdAt:
          existing && existing.createdAt < createdAt
            ? existing.createdAt
            : createdAt,
        updatedAt:
          existing && existing.updatedAt > updatedAt
            ? existing.updatedAt
            : updatedAt,
      })
      targetSessionId = targetId
    }
    governanceByDocument.set(document.id, {
      sessionId: targetSessionId,
      convocationId: targetConvocationId,
      decision: {
        documentLegacyId: document.id,
        scalarSession: document.scalarSession,
        scalarConvocation: document.scalarConvocation,
        relationalSessionLegacyId: relational?.id ?? null,
        targetSessionId,
        targetConvocationId,
        outcome,
      },
    })
  }
  for (const session of [...syntheticSessions.values()].sort((left, right) =>
    left.sourceIdentity.legacyId.localeCompare(right.sourceIdentity.legacyId),
  )) {
    records.push({
      identity: session.sourceIdentity,
      value: {
        kind: 'session',
        convocationId: session.convocationId,
        title: String(session.scalar),
        sortOrder: null,
        createdAt: session.createdAt,
        updatedAt: session.updatedAt,
      },
    })
  }
  governanceDecisions.push(
    ...[...governanceByDocument.values()].map(({ decision }) => decision),
  )

  const plannedFiles = planFiles(source, targetIdFor, records, objects, issues)
  const mainFilesByDocument = new Map<string, DocumentsSourceRecords['files']>()
  const filesByAttachment = new Map<string, DocumentsSourceRecords['files']>()
  const filesByArchiveAttachment = new Map<
    string,
    DocumentsSourceRecords['files']
  >()
  const filesByDirectory = new Map<string, DocumentsSourceRecords['files']>()
  for (const file of source.records.files) {
    if (file.documentId !== null) {
      mainFilesByDocument.set(file.documentId, [
        ...(mainFilesByDocument.get(file.documentId) ?? []),
        file,
      ])
    }
    if (file.attachmentId !== null) {
      filesByAttachment.set(file.attachmentId, [
        ...(filesByAttachment.get(file.attachmentId) ?? []),
        file,
      ])
    }
    if (file.archiveAttachmentId !== null) {
      filesByArchiveAttachment.set(file.archiveAttachmentId, [
        ...(filesByArchiveAttachment.get(file.archiveAttachmentId) ?? []),
        file,
      ])
    }
    if (file.directoryId !== null) {
      filesByDirectory.set(file.directoryId, [
        ...(filesByDirectory.get(file.directoryId) ?? []),
        file,
      ])
    }
  }

  const mirrorsByDocument = new Map<
    string,
    DocumentsSourceRecords['responsibleUnits']
  >()
  for (const mirror of source.records.responsibleUnits) {
    if (mirror.documentId === null) {
      addIssue(issues, identity('CcStructureUnit', mirror.entityId), {
        severity: 'warning',
        code: 'orphan-source-row',
        path: 'documentId',
        message:
          'Unreferenced responsible-unit mirror remains source evidence only',
      })
      continue
    }
    if (!indexes.documents.has(mirror.documentId)) continue
    mirrorsByDocument.set(mirror.documentId, [
      ...(mirrorsByDocument.get(mirror.documentId) ?? []),
      mirror,
    ])
  }

  const importedDocuments = new Set<string>()
  for (const row of [...source.records.documents].sort(byId)) {
    const sourceIdentity = identity('Document', row.id)
    const title = ukrainianTitle(row, 'Document', 400, issues)
    const number = row.number.trim() || null
    if (number !== null && number.length > 35) {
      addIssue(issues, sourceIdentity, {
        severity: 'blocker',
        code: 'invalid-target-value',
        path: 'number',
        message:
          'Document number exceeds the target maximum without a lossless mapping',
      })
    }
    if (number !== row.number) {
      addIssue(issues, sourceIdentity, {
        severity: 'warning',
        code: 'normalized-value',
        path: 'number',
        message:
          'Blank or padded legacy document number is normalized without invention',
      })
    }
    const typeId = row.typeId ? targetIdFor(identity('Type', row.typeId)) : null
    const statusId = row.statusId
      ? targetIdFor(identity('Status', row.statusId))
      : null
    if (!row.typeId || !indexes.types.has(row.typeId)) {
      addIssue(issues, sourceIdentity, {
        severity: 'blocker',
        code: 'invalid-reference',
        path: 'typeId',
        message: 'Document required Type relation is missing or dangling',
      })
    }
    if (!row.statusId || !indexes.statuses.has(row.statusId)) {
      addIssue(issues, sourceIdentity, {
        severity: 'blocker',
        code: 'invalid-reference',
        path: 'statusId',
        message: 'Document required Status relation is missing or dangling',
      })
    }
    let categoryId: string | null = null
    if (row.categoryId !== null) {
      if (!indexes.categories.has(row.categoryId)) {
        addIssue(issues, sourceIdentity, {
          severity: 'blocker',
          code: 'invalid-reference',
          path: 'categoryId',
          message: 'Document optional Category relation is dangling',
        })
      } else {
        categoryId = targetIdFor(identity('Category', row.categoryId))
      }
    }
    const mirrors = mirrorsByDocument.get(row.id) ?? []
    let responsibleUnitId: string | null = null
    if (mirrors.length > 1) {
      addIssue(issues, sourceIdentity, {
        severity: 'blocker',
        code: 'responsible-unit-mismatch',
        path: 'responsibleUnit',
        message: 'Document has more than one responsible-unit mirror',
      })
    }
    const mirror = mirrors[0]
    if (mirror) {
      if (
        row.responsibleScalarId !== null &&
        row.responsibleScalarId !== mirror.externalId
      ) {
        addIssue(issues, sourceIdentity, {
          severity: 'blocker',
          code: 'responsible-unit-mismatch',
          path: 'responsibleScalarId',
          message:
            'Document scalar and relational responsible-unit IDs disagree',
        })
      }
      const mapping = decisions.responsible.get(mirror.externalId)
      if (!mapping) {
        addIssue(issues, sourceIdentity, {
          severity: 'blocker',
          code: 'responsible-unit-mismatch',
          path: 'responsibleUnit',
          message:
            'Responsible-unit mirror has no reviewed Community Structure mapping',
        })
      } else {
        usedDecisions.add(`responsible:${mirror.externalId}`)
        responsibleUnitId = mapping.targetId
      }
    } else if (row.responsibleScalarId !== null) {
      addIssue(issues, sourceIdentity, {
        severity: 'blocker',
        code: 'responsible-unit-mismatch',
        path: 'responsibleScalarId',
        message:
          'Responsible-unit scalar exists without the beta.26 mirror relation',
      })
    }
    const mainFiles = mainFilesByDocument.get(row.id) ?? []
    if (mainFiles.length > 1) {
      addIssue(issues, sourceIdentity, {
        severity: 'blocker',
        code: 'invalid-reference',
        path: 'mainFile',
        message: 'Document has more than one main File relation',
      })
    }
    let state: 'draft' | 'published' = sourceDisplay(
      row.display,
      sourceIdentity,
      issues,
    )
      ? 'published'
      : 'draft'
    if (state === 'published' && mainFiles.length !== 1) {
      const exception = decisions.fileless.get(row.id)
      if (exception) {
        usedDecisions.add(`fileless:${row.id}`)
        state = exception.targetState
        addIssue(issues, sourceIdentity, {
          severity: 'warning',
          code: 'missing-main-file',
          path: 'mainFile',
          message:
            'Reviewed exception retains active fileless Document as draft',
        })
      } else {
        state = 'draft'
        addIssue(issues, sourceIdentity, {
          severity: 'blocker',
          code: 'missing-main-file',
          path: 'mainFile',
          message: 'Active legacy Document has no unique verified main File',
        })
      }
    }
    const publicationDate = localDate(
      row.publishedAt,
      source.manifest.sourceTimezone,
    )
    const acceptedOn = nullableLocalDate(
      row.acceptedAt,
      source.manifest.sourceTimezone,
    )
    const expiresOn = nullableLocalDate(
      row.expiresAt,
      source.manifest.sourceTimezone,
    )
    if (acceptedOn !== null && expiresOn !== null && expiresOn < acceptedOn) {
      addIssue(issues, sourceIdentity, {
        severity: 'blocker',
        code: 'invalid-date-order',
        path: 'expiresAt',
        message: 'Document expiry date precedes its acceptance date',
      })
    }
    const governance = governanceByDocument.get(row.id)
    if (
      title === null ||
      (number !== null && number.length > 35) ||
      typeId === null ||
      statusId === null ||
      !indexes.types.has(row.typeId ?? '') ||
      !indexes.statuses.has(row.statusId ?? '') ||
      !governance
    ) {
      continue
    }
    importedDocuments.add(row.id)
    records.push({
      identity: sourceIdentity,
      value: {
        kind: 'document',
        number,
        title,
        state,
        typeId,
        businessStatusId: statusId,
        categoryId,
        sessionId: governance.sessionId,
        convocationId: governance.convocationId,
        responsibleUnitId,
        publicationDate,
        acceptedOn,
        expiresOn,
        createdAt: canonicalTimestamp(row.createdAt),
        updatedAt: canonicalTimestamp(row.updatedAt),
        archivedAt: null,
      },
    })
    const main = mainFiles[0]
    if (main) {
      const planned = plannedFiles.get(main.id)
      records.push({
        identity: identity('DocumentMainFile', row.id),
        value: {
          kind: 'document-attachment',
          documentId: targetIdFor(sourceIdentity),
          storedObjectId: planned?.objectId ?? null,
          role: 'main',
          title: null,
          sortOrder: 0,
          createdAt: canonicalTimestamp(main.createdAt),
          updatedAt: canonicalTimestamp(main.updatedAt),
        },
      })
    }
  }

  const seenDocumentTags = new Set<string>()
  for (const relation of [...source.records.documentTags].sort((left, right) =>
    `${left.a}\u001f${left.b}`.localeCompare(`${right.a}\u001f${right.b}`),
  )) {
    const key = `${relation.a}\u001f${relation.b}`
    if (seenDocumentTags.has(key)) {
      addIssue(
        issues,
        relationIdentity('_DocumentTags', relation.a, relation.b),
        {
          severity: 'blocker',
          code: 'duplicate-source-identity',
          path: 'relation',
          message: 'Duplicate Document–Tag relation is present',
        },
      )
      continue
    }
    seenDocumentTags.add(key)
    if (!indexes.documents.has(relation.a) || !indexes.tags.has(relation.b)) {
      addIssue(
        issues,
        relationIdentity('_DocumentTags', relation.a, relation.b),
        {
          severity: 'blocker',
          code: 'invalid-reference',
          path: 'relation',
          message:
            'Document–Tag relation is dangling or has reversed orientation',
        },
      )
      continue
    }
    records.push({
      identity: relationIdentity('_DocumentTags', relation.a, relation.b),
      value: {
        kind: 'document-tag',
        documentId: targetIdFor(identity('Document', relation.a)),
        tagId: targetIdFor(identity('Tag', relation.b)),
      },
    })
  }

  const seenDocumentKeywords = new Set<string>()
  for (const relation of [...source.records.documentKeywords].sort(
    (left, right) =>
      `${left.a}\u001f${left.b}`.localeCompare(`${right.a}\u001f${right.b}`),
  )) {
    const key = `${relation.a}\u001f${relation.b}`
    if (seenDocumentKeywords.has(key)) {
      addIssue(
        issues,
        relationIdentity('_DocumentKeywords', relation.a, relation.b),
        {
          severity: 'blocker',
          code: 'duplicate-source-identity',
          path: 'relation',
          message: 'Duplicate Document–Keyword relation is present',
        },
      )
      continue
    }
    seenDocumentKeywords.add(key)
    if (
      !indexes.documents.has(relation.a) ||
      !indexes.keywords.has(relation.b)
    ) {
      addIssue(
        issues,
        relationIdentity('_DocumentKeywords', relation.a, relation.b),
        {
          severity: 'blocker',
          code: 'invalid-reference',
          path: 'relation',
          message:
            'Document–Keyword relation is dangling or has reversed orientation',
        },
      )
      continue
    }
    records.push({
      identity: relationIdentity('_DocumentKeywords', relation.a, relation.b),
      value: {
        kind: 'document-keyword',
        documentId: targetIdFor(identity('Document', relation.a)),
        keywordId: targetIdFor(identity('Keyword', relation.b)),
      },
    })
  }

  const seenRelated = new Set<string>()
  for (const relation of [...source.records.relatedDocuments].sort(
    (left, right) =>
      `${left.a}\u001f${left.b}`.localeCompare(`${right.a}\u001f${right.b}`),
  )) {
    const key = `${relation.a}\u001f${relation.b}`
    const sourceIdentity = relationIdentity(
      '_RelatedDocuments',
      relation.a,
      relation.b,
    )
    if (
      relation.a === relation.b ||
      seenRelated.has(key) ||
      !indexes.documents.has(relation.a) ||
      !indexes.documents.has(relation.b)
    ) {
      addIssue(issues, sourceIdentity, {
        severity: 'blocker',
        code: 'invalid-related-edge',
        path: 'relation',
        message:
          'Related-document edge is self-referential, duplicate, or dangling',
      })
      continue
    }
    seenRelated.add(key)
    records.push({
      identity: sourceIdentity,
      value: {
        kind: 'document-relation',
        sourceDocumentId: targetIdFor(identity('Document', relation.a)),
        targetDocumentId: targetIdFor(identity('Document', relation.b)),
      },
    })
  }

  for (const row of [...source.records.attachments].sort(byId)) {
    if (row.documentId === null || !indexes.documents.has(row.documentId)) {
      addIssue(issues, identity('Attachment', row.id), {
        severity: 'blocker',
        code: 'orphan-source-row',
        path: 'documentId',
        message: 'Attachment has no valid owning Document',
      })
      continue
    }
    const files = filesByAttachment.get(row.id) ?? []
    if (files.length > 1) {
      addIssue(issues, identity('Attachment', row.id), {
        severity: 'blocker',
        code: 'invalid-reference',
        path: 'file',
        message: 'Attachment has more than one File relation',
      })
    }
    if (files.length === 0) {
      addIssue(issues, identity('Attachment', row.id), {
        severity: 'warning',
        code: 'null-file-relation',
        path: 'file',
        message:
          'Null optional Attachment file is retained as non-public metadata',
      })
    }
    const file = files[0]
    const sortOrder = normalizedOrder(
      'Attachment',
      row.id,
      row.order,
      false,
      decisions,
      usedDecisions,
      issues,
    )
    if (sortOrder === null) continue
    records.push({
      identity: identity('Attachment', row.id),
      value: {
        kind: 'document-attachment',
        documentId: targetIdFor(identity('Document', row.documentId)),
        storedObjectId: file
          ? (plannedFiles.get(file.id)?.objectId ?? null)
          : null,
        role: 'attachment',
        title: ukrainianTitle(row, 'Attachment', 400, issues, true),
        sortOrder,
        createdAt: canonicalTimestamp(row.createdAt),
        updatedAt: canonicalTimestamp(row.updatedAt),
      },
    })
  }

  const targetArchiveSlugs = new Map<string, string>()
  const importedArchives = new Set<string>()
  for (const row of [...source.records.archives].sort(byId)) {
    const title = ukrainianTitle(row, 'Archive', 400, issues)
    const rawSlug = row.slug
    const mapping = decisions.slugs.get(row.id)
    let slug: string | null = null
    if (mapping) {
      if (mapping.sourceSlug === rawSlug) {
        usedDecisions.add(`slug:${row.id}`)
        slug = mapping.targetSlug
      } else {
        addIssue(issues, identity('Archive', row.id), {
          severity: 'blocker',
          code: 'invalid-slug',
          path: 'slug',
          message:
            'Archive slug decision does not match the exact source value',
        })
      }
    } else if (
      rawSlug !== null &&
      rawSlug.length <= 160 &&
      /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/u.test(rawSlug)
    ) {
      slug = rawSlug
    } else {
      addIssue(issues, identity('Archive', row.id), {
        severity: 'blocker',
        code: 'invalid-slug',
        path: 'slug',
        message:
          'Null or noncanonical Archive slug needs an exact reviewed mapping',
      })
    }
    if (slug !== null) {
      const previous = targetArchiveSlugs.get(slug)
      if (previous) {
        for (const legacyId of [previous, row.id]) {
          addIssue(issues, identity('Archive', legacyId), {
            severity: 'blocker',
            code: 'duplicate-target-slug',
            path: 'slug',
            message: 'Multiple Archives map to one target slug',
          })
        }
      } else {
        targetArchiveSlugs.set(slug, row.id)
      }
    }
    const sortOrder = normalizedOrder(
      'Archive',
      row.id,
      row.order,
      false,
      decisions,
      usedDecisions,
      issues,
    )
    if (row.year !== null && (row.year < 1900 || row.year > 2200)) {
      addIssue(issues, identity('Archive', row.id), {
        severity: 'blocker',
        code: 'invalid-target-value',
        path: 'year',
        message: 'Archive year is outside the target contract',
      })
    }
    if (
      title === null ||
      slug === null ||
      sortOrder === null ||
      (row.year !== null && (row.year < 1900 || row.year > 2200))
    ) {
      continue
    }
    importedArchives.add(row.id)
    records.push({
      identity: identity('Archive', row.id),
      value: {
        kind: 'archive',
        slug,
        title,
        year: row.year,
        state: sourceDisplay(row.display, identity('Archive', row.id), issues)
          ? 'published'
          : 'draft',
        sortOrder,
        createdAt: canonicalTimestamp(row.createdAt),
        updatedAt: canonicalTimestamp(row.updatedAt),
        archivedAt: null,
      },
    })
  }

  const directoryArchive = new Map<string, string | null>()
  const resolvingDirectories = new Set<string>()
  const resolveDirectoryArchive = (directoryId: string): string | null => {
    if (directoryArchive.has(directoryId)) {
      return directoryArchive.get(directoryId) ?? null
    }
    if (resolvingDirectories.has(directoryId)) {
      addIssue(issues, identity('Directory', directoryId), {
        severity: 'blocker',
        code: 'invalid-reference',
        path: 'parentId',
        message: 'Archive Directory hierarchy contains a cycle',
      })
      directoryArchive.set(directoryId, null)
      return null
    }
    const row = indexes.directories.get(directoryId)
    if (!row) return null
    resolvingDirectories.add(directoryId)
    const parentArchive =
      row.parentId === null ? null : resolveDirectoryArchive(row.parentId)
    let archiveId = row.parentArchiveId ?? parentArchive
    if (
      row.parentArchiveId !== null &&
      parentArchive !== null &&
      row.parentArchiveId !== parentArchive
    ) {
      addIssue(issues, identity('Directory', row.id), {
        severity: 'blocker',
        code: 'invalid-reference',
        path: 'parentArchiveId',
        message:
          'Directory explicit Archive disagrees with its parent hierarchy',
      })
      archiveId = null
    }
    if (archiveId === null || !indexes.archives.has(archiveId)) {
      addIssue(issues, identity('Directory', row.id), {
        severity: 'blocker',
        code: 'orphan-source-row',
        path: 'parentArchiveId',
        message: 'Directory cannot be assigned to one exported Archive',
      })
      archiveId = null
    }
    resolvingDirectories.delete(directoryId)
    directoryArchive.set(directoryId, archiveId)
    return archiveId
  }
  for (const row of source.records.directories) resolveDirectoryArchive(row.id)

  const directoryDepth = (
    row: DocumentsSourceRecords['directories'][number],
  ): number => {
    let depth = 0
    let parentId = row.parentId
    const seen = new Set<string>([row.id])
    while (parentId !== null && !seen.has(parentId)) {
      seen.add(parentId)
      depth += 1
      parentId = indexes.directories.get(parentId)?.parentId ?? null
    }
    return depth
  }
  for (const row of [...source.records.directories].sort(
    (left, right) =>
      directoryDepth(left) - directoryDepth(right) || byId(left, right),
  )) {
    const archiveLegacyId = directoryArchive.get(row.id) ?? null
    const sortOrder = normalizedOrder(
      'Directory',
      row.id,
      row.order,
      false,
      decisions,
      usedDecisions,
      issues,
    )
    if (
      archiveLegacyId === null ||
      sortOrder === null ||
      !importedArchives.has(archiveLegacyId)
    ) {
      continue
    }
    records.push({
      identity: identity('Directory', row.id),
      value: {
        kind: 'archive-directory',
        archiveId: targetIdFor(identity('Archive', archiveLegacyId)),
        parentId:
          row.parentId === null
            ? null
            : targetIdFor(identity('Directory', row.parentId)),
        sortOrder,
        createdAt: canonicalTimestamp(row.createdAt),
        updatedAt: canonicalTimestamp(row.updatedAt),
      },
    })
  }

  const archiveObjectKeys = new Set<string>()
  const directByArchive = new Map<
    string,
    DocumentsSourceRecords['archiveAttachments']
  >()
  for (const row of source.records.archiveAttachments) {
    if (row.archiveId !== null) {
      directByArchive.set(row.archiveId, [
        ...(directByArchive.get(row.archiveId) ?? []),
        row,
      ])
    }
  }
  for (const [archiveLegacyId, attachments] of [...directByArchive].sort(
    ([left], [right]) => left.localeCompare(right),
  )) {
    for (const [position, row] of [...attachments]
      .sort(
        (left, right) =>
          canonicalTimestamp(left.createdAt).localeCompare(
            canonicalTimestamp(right.createdAt),
          ) || byId(left, right),
      )
      .entries()) {
      if (!indexes.archives.has(archiveLegacyId)) {
        addIssue(issues, identity('ArchiveAttachment', row.id), {
          severity: 'blocker',
          code: 'orphan-source-row',
          path: 'archiveId',
          message: 'ArchiveAttachment references an unknown Archive',
        })
        continue
      }
      const files = filesByArchiveAttachment.get(row.id) ?? []
      if (files.length > 1) {
        addIssue(issues, identity('ArchiveAttachment', row.id), {
          severity: 'blocker',
          code: 'invalid-reference',
          path: 'file',
          message: 'ArchiveAttachment has more than one File relation',
        })
      }
      if (files.length === 0) {
        addIssue(issues, identity('ArchiveAttachment', row.id), {
          severity: 'warning',
          code: 'null-file-relation',
          path: 'file',
          message:
            'Null optional ArchiveAttachment file is retained as non-public metadata',
        })
      }
      const file = files[0]
      if (file && archiveObjectKeys.has(`${archiveLegacyId}\u001f${file.id}`)) {
        addIssue(issues, identity('ArchiveAttachment', row.id), {
          severity: 'blocker',
          code: 'invalid-reference',
          path: 'file',
          message:
            'Archive would contain the same stored object more than once',
        })
      }
      if (file) archiveObjectKeys.add(`${archiveLegacyId}\u001f${file.id}`)
      records.push({
        identity: identity('ArchiveAttachment', row.id),
        value: {
          kind: 'archive-file',
          archiveId: targetIdFor(identity('Archive', archiveLegacyId)),
          directoryId: null,
          storedObjectId: file
            ? (plannedFiles.get(file.id)?.objectId ?? null)
            : null,
          sortOrder: position,
          createdAt: canonicalTimestamp(row.createdAt),
          updatedAt: canonicalTimestamp(row.updatedAt),
        },
      })
    }
  }
  for (const row of source.records.archiveAttachments) {
    if (row.archiveId === null) {
      addIssue(issues, identity('ArchiveAttachment', row.id), {
        severity: 'blocker',
        code: 'orphan-source-row',
        path: 'archiveId',
        message: 'ArchiveAttachment has no owning Archive',
      })
    }
  }

  for (const [directoryId, directoryFiles] of [...filesByDirectory].sort(
    ([left], [right]) => left.localeCompare(right),
  )) {
    const archiveLegacyId = directoryArchive.get(directoryId) ?? null
    if (archiveLegacyId === null) continue
    for (const [position, file] of [...directoryFiles]
      .sort(
        (left, right) =>
          canonicalTimestamp(left.createdAt).localeCompare(
            canonicalTimestamp(right.createdAt),
          ) || byId(left, right),
      )
      .entries()) {
      const archiveObjectKey = `${archiveLegacyId}\u001f${file.id}`
      if (archiveObjectKeys.has(archiveObjectKey)) {
        addIssue(issues, identity('File', file.id), {
          severity: 'blocker',
          code: 'invalid-reference',
          path: 'directoryId',
          message:
            'Archive would contain the same stored object more than once',
        })
      }
      archiveObjectKeys.add(archiveObjectKey)
      records.push({
        identity: identity('DirectoryFile', file.id),
        value: {
          kind: 'archive-file',
          archiveId: targetIdFor(identity('Archive', archiveLegacyId)),
          directoryId: targetIdFor(identity('Directory', directoryId)),
          storedObjectId: plannedFiles.get(file.id)?.objectId ?? null,
          sortOrder: position,
          createdAt: canonicalTimestamp(file.createdAt),
          updatedAt: canonicalTimestamp(file.updatedAt),
        },
      })
    }
  }

  for (const decisionKey of decisions.allKeys) {
    if (!usedDecisions.has(decisionKey)) {
      addIssue(issues, identity('ReviewedDecision', decisionKey), {
        severity: 'blocker',
        code: 'invalid-reference',
        path: 'decisions',
        message:
          'Reviewed Documents decision is stale or does not match this export',
      })
    }
  }

  const counts = {
    type: 0,
    'business-status': 0,
    category: 0,
    tag: 0,
    keyword: 0,
    convocation: 0,
    session: 0,
    'stored-object': 0,
    document: 0,
    'document-tag': 0,
    'document-keyword': 0,
    'document-relation': 0,
    'document-attachment': 0,
    archive: 0,
    'archive-directory': 0,
    'archive-file': 0,
  } satisfies Record<DocumentsMigrationValue['kind'], number>
  for (const record of records) counts[record.value.kind] += 1

  const routes = [
    '/documents',
    ...[...importedDocuments]
      .map(
        (legacyId) =>
          `/documents/${targetIdFor(identity('Document', legacyId))}`,
      )
      .sort(),
    ...source.records.archives
      .filter(({ id }) => importedArchives.has(id))
      .map(({ id }) => {
        const record = records.find(
          ({ identity: sourceIdentity, value }) =>
            sourceIdentity.entityType === 'Archive' &&
            sourceIdentity.legacyId === id &&
            value.kind === 'archive',
        )
        return record?.value.kind === 'archive'
          ? `/documents/archives/${record.value.slug}`
          : null
      })
      .filter((route): route is string => route !== null)
      .sort(),
  ]
  const legacyRedirects = records.flatMap((record) => {
    if (record.value.kind === 'document') {
      return [
        {
          id: targetIdFor(
            identity(
              'PlatformLegacyRedirect',
              `Document:${record.identity.legacyId}`,
            ),
          ),
          municipalityId: source.manifest.municipalityId,
          featureKey: 'documents' as const,
          fromPath: `/documents/${encodeURIComponent(record.identity.legacyId)}`,
          toPath: `/documents/${targetIdFor(record.identity)}`,
          createdAt: record.value.createdAt,
          updatedAt: record.value.updatedAt,
        },
      ]
    }
    if (record.value.kind === 'archive') {
      return [
        {
          id: targetIdFor(
            identity(
              'PlatformLegacyRedirect',
              `Archive:${record.identity.legacyId}`,
            ),
          ),
          municipalityId: source.manifest.municipalityId,
          featureKey: 'documents' as const,
          fromPath: `/documents/archives/${encodeURIComponent(record.identity.legacyId)}`,
          toPath: `/documents/archives/${record.value.slug}`,
          createdAt: record.value.createdAt,
          updatedAt: record.value.updatedAt,
        },
      ]
    }
    return []
  })

  issues.sort(
    (left, right) =>
      left.severity.localeCompare(right.severity) ||
      left.entityType.localeCompare(right.entityType) ||
      left.legacyId.localeCompare(right.legacyId) ||
      left.path.localeCompare(right.path) ||
      left.code.localeCompare(right.code),
  )
  governanceDecisions.sort((left, right) =>
    left.documentLegacyId.localeCompare(right.documentLegacyId),
  )

  return {
    sourceVersion: source.manifest.sourceVersion,
    featureEnabled: source.manifest.coreAssignment.status === 'active',
    coreAssignment: { ...source.manifest.coreAssignment },
    records,
    objects,
    issues,
    counts,
    sourceCounts: source.manifest.sourceCounts,
    routes,
    legacyRedirects,
    governanceDecisions,
    sourceInventoryChecksum: checksumJson({
      coreAssignment: source.manifest.coreAssignment,
      sourceCommit: source.manifest.sourceCommit,
      sourceRootTree: source.manifest.sourceRootTree,
      datamodelTreeFingerprint: source.manifest.datamodelTreeFingerprint,
      datamodelBlobFingerprints: source.manifest.datamodelBlobFingerprints,
      sourceCounts: source.manifest.sourceCounts,
      recordsChecksum: source.manifest.recordsChecksum,
      objectsChecksum: source.manifest.objectsChecksum,
      decisionsChecksum: source.manifest.decisionsChecksum,
      governanceDecisions,
    } as unknown as JsonValue),
  }
}
