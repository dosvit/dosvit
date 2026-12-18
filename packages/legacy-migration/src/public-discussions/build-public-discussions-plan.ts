import { createHash } from 'node:crypto'

import { publicDiscussionAddressSchema } from '@dosvit/contracts/public-discussions'

import { checksumJson } from '../canonical-json'
import type { JsonValue, LegacyRecordIdentity } from '../migration-model'
import type { PublicDiscussionsTransformDecisions } from './public-discussions-decisions'
import type {
  PublicDiscussionsActorValue,
  PublicDiscussionsIssue,
  PublicDiscussionsMigrationValue,
  PublicDiscussionsPlan,
  PublicDiscussionsPlannedObject,
  PublicDiscussionsPlanRecord,
  PublicDiscussionsReferenceRequirement,
  PublicDiscussionsReferenceValue,
} from './public-discussions-model'
import {
  convertPublicDiscussionsRichText,
  type PlannedPublicDiscussionsInlineAsset,
  type PublicDiscussionsRichTextOwnerKind,
} from './public-discussions-rich-text'
import {
  canonicalPublicDiscussionsInstant,
  createPublicDiscussionsSourceCounts,
  publicDiscussionsMysqlTimestampIsAmbiguous,
  type VerifiedPublicDiscussionsSourceExport,
} from './public-discussions-source'
import type {
  PublicDiscussionsMysqlDateTime,
  PublicDiscussionsSourceRecords,
} from './public-discussions-source-schema'
import { selectPublicDiscussionsSourceAdapter } from './public-discussions-version'

type TargetIdFor = (identity: LegacyRecordIdentity) => string
type SourceIdentity = {
  readonly entityType: string
  readonly legacyId: string
}
type Edge = { readonly a: string; readonly b: string }

const identity = (entityType: string, legacyId: string): SourceIdentity => ({
  entityType,
  legacyId,
})

const targetIdentity = (
  entityType: string,
  legacyId: string,
): LegacyRecordIdentity => ({ entityType, legacyId })

const relationIdentity = (
  entityType: string,
  ...legacyIds: readonly string[]
): LegacyRecordIdentity => targetIdentity(entityType, JSON.stringify(legacyIds))

const record = (
  rowIdentity: LegacyRecordIdentity,
  value: PublicDiscussionsMigrationValue,
): PublicDiscussionsPlanRecord => ({ identity: rowIdentity, value })

const sha256 = (value: string): string =>
  createHash('sha256').update(value).digest('hex')

const canonicalUtcTimestamp = (value: string): string => {
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/u.test(value)) {
    return value
  }
  return new Date(value)
    .toISOString()
    .replace(/\.\d{3}Z$/u, (fraction) => fraction.replace('Z', '000Z'))
}

class Issues {
  readonly values: PublicDiscussionsIssue[] = []

  add(
    row: SourceIdentity,
    issue: Omit<PublicDiscussionsIssue, 'entityType' | 'legacyId'>,
  ): void {
    this.values.push({ ...row, ...issue })
  }
}

const embeddedObjectExtensions: Readonly<Record<string, string>> = {
  'image/avif': 'avif',
  'image/gif': 'gif',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}

const embeddedObjectExtension = (
  asset: PublicDiscussionsSourceRecords['inlineAssets'][number],
  issues: Issues,
): string => {
  const extension = embeddedObjectExtensions[asset.sourceObject.mediaType]
  if (extension) return extension
  issues.add(identity('InlineAsset', asset.id), {
    severity: 'blocker',
    code: 'invalid-object-evidence',
    path: 'sourceObject.mediaType',
    message:
      'Public Discussions embedded object has no supported deterministic target representation',
  })
  return 'bin'
}

const uniqueIndex = <Row>(
  rows: readonly Row[],
  keyFor: (row: Row) => string,
  entityType: string,
  issues: Issues,
): Map<string, Row> => {
  const index = new Map<string, Row>()
  for (const row of rows) {
    const key = keyFor(row)
    if (index.has(key)) {
      issues.add(identity(entityType, key), {
        severity: 'blocker',
        code: 'duplicate-source-identity',
        path: 'id',
        message: `Public Discussions export contains duplicate ${entityType} identity`,
      })
      continue
    }
    index.set(key, row)
  }
  return index
}

const edgeIndex = (
  edges: readonly Edge[],
  side: 'a' | 'b',
): Map<string, Edge[]> => {
  const index = new Map<string, Edge[]>()
  for (const edge of edges) {
    const values = index.get(edge[side]) ?? []
    values.push(edge)
    index.set(edge[side], values)
  }
  return index
}

const validateEdges = (input: {
  readonly name: string
  readonly edges: readonly Edge[]
  readonly left: ReadonlyMap<string, unknown>
  readonly right: ReadonlyMap<string, unknown>
  readonly issues: Issues
}): void => {
  const seen = new Set<string>()
  for (const edge of input.edges) {
    const key = `${edge.a}\u001f${edge.b}`
    if (seen.has(key)) {
      input.issues.add(identity(input.name, key), {
        severity: 'blocker',
        code: 'invalid-graph',
        path: 'relation',
        message: `Public Discussions ${input.name} contains a duplicate relation`,
      })
    }
    seen.add(key)
    if (!input.left.has(edge.a) || !input.right.has(edge.b)) {
      input.issues.add(identity(input.name, key), {
        severity: 'blocker',
        code: 'invalid-graph',
        path: 'relation',
        message: `Public Discussions ${input.name} references a missing endpoint`,
      })
    }
  }
}

const exactText = (input: {
  readonly value: string | null
  readonly maximum: number
  readonly row: SourceIdentity
  readonly path: string
  readonly replacementKind:
    | 'act-title'
    | 'section-title'
    | 'comment-message'
    | 'consultation-title'
    | 'dictionary-name'
    | 'address-note'
  readonly replacements: PublicDiscussionsTransformDecisions['textReplacements']
  readonly used: Set<string>
  readonly issues: Issues
  readonly required: boolean
}): string | null => {
  const key = `${input.replacementKind}:${input.row.legacyId}`
  const replacement = input.replacements.find(
    ({ ownerKind, ownerId }) =>
      ownerKind === input.replacementKind && ownerId === input.row.legacyId,
  )
  if (replacement) {
    input.used.add(key)
    if (
      input.value === null ||
      replacement.sourceValueSha256 !== sha256(input.value)
    ) {
      input.issues.add(input.row, {
        severity: 'blocker',
        code: 'decision-conflict',
        path: input.path,
        message:
          'Reviewed Public Discussions text replacement does not match the source value',
      })
    } else {
      return replacement.replacement
    }
  }
  if (
    (input.value === null && input.required) ||
    (input.value !== null &&
      ((input.required && input.value.length === 0) ||
        input.value.trim() !== input.value ||
        input.value.length > input.maximum))
  ) {
    input.issues.add(input.row, {
      severity: 'blocker',
      code: 'invalid-target-value',
      path: input.path,
      message: `${input.path} does not fit the Public Discussions target without a reviewed replacement`,
    })
  }
  if (input.value === null) return input.required ? '' : null
  return input.value
}

const colorValue = (
  value: string,
  row: SourceIdentity,
  issues: Issues,
): string | null => {
  if (value === '') return null
  if (!/^#[0-9a-fA-F]{6}$/u.test(value)) {
    issues.add(row, {
      severity: 'blocker',
      code: 'invalid-target-value',
      path: 'color',
      message:
        'Legacy Public Discussions dictionary color is not a representable hex color',
    })
    return null
  }
  const normalized = value.toLowerCase()
  if (normalized !== value) {
    issues.add(row, {
      severity: 'warning',
      code: 'rich-text-normalized',
      path: 'color',
      message:
        'Legacy Public Discussions dictionary color was normalized to lowercase',
    })
  }
  return normalized
}

const canonicalLanguage = (value: string): string =>
  value.trim().toLowerCase().replaceAll('_', '-')

const exactOne = (
  edges: readonly Edge[],
  row: SourceIdentity,
  path: string,
  issues: Issues,
): Edge | null => {
  if (edges.length !== 1) {
    issues.add(row, {
      severity: 'blocker',
      code: 'invalid-graph',
      path,
      message: `Public Discussions ${path} requires exactly one relation`,
    })
  }
  return edges[0] ?? null
}

type TimestampResolver = (
  value: PublicDiscussionsMysqlDateTime,
  path: string,
  row: SourceIdentity,
) => string

const createTimestampResolver =
  (input: {
    readonly sourceTimezone: string
    readonly approvals: PublicDiscussionsTransformDecisions['ambiguousTimestampApprovals']
    readonly used: Set<string>
    readonly issues: Issues
  }): TimestampResolver =>
  (value, path, row) => {
    const instant = canonicalPublicDiscussionsInstant(value)
    if (
      !publicDiscussionsMysqlTimestampIsAmbiguous(value, input.sourceTimezone)
    ) {
      return instant
    }
    const approval = input.approvals.find((item) => item.path === path)
    if (
      !approval ||
      approval.raw !== value.raw ||
      Date.parse(approval.instant) !== Date.parse(instant)
    ) {
      input.issues.add(row, {
        severity: 'blocker',
        code: 'ambiguous-timestamp',
        path,
        message:
          'Ambiguous Public Discussions MySQL timestamp lacks matching reviewed evidence',
      })
    } else {
      input.used.add(path)
    }
    return instant
  }

const safeTimestampOrder = (
  createdAt: string,
  updatedAt: string,
  row: SourceIdentity,
  issues: Issues,
): void => {
  if (Date.parse(updatedAt) < Date.parse(createdAt)) {
    issues.add(row, {
      severity: 'blocker',
      code: 'invalid-target-value',
      path: 'updatedAt',
      message:
        'Public Discussions updated timestamp precedes its created timestamp',
    })
  }
}

const targetSectionAnchor = (legacyId: string): string =>
  `legacy-${sha256(legacyId).slice(0, 40)}`

const asJson = (value: unknown): JsonValue => value as JsonValue

type SourceIndexes = ReturnType<typeof createSourceIndexes>

const createSourceIndexes = (
  rows: PublicDiscussionsSourceRecords,
  issues: Issues,
) => {
  const users = uniqueIndex(rows.users, ({ id }) => id, 'UsersUser', issues)
  const usersByEntity = uniqueIndex(
    rows.users,
    ({ entityId }) => entityId,
    'UsersUser.entityId',
    issues,
  )
  const documents = uniqueIndex(
    rows.documents,
    ({ id }) => id,
    'DocumentsDocument',
    issues,
  )
  const documentsByEntity = uniqueIndex(
    rows.documents,
    ({ entityId }) => entityId,
    'DocumentsDocument.entityId',
    issues,
  )
  return {
    abouts: uniqueIndex(rows.abouts, ({ id }) => id, 'About', issues),
    aboutTranslations: uniqueIndex(
      rows.aboutTranslations,
      ({ id }) => id,
      'AboutTranslation',
      issues,
    ),
    acts: uniqueIndex(rows.acts, ({ id }) => id, 'Act', issues),
    categories: uniqueIndex(
      rows.categories,
      ({ id }) => id,
      'Category',
      issues,
    ),
    categoryTranslations: uniqueIndex(
      rows.categoryTranslations,
      ({ id }) => id,
      'CategoryTranslation',
      issues,
    ),
    comments: uniqueIndex(rows.comments, ({ id }) => id, 'Comment', issues),
    consultations: uniqueIndex(
      rows.consultations,
      ({ id }) => id,
      'Consultation',
      issues,
    ),
    documents,
    documentsByEntity,
    addresses: uniqueIndex(
      rows.addresses,
      ({ id }) => id,
      'GeocodingAddress',
      issues,
    ),
    likes: uniqueIndex(rows.likes, ({ id }) => id, 'Like', issues),
    sections: uniqueIndex(rows.sections, ({ id }) => id, 'Section', issues),
    tags: uniqueIndex(rows.tags, ({ id }) => id, 'Tag', issues),
    tagTranslations: uniqueIndex(
      rows.tagTranslations,
      ({ id }) => id,
      'TagTranslation',
      issues,
    ),
    types: uniqueIndex(rows.types, ({ id }) => id, 'Type', issues),
    typeTranslations: uniqueIndex(
      rows.typeTranslations,
      ({ id }) => id,
      'TypeTranslation',
      issues,
    ),
    users,
    usersByEntity,
    inlineAssets: uniqueIndex(
      rows.inlineAssets,
      ({ id }) => id,
      'InlineAsset',
      issues,
    ),
  }
}

const validateRelationGraph = (
  rows: PublicDiscussionsSourceRecords,
  indexes: SourceIndexes,
  issues: Issues,
): void => {
  for (const [name, edges, left, right] of [
    [
      '_AboutTranslation',
      rows.aboutTranslationEdges,
      indexes.abouts,
      indexes.aboutTranslations,
    ],
    ['_ActCategory', rows.actCategoryEdges, indexes.acts, indexes.categories],
    ['_ActComments', rows.actCommentEdges, indexes.acts, indexes.comments],
    ['_ActLikes', rows.actLikeEdges, indexes.acts, indexes.likes],
    ['_ActTags', rows.actTagEdges, indexes.acts, indexes.tags],
    [
      '_ActToConsultation',
      rows.actConsultationEdges,
      indexes.acts,
      indexes.consultations,
    ],
    [
      '_ActToDocumentsDocument',
      rows.actDocumentEdges,
      indexes.acts,
      indexes.documentsByEntity,
    ],
    ['_ActType', rows.actTypeEdges, indexes.acts, indexes.types],
    [
      '_CategoryTranslation',
      rows.categoryTranslationEdges,
      indexes.categories,
      indexes.categoryTranslations,
    ],
    [
      '_CommentToComment',
      rows.commentParentEdges,
      indexes.comments,
      indexes.comments,
    ],
    [
      '_CommentToUsersUser',
      rows.commentUserEdges,
      indexes.usersByEntity,
      indexes.comments,
    ],
    ['_LikeComments', rows.commentLikeEdges, indexes.comments, indexes.likes],
    [
      '_LikeToUsersUser',
      rows.likeUserEdges,
      indexes.usersByEntity,
      indexes.likes,
    ],
    ['_SectionAct', rows.sectionActEdges, indexes.acts, indexes.sections],
    [
      '_SectionComments',
      rows.sectionCommentEdges,
      indexes.comments,
      indexes.sections,
    ],
    ['_SectionLikes', rows.sectionLikeEdges, indexes.likes, indexes.sections],
    [
      '_TagTranslations',
      rows.tagTranslationEdges,
      indexes.tags,
      indexes.tagTranslations,
    ],
    [
      '_TypeTranslation',
      rows.typeTranslationEdges,
      indexes.types,
      indexes.typeTranslations,
    ],
    [
      '_UnitGeoPoint',
      rows.consultationAddressEdges,
      indexes.consultations,
      indexes.addresses,
    ],
  ] as const) {
    validateEdges({ name, edges, left, right, issues })
  }
  const seenTemp = new Set<string>()
  for (const item of rows.actRelatedTemp) {
    const key = `${item.nodeId}\u001f${item.position}`
    if (seenTemp.has(key) || !indexes.acts.has(item.nodeId)) {
      issues.add(identity('Act_related_temp', key), {
        severity: 'blocker',
        code: 'invalid-graph',
        path: 'nodeId',
        message:
          'Public Discussions related_temp row is duplicated or has no owning Act',
      })
    }
    if (!indexes.acts.has(item.value)) {
      issues.add(identity('Act_related_temp', key), {
        severity: 'blocker',
        code: 'invalid-reference',
        path: 'value',
        message:
          'Public Discussions related_temp value does not resolve to a source Act',
      })
    }
    seenTemp.add(key)
  }
}

type TranslationRow = {
  readonly id: string
  readonly lang: string
  readonly createdAt: PublicDiscussionsMysqlDateTime
  readonly updatedAt: PublicDiscussionsMysqlDateTime
}

const selectTranslation = <Row extends TranslationRow>(input: {
  readonly kind: 'about' | 'category' | 'type' | 'tag'
  readonly ownerId: string
  readonly ownerEntityType: string
  readonly edges: readonly Edge[]
  readonly translations: ReadonlyMap<string, Row>
  readonly decisions: PublicDiscussionsTransformDecisions
  readonly usedSelections: Set<string>
  readonly issues: Issues
}): Row | null => {
  const row = identity(input.ownerEntityType, input.ownerId)
  const attached = input.edges.flatMap((edge) => {
    const translation = input.translations.get(edge.b)
    return translation ? [translation] : []
  })
  const normalized = attached.map(({ lang }) => canonicalLanguage(lang))
  if (new Set(normalized).size !== normalized.length) {
    input.issues.add(row, {
      severity: 'blocker',
      code: 'invalid-graph',
      path: 'translations.lang',
      message:
        'Public Discussions translations contain duplicate normalized languages',
    })
  }
  const decisionKey = `${input.kind}:${input.ownerId}`
  const selection = input.decisions.translationSelections.find(
    ({ kind, ownerId }) => kind === input.kind && ownerId === input.ownerId,
  )
  if (!selection) {
    input.issues.add(row, {
      severity: 'blocker',
      code: 'missing-reference-mapping',
      path: 'translations',
      message:
        'Public Discussions owner lacks a reviewed Ukrainian translation selection',
    })
    return attached[0] ?? null
  }
  input.usedSelections.add(decisionKey)
  const selected = attached.find(({ id }) => id === selection.translationId)
  if (
    !selected ||
    !input.decisions.localeAliases.includes(
      canonicalLanguage(selected.lang) as 'uk' | 'uk-ua',
    )
  ) {
    input.issues.add(row, {
      severity: 'blocker',
      code: 'decision-conflict',
      path: 'translations',
      message:
        'Reviewed Public Discussions translation is detached or not an accepted Ukrainian locale',
    })
    return selected ?? attached[0] ?? null
  }
  return selected
}

const referenceFor = (input: {
  readonly legacyId: string | null
  readonly legacyType: string | null
  readonly optional: boolean
  readonly row: SourceIdentity
  readonly path: string
  readonly decisions: PublicDiscussionsTransformDecisions
  readonly usedCommunity: Set<string>
  readonly usedEnterprises: Set<string>
  readonly references: Map<string, PublicDiscussionsReferenceRequirement>
  readonly targetIdFor: TargetIdFor
  readonly issues: Issues
}): PublicDiscussionsReferenceValue | null => {
  if (input.legacyId === null && input.legacyType === null && input.optional) {
    return null
  }
  if (input.legacyId === null || input.legacyType === null) {
    input.issues.add(input.row, {
      severity: 'blocker',
      code: 'invalid-reference',
      path: input.path,
      message:
        'Public Discussions external reference has an incomplete ID/type pair',
    })
    return {
      kind: 'community-structure-unit',
      id: input.targetIdFor(
        targetIdentity('UnresolvedPublicDiscussionReference', input.path),
      ),
    }
  }
  if (input.legacyType === 'CcStructureUnit') {
    const mapping = input.decisions.communityStructureMappings.find(
      ({ legacyId }) => legacyId === input.legacyId,
    )
    if (!mapping) {
      input.issues.add(input.row, {
        severity: 'blocker',
        code: 'missing-reference-mapping',
        path: input.path,
        message:
          'Public Discussions Community Structure reference is unresolved',
      })
      return {
        kind: 'community-structure-unit',
        id: input.targetIdFor(
          targetIdentity('UnresolvedCommunityStructureUnit', input.legacyId),
        ),
      }
    }
    input.usedCommunity.add(mapping.legacyId)
    input.references.set(`community-structure:${mapping.legacyId}`, {
      kind: 'community-structure',
      legacyId: mapping.legacyId,
      targetId: mapping.targetId,
    })
    return { kind: 'community-structure-unit', id: mapping.targetId }
  }
  if (input.legacyType === 'EnterprisesRegistryEnterprise') {
    const mapping = input.decisions.enterpriseMappings.find(
      ({ legacyId }) => legacyId === input.legacyId,
    )
    if (!mapping) {
      input.issues.add(input.row, {
        severity: 'blocker',
        code: 'missing-reference-mapping',
        path: input.path,
        message: 'Public Discussions Enterprise reference is unresolved',
      })
      return {
        kind: 'enterprise',
        id: input.targetIdFor(
          targetIdentity('UnresolvedEnterprise', input.legacyId),
        ),
      }
    }
    input.usedEnterprises.add(mapping.legacyId)
    input.references.set(`enterprise:${mapping.legacyId}`, {
      kind: 'enterprise',
      legacyId: mapping.legacyId,
      targetId: mapping.targetId,
    })
    return { kind: 'enterprise', id: mapping.targetId }
  }
  input.issues.add(input.row, {
    severity: 'blocker',
    code: 'invalid-reference',
    path: input.path,
    message: 'Public Discussions external reference discriminator is unknown',
  })
  return {
    kind: 'community-structure-unit',
    id: input.targetIdFor(
      targetIdentity('UnresolvedPublicDiscussionReference', input.legacyId),
    ),
  }
}

const validateAllTimestamps = (input: {
  readonly records: PublicDiscussionsSourceRecords
  readonly resolve: TimestampResolver
  readonly issues: Issues
}): void => {
  const groups = [
    ['About', input.records.abouts],
    ['AboutTranslation', input.records.aboutTranslations],
    ['Act', input.records.acts],
    ['Category', input.records.categories],
    ['CategoryTranslation', input.records.categoryTranslations],
    ['Comment', input.records.comments],
    ['Consultation', input.records.consultations],
    ['DocumentsDocument', input.records.documents],
    ['GeocodingAddress', input.records.addresses],
    ['Like', input.records.likes],
    ['Section', input.records.sections],
    ['Tag', input.records.tags],
    ['TagTranslation', input.records.tagTranslations],
    ['Type', input.records.types],
    ['TypeTranslation', input.records.typeTranslations],
    ['UsersUser', input.records.users],
  ] as const
  for (const [entityType, rows] of groups) {
    for (const row of rows) {
      const rowIdentity = identity(entityType, row.id)
      const createdAt = input.resolve(
        row.createdAt,
        `${entityType}/${row.id}/createdAt`,
        rowIdentity,
      )
      const updatedAt = input.resolve(
        row.updatedAt,
        `${entityType}/${row.id}/updatedAt`,
        rowIdentity,
      )
      safeTimestampOrder(createdAt, updatedAt, rowIdentity, input.issues)
    }
  }
  for (const act of input.records.acts) {
    const row = identity('Act', act.id)
    if (act.publicationDate) {
      input.resolve(act.publicationDate, `Act/${act.id}/publicationDate`, row)
    }
    if (act.discussionEndDate) {
      input.resolve(
        act.discussionEndDate,
        `Act/${act.id}/discussionEndDate`,
        row,
      )
    }
  }
  for (const consultation of input.records.consultations) {
    if (!consultation.dateTime) continue
    input.resolve(
      consultation.dateTime,
      `Consultation/${consultation.id}/dateTime`,
      identity('Consultation', consultation.id),
    )
  }
}

const actorFor = (input: {
  readonly ownerType: 'Comment' | 'Like'
  readonly ownerId: string
  readonly userTemp: string | null
  readonly edges: readonly Edge[]
  readonly indexes: SourceIndexes
  readonly actorMappings: ReadonlyMap<
    string,
    PublicDiscussionsTransformDecisions['actorMappings'][number]
  >
  readonly references: Map<string, PublicDiscussionsReferenceRequirement>
  readonly targetIdFor: TargetIdFor
  readonly issues: Issues
}): PublicDiscussionsActorValue => {
  const row = identity(input.ownerType, input.ownerId)
  const edge = exactOne(
    input.edges,
    row,
    input.ownerType === 'Comment' ? 'user' : 'actor',
    input.issues,
  )
  const mirror = edge ? input.indexes.usersByEntity.get(edge.a) : undefined
  if (mirror && input.userTemp !== null && input.userTemp !== mirror.id) {
    input.issues.add(row, {
      severity: 'blocker',
      code: 'invalid-reference',
      path: 'user_temp',
      message:
        'Public Discussions user_temp disagrees with the external UsersUser mirror',
    })
  }
  const mapping = mirror ? input.actorMappings.get(mirror.id) : undefined
  if (!mapping || !mirror) {
    input.issues.add(row, {
      severity: 'blocker',
      code: 'missing-reference-mapping',
      path: 'user',
      message:
        'Public Discussions participant does not resolve to a reviewed tenant actor',
    })
    return {
      id: input.targetIdFor(
        targetIdentity('UnresolvedTenantActor', mirror?.id ?? input.ownerId),
      ),
      displayName: 'Unresolved legacy actor',
      logtoSubject: 'unresolved',
      logtoOrganizationId: 'unresolved',
    }
  }
  input.references.set(`actor:${mirror.id}`, {
    kind: 'actor',
    legacyId: mirror.id,
    targetId: mapping.targetActorId,
    logtoSubject: mapping.logtoSubject,
    logtoOrganizationId: mapping.logtoOrganizationId,
    displayName: mapping.displayName,
  })
  return {
    id: mapping.targetActorId,
    displayName: mapping.displayName,
    logtoSubject: mapping.logtoSubject,
    logtoOrganizationId: mapping.logtoOrganizationId,
  }
}

type PlannedLifecycle = {
  readonly lifecycle: 'draft' | 'scheduled' | 'open' | 'closed'
  readonly opensAt: string
  readonly closesAt: string
  readonly archivedAt: null
  readonly closedAt: string | null
  readonly closeReason: string | null
}

const lifecycleAtSnapshotIsValid = (
  lifecycle: PlannedLifecycle['lifecycle'],
  opensAt: string,
  closesAt: string,
  capturedAt: string,
): boolean => {
  const opens = Date.parse(opensAt)
  const closes = Date.parse(closesAt)
  const captured = Date.parse(capturedAt)
  if (![opens, closes, captured].every(Number.isFinite) || closes <= opens) {
    return false
  }
  switch (lifecycle) {
    case 'draft':
      return true
    case 'scheduled':
      return captured < opens
    case 'open':
      return opens <= captured && captured < closes
    case 'closed':
      return captured >= closes
  }
}

const planLifecycle = (input: {
  readonly act: PublicDiscussionsSourceRecords['acts'][number]
  readonly capturedAt: string
  readonly resolveTimestamp: TimestampResolver
  readonly decisions: PublicDiscussionsTransformDecisions
  readonly usedResolutions: Set<string>
  readonly issues: Issues
}): PlannedLifecycle => {
  const row = identity('Act', input.act.id)
  const lifecycleByStatus = {
    DRAFT: 'draft',
    FINAL: 'scheduled',
    ON_DISCUSSION: 'open',
    DISCUSSION_OVER: 'closed',
  } as const
  const opensAt = input.act.publicationDate
    ? input.resolveTimestamp(
        input.act.publicationDate,
        `Act/${input.act.id}/publicationDate`,
        row,
      )
    : null
  const closesAt = input.act.discussionEndDate
    ? input.resolveTimestamp(
        input.act.discussionEndDate,
        `Act/${input.act.id}/discussionEndDate`,
        row,
      )
    : null
  const mappedLifecycle = input.act.status
    ? lifecycleByStatus[input.act.status]
    : null
  const sourceIsValid =
    mappedLifecycle !== null &&
    opensAt !== null &&
    closesAt !== null &&
    lifecycleAtSnapshotIsValid(
      mappedLifecycle,
      opensAt,
      closesAt,
      input.capturedAt,
    )
  if (sourceIsValid && mappedLifecycle && opensAt && closesAt) {
    return {
      lifecycle: mappedLifecycle,
      opensAt,
      closesAt,
      archivedAt: null,
      closedAt: mappedLifecycle === 'closed' ? closesAt : null,
      closeReason: null,
    }
  }
  const resolution = input.decisions.lifecycleResolutions.find(
    ({ actId }) => actId === input.act.id,
  )
  if (
    !resolution ||
    resolution.sourceStatus !== input.act.status ||
    !lifecycleAtSnapshotIsValid(
      resolution.lifecycle,
      resolution.opensAt,
      resolution.closesAt,
      input.capturedAt,
    ) ||
    (resolution.lifecycle === 'closed') !== (resolution.closedAt !== null) ||
    (resolution.closedAt !== null &&
      (Date.parse(resolution.closedAt) < Date.parse(resolution.opensAt) ||
        Date.parse(resolution.closedAt) > Date.parse(input.capturedAt)))
  ) {
    input.issues.add(row, {
      severity: 'blocker',
      code: 'invalid-lifecycle',
      path: 'status',
      message:
        'Public Discussions lifecycle/status/date evidence is not representable without a matching reviewed resolution',
    })
  } else {
    input.usedResolutions.add(input.act.id)
    return {
      lifecycle: resolution.lifecycle,
      opensAt: canonicalUtcTimestamp(resolution.opensAt),
      closesAt: canonicalUtcTimestamp(resolution.closesAt),
      archivedAt: null,
      closedAt:
        resolution.closedAt === null
          ? null
          : canonicalUtcTimestamp(resolution.closedAt),
      closeReason: resolution.closeReason,
    }
  }
  const fallbackOpens =
    opensAt ??
    input.resolveTimestamp(
      input.act.createdAt,
      `Act/${input.act.id}/createdAt`,
      row,
    )
  const parsedFallback = Date.parse(fallbackOpens)
  const fallbackCloses =
    closesAt && Date.parse(closesAt) > parsedFallback
      ? closesAt
      : new Date(parsedFallback + 86_400_000).toISOString()
  return {
    lifecycle: mappedLifecycle ?? 'draft',
    opensAt: fallbackOpens,
    closesAt: fallbackCloses,
    archivedAt: null,
    closedAt: mappedLifecycle === 'closed' ? fallbackCloses : null,
    closeReason: null,
  }
}

export const buildPublicDiscussionsPlan = (input: {
  readonly source: VerifiedPublicDiscussionsSourceExport
  readonly decisions: PublicDiscussionsTransformDecisions
  readonly targetIdFor: TargetIdFor
}): PublicDiscussionsPlan => {
  const source = input.source.source
  const rows = source.records
  const issues = new Issues()
  const indexes = createSourceIndexes(rows, issues)
  validateRelationGraph(rows, indexes, issues)

  const usedTranslationSelections = new Set<string>()
  const usedCommunityMappings = new Set<string>()
  const usedEnterpriseMappings = new Set<string>()
  const usedDocumentMappings = new Set<string>()
  const usedAddressResolutions = new Set<string>()
  const usedRichTextReplacements = new Set<string>()
  const usedTextReplacements = new Set<string>()
  const usedTimestampApprovals = new Set<string>()
  const usedLifecycleResolutions = new Set<string>()
  const usedConsultationResolutions = new Set<string>()

  const resolveTimestamp = createTimestampResolver({
    sourceTimezone: source.manifest.sourceTimezone,
    approvals: input.decisions.ambiguousTimestampApprovals,
    used: usedTimestampApprovals,
    issues,
  })
  validateAllTimestamps({ records: rows, resolve: resolveTimestamp, issues })

  const records: PublicDiscussionsPlanRecord[] = []
  const references = new Map<string, PublicDiscussionsReferenceRequirement>()
  const addEvidence = (
    entityType: string,
    legacyId: string,
    disposition: string,
    evidence: unknown,
  ): void => {
    records.push(
      record(targetIdentity(entityType, legacyId), {
        kind: 'public-discussion-mapping-evidence',
        sourceEntityType: entityType,
        sourceLegacyId: legacyId,
        disposition,
        evidence: asJson(evidence),
      }),
    )
  }

  if (rows.abouts.length !== 1) {
    issues.add(identity('About', 'singleton'), {
      severity: 'blocker',
      code: 'invalid-graph',
      path: 'rows',
      message:
        'Public Discussions target requires exactly one legacy About row',
    })
  }
  if (
    input.decisions.datasetClassification === 'production' &&
    (rows.comments.length > 0 || rows.likes.length > 0) &&
    input.decisions.productionParticipantApproval === null
  ) {
    issues.add(identity('PublicDiscussions', source.manifest.municipalityId), {
      severity: 'blocker',
      code: 'participant-cutover-unapproved',
      path: 'productionParticipantApproval',
      message:
        'Production participant import requires approved retention, identity, notification, and unsafe-content policies',
    })
  }

  const actorMappings = uniqueIndex(
    input.decisions.actorMappings,
    ({ legacyUserId }) => legacyUserId,
    'ActorMapping',
    issues,
  )
  for (const user of rows.users) {
    const mapping = actorMappings.get(user.id)
    if (!mapping) {
      issues.add(identity('UsersUser', user.id), {
        severity: 'blocker',
        code: 'missing-reference-mapping',
        path: 'actorMapping',
        message:
          'Public Discussions UsersUser mirror lacks a reviewed tenant actor mapping',
      })
      continue
    }
    references.set(`actor:${user.id}`, {
      kind: 'actor',
      legacyId: user.id,
      targetId: mapping.targetActorId,
      logtoSubject: mapping.logtoSubject,
      logtoOrganizationId: mapping.logtoOrganizationId,
      displayName: mapping.displayName,
    })
    addEvidence('UsersUser', user.id, 'mapped-to-tenant-actor', {
      targetActorId: mapping.targetActorId,
      entityId: user.entityId,
      createdAt: resolveTimestamp(
        user.createdAt,
        `UsersUser/${user.id}/createdAt`,
        identity('UsersUser', user.id),
      ),
      updatedAt: resolveTimestamp(
        user.updatedAt,
        `UsersUser/${user.id}/updatedAt`,
        identity('UsersUser', user.id),
      ),
    })
  }

  const objectEvidence = new Map<
    string,
    {
      readonly asset: PublicDiscussionsSourceRecords['inlineAssets'][number]
      readonly object: PublicDiscussionsPlannedObject
    }
  >()
  const plannedAssets: PlannedPublicDiscussionsInlineAsset[] = []
  for (const asset of rows.inlineAssets) {
    const objectIdentity = targetIdentity(
      'PublicDiscussionEmbeddedObject',
      asset.sourceObject.objectKey,
    )
    const objectId = input.targetIdFor(objectIdentity)
    const targetObjectKey = `originals/${source.manifest.municipalityId}/public-discussions/${objectId}.${embeddedObjectExtension(asset, issues)}`
    const existing = objectEvidence.get(asset.sourceObject.objectKey)
    if (
      existing &&
      checksumJson(existing.asset.sourceObject as unknown as JsonValue) !==
        checksumJson(asset.sourceObject as unknown as JsonValue)
    ) {
      issues.add(identity('InlineAsset', asset.id), {
        severity: 'blocker',
        code: 'invalid-object-evidence',
        path: 'sourceObject',
        message:
          'Public Discussions source object key has conflicting immutable evidence',
      })
    }
    const plannedObject: PublicDiscussionsPlannedObject = {
      source: {
        storageArea: asset.sourceObject.storageArea,
        objectKey: asset.sourceObject.objectKey,
        byteSize: asset.sourceObject.byteSize,
        sha256: asset.sourceObject.sha256,
        mediaType: asset.sourceObject.mediaType,
      },
      target: {
        municipalityId: source.manifest.municipalityId,
        objectId,
        objectKey: targetObjectKey,
        mediaType: asset.sourceObject.mediaType,
      },
    }
    if (!existing) {
      objectEvidence.set(asset.sourceObject.objectKey, {
        asset,
        object: plannedObject,
      })
      records.push(
        record(objectIdentity, {
          kind: 'public-discussion-stored-object',
          originalName: asset.filename,
          mediaType: asset.sourceObject.mediaType,
          sizeBytes: asset.sourceObject.byteSize,
          sha256: asset.sourceObject.sha256,
          objectKey: targetObjectKey,
          createdAt: canonicalUtcTimestamp(source.manifest.capturedAt),
          readyAt: canonicalUtcTimestamp(source.manifest.capturedAt),
        }),
      )
    }
    plannedAssets.push({ ...asset, targetObjectId: objectId })
  }

  const richText = (richInput: {
    readonly ownerKind: PublicDiscussionsRichTextOwnerKind
    readonly ownerId: string
    readonly entityType: string
    readonly path: string
    readonly sourceHtml: string
  }) => {
    const replacement = input.decisions.richTextReplacements.find(
      ({ ownerKind, ownerId }) =>
        ownerKind === richInput.ownerKind && ownerId === richInput.ownerId,
    )
    if (replacement) {
      usedRichTextReplacements.add(
        `${richInput.ownerKind}:${richInput.ownerId}`,
      )
    }
    const ownerAssets = plannedAssets.filter(
      ({ ownerKind, ownerId }) =>
        ownerKind === richInput.ownerKind && ownerId === richInput.ownerId,
    )
    return convertPublicDiscussionsRichText({
      ...richInput,
      inlineAssets: ownerAssets,
      ...(replacement ? { replacement } : {}),
      addIssue: (issue) =>
        issues.add(identity(richInput.entityType, richInput.ownerId), issue),
    })
  }

  const about = rows.abouts[0]
  if (about) {
    const translation = selectTranslation({
      kind: 'about',
      ownerId: about.id,
      ownerEntityType: 'About',
      edges: edgeIndex(rows.aboutTranslationEdges, 'a').get(about.id) ?? [],
      translations: indexes.aboutTranslations,
      decisions: input.decisions,
      usedSelections: usedTranslationSelections,
      issues,
    })
    const converted = richText({
      ownerKind: 'about',
      ownerId: about.id,
      entityType: 'About',
      path: 'body',
      sourceHtml: translation?.body ?? '',
    })
    const createdAt = resolveTimestamp(
      about.createdAt,
      `About/${about.id}/createdAt`,
      identity('About', about.id),
    )
    const updatedAt = resolveTimestamp(
      about.updatedAt,
      `About/${about.id}/updatedAt`,
      identity('About', about.id),
    )
    records.push(
      record(targetIdentity('PublicDiscussionsSettings', about.id), {
        kind: 'public-discussions-settings',
        about: asJson(converted.document),
        aboutHtml: converted.html,
        sourceHtmlSha256: converted.sourceHtmlSha256,
        revision: 0,
        createdAt,
        updatedAt,
      }),
    )
  }

  const addDictionaryRecords = <
    Row extends PublicDiscussionsSourceRecords[
      | 'categories'
      | 'types'
      | 'tags'][number],
    Translation extends TranslationRow & {
      readonly name?: string
      readonly title?: string
    },
  >(dictionaryInput: {
    readonly sourceKind: 'category' | 'type' | 'tag'
    readonly entityType: 'Category' | 'Type' | 'Tag'
    readonly targetEntityType:
      | 'PublicDiscussionCategory'
      | 'PublicDiscussionType'
      | 'PublicDiscussionTag'
    readonly targetKind:
      | 'public-discussion-category'
      | 'public-discussion-type'
      | 'public-discussion-tag'
    readonly dictionaries: readonly Row[]
    readonly translations: ReadonlyMap<string, Translation>
    readonly edges: readonly Edge[]
  }): void => {
    const byOwner = edgeIndex(dictionaryInput.edges, 'a')
    for (const dictionary of dictionaryInput.dictionaries) {
      const row = identity(dictionaryInput.entityType, dictionary.id)
      const translation = selectTranslation({
        kind: dictionaryInput.sourceKind,
        ownerId: dictionary.id,
        ownerEntityType: dictionaryInput.entityType,
        edges: byOwner.get(dictionary.id) ?? [],
        translations: dictionaryInput.translations,
        decisions: input.decisions,
        usedSelections: usedTranslationSelections,
        issues,
      })
      const sourceName = translation
        ? 'name' in translation
          ? (translation.name ?? '')
          : (translation.title ?? '')
        : null
      const name =
        exactText({
          value: sourceName,
          maximum: 200,
          row,
          path: 'name',
          replacementKind: 'dictionary-name',
          replacements: input.decisions.textReplacements,
          used: usedTextReplacements,
          issues,
          required: true,
        }) ?? ''
      records.push(
        record(
          targetIdentity(dictionaryInput.targetEntityType, dictionary.id),
          {
            kind: dictionaryInput.targetKind,
            name,
            color: colorValue(dictionary.color, row, issues),
            isActive: dictionary.display === 'ACTIVE',
            revision: 0,
            createdAt: resolveTimestamp(
              dictionary.createdAt,
              `${dictionaryInput.entityType}/${dictionary.id}/createdAt`,
              row,
            ),
            updatedAt: resolveTimestamp(
              dictionary.updatedAt,
              `${dictionaryInput.entityType}/${dictionary.id}/updatedAt`,
              row,
            ),
          },
        ),
      )
    }
  }

  addDictionaryRecords({
    sourceKind: 'category',
    entityType: 'Category',
    targetEntityType: 'PublicDiscussionCategory',
    targetKind: 'public-discussion-category',
    dictionaries: rows.categories,
    translations: indexes.categoryTranslations,
    edges: rows.categoryTranslationEdges,
  })
  addDictionaryRecords({
    sourceKind: 'type',
    entityType: 'Type',
    targetEntityType: 'PublicDiscussionType',
    targetKind: 'public-discussion-type',
    dictionaries: rows.types,
    translations: indexes.typeTranslations,
    edges: rows.typeTranslationEdges,
  })
  addDictionaryRecords({
    sourceKind: 'tag',
    entityType: 'Tag',
    targetEntityType: 'PublicDiscussionTag',
    targetKind: 'public-discussion-tag',
    dictionaries: rows.tags,
    translations: indexes.tagTranslations,
    edges: rows.tagTranslationEdges,
  })

  const actCategoryByAct = edgeIndex(rows.actCategoryEdges, 'a')
  const actTypeByAct = edgeIndex(rows.actTypeEdges, 'a')
  const actTagsByAct = edgeIndex(rows.actTagEdges, 'a')
  const actDocumentsByAct = edgeIndex(rows.actDocumentEdges, 'a')
  const sectionsByAct = edgeIndex(rows.sectionActEdges, 'a')
  const sectionTargetIds = new Map<string, string>()

  for (const act of rows.acts) {
    const row = identity('Act', act.id)
    const targetActId = input.targetIdFor(
      targetIdentity('PublicDiscussionAct', act.id),
    )
    const categoryEdge = exactOne(
      actCategoryByAct.get(act.id) ?? [],
      row,
      'category',
      issues,
    )
    const typeEdge = exactOne(
      actTypeByAct.get(act.id) ?? [],
      row,
      'type',
      issues,
    )
    const categoryId = input.targetIdFor(
      targetIdentity(
        'PublicDiscussionCategory',
        categoryEdge?.b ?? `unresolved:${act.id}`,
      ),
    )
    const typeId = input.targetIdFor(
      targetIdentity(
        'PublicDiscussionType',
        typeEdge?.b ?? `unresolved:${act.id}`,
      ),
    )
    const title =
      exactText({
        value: act.title,
        maximum: 200,
        row,
        path: 'title',
        replacementKind: 'act-title',
        replacements: input.decisions.textReplacements,
        used: usedTextReplacements,
        issues,
        required: true,
      }) ?? ''
    const intro = richText({
      ownerKind: 'act-intro',
      ownerId: act.id,
      entityType: 'Act',
      path: 'intro',
      sourceHtml: act.intro ?? '',
    })
    const lifecycle = planLifecycle({
      act,
      capturedAt: source.manifest.capturedAt,
      resolveTimestamp,
      decisions: input.decisions,
      usedResolutions: usedLifecycleResolutions,
      issues,
    })
    const author = referenceFor({
      legacyId: act.authorId,
      legacyType: act.authorType,
      optional: false,
      row,
      path: 'author',
      decisions: input.decisions,
      usedCommunity: usedCommunityMappings,
      usedEnterprises: usedEnterpriseMappings,
      references,
      targetIdFor: input.targetIdFor,
      issues,
    })
    const initiator = referenceFor({
      legacyId: act.initiatorId,
      legacyType: act.initiatorType,
      optional: false,
      row,
      path: 'initiator',
      decisions: input.decisions,
      usedCommunity: usedCommunityMappings,
      usedEnterprises: usedEnterpriseMappings,
      references,
      targetIdFor: input.targetIdFor,
      issues,
    })
    const createdAt = resolveTimestamp(
      act.createdAt,
      `Act/${act.id}/createdAt`,
      row,
    )
    const updatedAt = resolveTimestamp(
      act.updatedAt,
      `Act/${act.id}/updatedAt`,
      row,
    )
    records.push(
      record(targetIdentity('PublicDiscussionAct', act.id), {
        kind: 'public-discussion-act',
        legacyId: act.id,
        title,
        lifecycle: lifecycle.lifecycle,
        visibility: act.display === 'ACTIVE' ? 'public' : 'hidden',
        intro: asJson(intro.document),
        introHtml: intro.html,
        sourceHtmlSha256: intro.sourceHtmlSha256,
        categoryId,
        typeId,
        author: author ?? {
          kind: 'community-structure-unit',
          id: input.targetIdFor(targetIdentity('UnresolvedActAuthor', act.id)),
        },
        initiator: initiator ?? {
          kind: 'community-structure-unit',
          id: input.targetIdFor(
            targetIdentity('UnresolvedActInitiator', act.id),
          ),
        },
        opensAt: lifecycle.opensAt,
        closesAt: lifecycle.closesAt,
        revision: 0,
        createdAt,
        updatedAt,
        archivedAt: lifecycle.archivedAt,
        closedAt: lifecycle.closedAt,
        closeReason: lifecycle.closeReason,
      }),
    )

    const tagEdges = [...(actTagsByAct.get(act.id) ?? [])].sort((left, right) =>
      left.b.localeCompare(right.b),
    )
    for (const edge of tagEdges) {
      records.push(
        record(relationIdentity('_ActTags', edge.a, edge.b), {
          kind: 'public-discussion-act-tag',
          actId: targetActId,
          tagId: input.targetIdFor(
            targetIdentity('PublicDiscussionTag', edge.b),
          ),
        }),
      )
    }

    const documentEdges = [...(actDocumentsByAct.get(act.id) ?? [])].sort(
      (left, right) => left.b.localeCompare(right.b),
    )
    for (const [position, edge] of documentEdges.entries()) {
      const mirror = indexes.documentsByEntity.get(edge.b)
      const mapping = mirror
        ? input.decisions.documentMappings.find(
            ({ legacyId }) => legacyId === mirror.id,
          )
        : undefined
      if (!mapping || !mirror) {
        issues.add(row, {
          severity: 'blocker',
          code: 'missing-reference-mapping',
          path: `documents/${edge.b}`,
          message:
            'Public Discussions related Document mirror or owning-feature mapping is unresolved',
        })
      } else {
        usedDocumentMappings.add(mapping.legacyId)
        references.set(`document:${mapping.legacyId}`, {
          kind: 'document',
          legacyId: mapping.legacyId,
          targetId: mapping.targetId,
        })
      }
      records.push(
        record(relationIdentity('_ActToDocumentsDocument', edge.a, edge.b), {
          kind: 'public-discussion-act-document',
          actId: targetActId,
          documentId:
            mapping?.targetId ??
            input.targetIdFor(
              targetIdentity('UnresolvedDocument', mirror?.id ?? edge.b),
            ),
          position,
        }),
      )
    }

    const sectionEdges = [...(sectionsByAct.get(act.id) ?? [])]
    if (sectionEdges.length === 0) {
      issues.add(row, {
        severity: 'blocker',
        code: 'target-model-gap',
        path: 'sections',
        message:
          'Public Discussions act has no section but the target write contract requires at least one',
      })
    }
    sectionEdges.sort((left, right) => {
      const leftSection = indexes.sections.get(left.b)
      const rightSection = indexes.sections.get(right.b)
      return (
        (leftSection?.sort ?? Number.MAX_SAFE_INTEGER) -
          (rightSection?.sort ?? Number.MAX_SAFE_INTEGER) ||
        left.b.localeCompare(right.b)
      )
    })
    const seenAnchors = new Set<string>()
    for (const [position, edge] of sectionEdges.entries()) {
      const section = indexes.sections.get(edge.b)
      if (!section) continue
      const sectionRow = identity('Section', section.id)
      const sectionTargetId = input.targetIdFor(
        targetIdentity('PublicDiscussionSection', section.id),
      )
      sectionTargetIds.set(section.id, sectionTargetId)
      const anchorKey = targetSectionAnchor(section.id)
      if (seenAnchors.has(anchorKey)) {
        issues.add(sectionRow, {
          severity: 'blocker',
          code: 'duplicate-target-value',
          path: 'anchorKey',
          message:
            'Public Discussions deterministic section anchors collide within one act',
        })
      }
      seenAnchors.add(anchorKey)
      const content = richText({
        ownerKind: 'section',
        ownerId: section.id,
        entityType: 'Section',
        path: 'content',
        sourceHtml: section.content ?? '',
      })
      records.push(
        record(targetIdentity('PublicDiscussionSection', section.id), {
          kind: 'public-discussion-section',
          actId: targetActId,
          anchorKey,
          title: exactText({
            value: section.title,
            maximum: 300,
            row: sectionRow,
            path: 'title',
            replacementKind: 'section-title',
            replacements: input.decisions.textReplacements,
            used: usedTextReplacements,
            issues,
            required: false,
          }),
          content: asJson(content.document),
          contentHtml: content.html,
          sourceHtmlSha256: content.sourceHtmlSha256,
          position,
        }),
      )
      addEvidence('SectionSourceMetadata', section.id, 'retained-as-evidence', {
        createdAt: resolveTimestamp(
          section.createdAt,
          `Section/${section.id}/createdAt`,
          sectionRow,
        ),
        updatedAt: resolveTimestamp(
          section.updatedAt,
          `Section/${section.id}/updatedAt`,
          sectionRow,
        ),
        sourceSort: section.sort,
      })
    }
  }

  const sectionOwnerEdges = edgeIndex(rows.sectionActEdges, 'b')
  for (const section of rows.sections) {
    exactOne(
      sectionOwnerEdges.get(section.id) ?? [],
      identity('Section', section.id),
      'act',
      issues,
    )
  }

  type CommentTarget = {
    readonly kind: 'act' | 'section'
    readonly sourceId: string
    readonly targetId: string
  }
  const commentTargets = new Map<string, CommentTarget>()
  const actCommentsByComment = edgeIndex(rows.actCommentEdges, 'b')
  const sectionCommentsByComment = edgeIndex(rows.sectionCommentEdges, 'a')
  for (const comment of rows.comments) {
    const row = identity('Comment', comment.id)
    const actEdges = actCommentsByComment.get(comment.id) ?? []
    const sectionEdges = sectionCommentsByComment.get(comment.id) ?? []
    if (actEdges.length + sectionEdges.length !== 1) {
      issues.add(row, {
        severity: 'blocker',
        code: 'invalid-graph',
        path: 'target',
        message:
          'Public Discussions comment must target exactly one Act or Section',
      })
    }
    if (actEdges[0]) {
      commentTargets.set(comment.id, {
        kind: 'act',
        sourceId: actEdges[0].a,
        targetId: input.targetIdFor(
          targetIdentity('PublicDiscussionAct', actEdges[0].a),
        ),
      })
    } else if (sectionEdges[0]) {
      commentTargets.set(comment.id, {
        kind: 'section',
        sourceId: sectionEdges[0].b,
        targetId:
          sectionTargetIds.get(sectionEdges[0].b) ??
          input.targetIdFor(
            targetIdentity('PublicDiscussionSection', sectionEdges[0].b),
          ),
      })
    }
  }

  const commentParentsByChild = edgeIndex(rows.commentParentEdges, 'a')
  const commentUsersByComment = edgeIndex(rows.commentUserEdges, 'b')
  for (const comment of rows.comments) {
    const row = identity('Comment', comment.id)
    const parentEdges = commentParentsByChild.get(comment.id) ?? []
    if (parentEdges.length > 1) {
      issues.add(row, {
        severity: 'blocker',
        code: 'invalid-graph',
        path: 'parent',
        message: 'Public Discussions comment has more than one parent relation',
      })
    }
    const parentSourceId = parentEdges[0]?.b ?? null
    if (parentSourceId) {
      const parentParents = commentParentsByChild.get(parentSourceId) ?? []
      const target = commentTargets.get(comment.id)
      const parentTarget = commentTargets.get(parentSourceId)
      if (
        parentParents.length > 0 ||
        !target ||
        !parentTarget ||
        target.kind !== parentTarget.kind ||
        target.sourceId !== parentTarget.sourceId
      ) {
        issues.add(row, {
          severity: 'blocker',
          code: 'invalid-graph',
          path: 'parent',
          message:
            'Public Discussions reply exceeds one level or targets a different Act/Section than its parent',
        })
      }
    }
    const actor = actorFor({
      ownerType: 'Comment',
      ownerId: comment.id,
      userTemp: comment.userTemp,
      edges: commentUsersByComment.get(comment.id) ?? [],
      indexes,
      actorMappings,
      references,
      targetIdFor: input.targetIdFor,
      issues,
    })
    const target = commentTargets.get(comment.id)
    if (comment.display === null) {
      issues.add(row, {
        severity: 'blocker',
        code: 'invalid-target-value',
        path: 'display',
        message:
          'Public Discussions comment visibility is null and cannot be inferred',
      })
    }
    records.push(
      record(targetIdentity('PublicDiscussionComment', comment.id), {
        kind: 'public-discussion-comment',
        target: target
          ? { kind: target.kind, id: target.targetId }
          : {
              kind: 'act',
              id: input.targetIdFor(
                targetIdentity('UnresolvedCommentTarget', comment.id),
              ),
            },
        parentId: parentSourceId
          ? input.targetIdFor(
              targetIdentity('PublicDiscussionComment', parentSourceId),
            )
          : null,
        actor,
        message:
          exactText({
            value: comment.message,
            maximum: 5_000,
            row,
            path: 'message',
            replacementKind: 'comment-message',
            replacements: input.decisions.textReplacements,
            used: usedTextReplacements,
            issues,
            required: true,
          }) ?? '',
        moderation: comment.display === 'ACTIVE' ? 'visible' : 'hidden',
        createdAt: resolveTimestamp(
          comment.createdAt,
          `Comment/${comment.id}/createdAt`,
          row,
        ),
        updatedAt: resolveTimestamp(
          comment.updatedAt,
          `Comment/${comment.id}/updatedAt`,
          row,
        ),
      }),
    )
  }

  type ReactionTarget = {
    readonly kind: 'act' | 'section' | 'comment'
    readonly sourceId: string
    readonly targetId: string
  }
  const reactionTargets = new Map<string, ReactionTarget>()
  const actLikesByLike = edgeIndex(rows.actLikeEdges, 'b')
  const sectionLikesByLike = edgeIndex(rows.sectionLikeEdges, 'a')
  const commentLikesByLike = edgeIndex(rows.commentLikeEdges, 'b')
  const likeUsersByLike = edgeIndex(rows.likeUserEdges, 'b')
  const reactionKeys = new Set<string>()
  for (const like of rows.likes) {
    const row = identity('Like', like.id)
    const candidates: ReactionTarget[] = [
      ...(actLikesByLike.get(like.id) ?? []).map((edge) => ({
        kind: 'act' as const,
        sourceId: edge.a,
        targetId: input.targetIdFor(
          targetIdentity('PublicDiscussionAct', edge.a),
        ),
      })),
      ...(sectionLikesByLike.get(like.id) ?? []).map((edge) => ({
        kind: 'section' as const,
        sourceId: edge.b,
        targetId: input.targetIdFor(
          targetIdentity('PublicDiscussionSection', edge.b),
        ),
      })),
      ...(commentLikesByLike.get(like.id) ?? []).map((edge) => ({
        kind: 'comment' as const,
        sourceId: edge.a,
        targetId: input.targetIdFor(
          targetIdentity('PublicDiscussionComment', edge.a),
        ),
      })),
    ]
    if (candidates.length !== 1) {
      issues.add(row, {
        severity: 'blocker',
        code: 'invalid-graph',
        path: 'target',
        message:
          'Public Discussions reaction must target exactly one Act, Section, or Comment',
      })
    }
    const target = candidates[0]
    if (target) reactionTargets.set(like.id, target)
    const actor = actorFor({
      ownerType: 'Like',
      ownerId: like.id,
      userTemp: like.userTemp,
      edges: likeUsersByLike.get(like.id) ?? [],
      indexes,
      actorMappings,
      references,
      targetIdFor: input.targetIdFor,
      issues,
    })
    const duplicateKey = target
      ? `${target.kind}:${target.sourceId}:${actor.id}`
      : `unresolved:${like.id}:${actor.id}`
    if (reactionKeys.has(duplicateKey)) {
      issues.add(row, {
        severity: 'blocker',
        code: 'duplicate-target-value',
        path: 'actor',
        message:
          'Public Discussions contains duplicate reactions by one actor on one target',
      })
    }
    reactionKeys.add(duplicateKey)
    const kind =
      target?.kind === 'section'
        ? ('public-discussion-section-reaction' as const)
        : target?.kind === 'comment'
          ? ('public-discussion-comment-reaction' as const)
          : ('public-discussion-act-reaction' as const)
    records.push(
      record(targetIdentity('PublicDiscussionReaction', like.id), {
        kind,
        targetId:
          target?.targetId ??
          input.targetIdFor(
            targetIdentity('UnresolvedReactionTarget', like.id),
          ),
        actor,
        reaction: like.type === 'LIKE' ? 'like' : 'dislike',
        createdAt: resolveTimestamp(
          like.createdAt,
          `Like/${like.id}/createdAt`,
          row,
        ),
        updatedAt: resolveTimestamp(
          like.updatedAt,
          `Like/${like.id}/updatedAt`,
          row,
        ),
      }),
    )
  }

  const reactionsFor = (
    kind: ReactionTarget['kind'],
    sourceId: string,
  ): readonly PublicDiscussionsSourceRecords['likes'][number][] =>
    rows.likes.filter((like) => {
      const target = reactionTargets.get(like.id)
      return target?.kind === kind && target.sourceId === sourceId
    })
  const commentsFor = (
    kind: CommentTarget['kind'],
    sourceId: string,
  ): readonly PublicDiscussionsSourceRecords['comments'][number][] =>
    rows.comments.filter((comment) => {
      const target = commentTargets.get(comment.id)
      return target?.kind === kind && target.sourceId === sourceId
    })
  const assertCounter = (
    actual: number,
    stored: number | null,
    row: SourceIdentity,
    path: string,
  ): void => {
    if (stored !== actual) {
      issues.add(row, {
        severity: 'blocker',
        code: 'counter-mismatch',
        path,
        message:
          'Public Discussions stored participation counter disagrees with relation rows',
      })
    }
  }
  for (const comment of rows.comments) {
    const reactions = reactionsFor('comment', comment.id)
    assertCounter(
      reactions.filter(({ type }) => type === 'LIKE').length,
      comment.totalLikesCount,
      identity('Comment', comment.id),
      'totalLikesCount',
    )
    assertCounter(
      reactions.filter(({ type }) => type === 'DISLIKE').length,
      comment.totalDislikesCount,
      identity('Comment', comment.id),
      'totalDislikesCount',
    )
  }
  for (const section of rows.sections) {
    const reactions = reactionsFor('section', section.id)
    assertCounter(
      commentsFor('section', section.id).length,
      section.totalCommentsCount,
      identity('Section', section.id),
      'totalCommentsCount',
    )
    assertCounter(
      reactions.filter(({ type }) => type === 'LIKE').length,
      section.totalLikesCount,
      identity('Section', section.id),
      'totalLikesCount',
    )
    assertCounter(
      reactions.filter(({ type }) => type === 'DISLIKE').length,
      section.totalDislikesCount,
      identity('Section', section.id),
      'totalDislikesCount',
    )
  }
  for (const act of rows.acts) {
    const directComments = commentsFor('act', act.id)
    const childSectionIds = (sectionsByAct.get(act.id) ?? []).map(({ b }) => b)
    const sectionComments = childSectionIds.flatMap((sectionId) =>
      commentsFor('section', sectionId),
    )
    const directReactions = reactionsFor('act', act.id)
    const sectionReactions = childSectionIds.flatMap((sectionId) =>
      reactionsFor('section', sectionId),
    )
    const combinedReactions = [...directReactions, ...sectionReactions]
    const row = identity('Act', act.id)
    assertCounter(
      directComments.length,
      act.selfCommentsCount,
      row,
      'selfCommentsCount',
    )
    assertCounter(
      directComments.length + sectionComments.length,
      act.totalCommentsCount,
      row,
      'totalCommentsCount',
    )
    assertCounter(
      combinedReactions.filter(({ type }) => type === 'LIKE').length,
      act.totalLikesCount,
      row,
      'totalLikesCount',
    )
    assertCounter(
      combinedReactions.filter(({ type }) => type === 'DISLIKE').length,
      act.totalDislikesCount,
      row,
      'totalDislikesCount',
    )
  }

  const consultationAddressesByConsultation = edgeIndex(
    rows.consultationAddressEdges,
    'a',
  )
  const consultationOwnersByAddress = edgeIndex(
    rows.consultationAddressEdges,
    'b',
  )
  for (const address of rows.addresses) {
    exactOne(
      consultationOwnersByAddress.get(address.id) ?? [],
      identity('GeocodingAddress', address.id),
      'consultation',
      issues,
    )
  }
  const consultationActsByConsultation = edgeIndex(
    rows.actConsultationEdges,
    'b',
  )
  const consultationTargetIds = new Map<string, string>()
  for (const consultation of rows.consultations) {
    const row = identity('Consultation', consultation.id)
    const targetConsultationId = input.targetIdFor(
      targetIdentity('PublicDiscussionConsultation', consultation.id),
    )
    consultationTargetIds.set(consultation.id, targetConsultationId)
    const description = richText({
      ownerKind: 'consultation',
      ownerId: consultation.id,
      entityType: 'Consultation',
      path: 'description',
      sourceHtml: consultation.description,
    })
    let startsAt: string
    if (consultation.dateTime) {
      startsAt = resolveTimestamp(
        consultation.dateTime,
        `Consultation/${consultation.id}/dateTime`,
        row,
      )
    } else {
      const resolution = input.decisions.consultationStartResolutions.find(
        ({ consultationId }) => consultationId === consultation.id,
      )
      if (!resolution) {
        issues.add(row, {
          severity: 'blocker',
          code: 'invalid-lifecycle',
          path: 'dateTime',
          message:
            'Public Discussions consultation lacks a start timestamp and reviewed resolution',
        })
        startsAt = resolveTimestamp(
          consultation.createdAt,
          `Consultation/${consultation.id}/createdAt`,
          row,
        )
      } else {
        usedConsultationResolutions.add(consultation.id)
        startsAt = canonicalUtcTimestamp(resolution.startsAt)
      }
    }
    const derivedStatus =
      Date.parse(startsAt) > Date.parse(source.manifest.capturedAt)
        ? 'COMING_UP'
        : 'PAST'
    if (derivedStatus !== consultation.status) {
      issues.add(row, {
        severity: 'warning',
        code: 'invalid-lifecycle',
        path: 'status',
        message:
          'Legacy consultation status disagrees with its exact timestamp and is retained as anomaly evidence',
      })
    }
    const addressEdge = exactOne(
      consultationAddressesByConsultation.get(consultation.id) ?? [],
      row,
      'address',
      issues,
    )
    const sourceAddress = addressEdge
      ? indexes.addresses.get(addressEdge.b)
      : undefined
    const addressResolution = sourceAddress
      ? input.decisions.addressResolutions.find(
          ({ addressId }) => addressId === sourceAddress.id,
        )
      : undefined
    if (
      !sourceAddress ||
      !addressResolution ||
      addressResolution.sourceAddressSha256 !==
        checksumJson(sourceAddress as unknown as JsonValue)
    ) {
      issues.add(row, {
        severity: 'blocker',
        code: addressResolution ? 'decision-conflict' : 'invalid-address',
        path: 'address',
        message: addressResolution
          ? 'Reviewed Public Discussions address does not match immutable source evidence'
          : 'Public Discussions consultation address lacks a reviewed manual normalization',
      })
    } else {
      usedAddressResolutions.add(addressResolution.addressId)
    }
    const address =
      addressResolution?.address ??
      ({
        displayLabel: 'Невизначена адреса',
        country: null,
        countryCode: null,
        region: null,
        district: null,
        locality: 'Невизначено',
        street: 'Невизначено',
        building: '—',
        apartment: null,
        postcode: null,
        provider: 'manual',
        providerPlaceId: null,
        latitude: null,
        longitude: null,
      } as const)
    if (!publicDiscussionAddressSchema.safeParse(address).success) {
      issues.add(row, {
        severity: 'blocker',
        code: 'invalid-address',
        path: 'address',
        message:
          'Reviewed Public Discussions address does not fit the target contract',
      })
    }
    const initiator = referenceFor({
      legacyId: consultation.initiatorId,
      legacyType: consultation.initiatorType,
      optional: true,
      row,
      path: 'initiator',
      decisions: input.decisions,
      usedCommunity: usedCommunityMappings,
      usedEnterprises: usedEnterpriseMappings,
      references,
      targetIdFor: input.targetIdFor,
      issues,
    })
    records.push(
      record(targetIdentity('PublicDiscussionConsultation', consultation.id), {
        kind: 'public-discussion-consultation',
        legacyId: consultation.id,
        title:
          exactText({
            value: consultation.title,
            maximum: 200,
            row,
            path: 'title',
            replacementKind: 'consultation-title',
            replacements: input.decisions.textReplacements,
            used: usedTextReplacements,
            issues,
            required: true,
          }) ?? '',
        description: asJson(description.document),
        descriptionHtml: description.html,
        sourceHtmlSha256: description.sourceHtmlSha256,
        startsAt,
        visibility: consultation.display === 'ACTIVE' ? 'public' : 'hidden',
        initiator,
        address,
        addressNote: exactText({
          value: consultation.addressInfo,
          maximum: 200,
          row,
          path: 'addressInfo',
          replacementKind: 'address-note',
          replacements: input.decisions.textReplacements,
          used: usedTextReplacements,
          issues,
          required: false,
        }),
        revision: 0,
        createdAt: resolveTimestamp(
          consultation.createdAt,
          `Consultation/${consultation.id}/createdAt`,
          row,
        ),
        updatedAt: resolveTimestamp(
          consultation.updatedAt,
          `Consultation/${consultation.id}/updatedAt`,
          row,
        ),
        archivedAt: null,
      }),
    )
    const actEdges = [
      ...(consultationActsByConsultation.get(consultation.id) ?? []),
    ].sort((left, right) => left.a.localeCompare(right.a))
    for (const [position, edge] of actEdges.entries()) {
      records.push(
        record(relationIdentity('_ActToConsultation', edge.a, edge.b), {
          kind: 'public-discussion-consultation-act',
          consultationId: targetConsultationId,
          actId: input.targetIdFor(
            targetIdentity('PublicDiscussionAct', edge.a),
          ),
          position,
        }),
      )
    }
    addEvidence(
      'ConsultationStatusEvidence',
      consultation.id,
      'target-status-derived-from-start-time',
      { sourceStatus: consultation.status, derivedStatus, startsAt },
    )
  }

  const aboutId = about?.id ?? null
  for (const asset of plannedAssets) {
    let ownerId: string | null = null
    switch (asset.ownerKind) {
      case 'about':
        if (asset.ownerId === aboutId) ownerId = 'default'
        break
      case 'act-intro':
        if (indexes.acts.has(asset.ownerId)) {
          ownerId = input.targetIdFor(
            targetIdentity('PublicDiscussionAct', asset.ownerId),
          )
        }
        break
      case 'section':
        ownerId = sectionTargetIds.get(asset.ownerId) ?? null
        break
      case 'consultation':
        ownerId = consultationTargetIds.get(asset.ownerId) ?? null
        break
    }
    if (!ownerId) {
      issues.add(identity('InlineAsset', asset.id), {
        severity: 'blocker',
        code: 'invalid-object-evidence',
        path: 'owner',
        message: 'Public Discussions inline asset has no valid rich-text owner',
      })
      ownerId = input.targetIdFor(
        targetIdentity('UnresolvedRichTextOwner', asset.id),
      )
    }
    records.push(
      record(targetIdentity('PublicDiscussionContentObject', asset.id), {
        kind: 'public-discussion-content-object',
        ownerKind: asset.ownerKind,
        ownerId,
        objectId: asset.targetObjectId,
        position: asset.bodyImageIndex,
      }),
    )
  }

  const selectedTranslationIds = new Set(
    input.decisions.translationSelections.map(
      ({ translationId }) => translationId,
    ),
  )
  for (const [entityType, translations] of [
    ['AboutTranslation', rows.aboutTranslations],
    ['CategoryTranslation', rows.categoryTranslations],
    ['TypeTranslation', rows.typeTranslations],
    ['TagTranslation', rows.tagTranslations],
  ] as const) {
    for (const translation of translations) {
      addEvidence(
        entityType,
        translation.id,
        selectedTranslationIds.has(translation.id)
          ? 'selected-ukrainian-translation'
          : 'non-selected-translation-retained-as-evidence',
        {
          language: translation.lang,
          sourceContentSha256: sha256(
            'body' in translation
              ? translation.body
              : 'name' in translation
                ? translation.name
                : translation.title,
          ),
          createdAt: resolveTimestamp(
            translation.createdAt,
            `${entityType}/${translation.id}/createdAt`,
            identity(entityType, translation.id),
          ),
          updatedAt: resolveTimestamp(
            translation.updatedAt,
            `${entityType}/${translation.id}/updatedAt`,
            identity(entityType, translation.id),
          ),
        },
      )
    }
  }

  for (const document of rows.documents) {
    const mapping = input.decisions.documentMappings.find(
      ({ legacyId }) => legacyId === document.id,
    )
    addEvidence(
      'DocumentsDocument',
      document.id,
      mapping ? 'mapped-to-owning-feature-document' : 'unused-mirror-evidence',
      {
        entityId: document.entityId,
        targetId: mapping?.targetId ?? null,
        createdAt: resolveTimestamp(
          document.createdAt,
          `DocumentsDocument/${document.id}/createdAt`,
          identity('DocumentsDocument', document.id),
        ),
        updatedAt: resolveTimestamp(
          document.updatedAt,
          `DocumentsDocument/${document.id}/updatedAt`,
          identity('DocumentsDocument', document.id),
        ),
      },
    )
  }
  for (const address of rows.addresses) {
    const resolution = input.decisions.addressResolutions.find(
      ({ addressId }) => addressId === address.id,
    )
    addEvidence(
      'GeocodingAddress',
      address.id,
      'normalized-as-manual-address',
      {
        sourceChecksum: checksumJson(address as unknown as JsonValue),
        targetAddress: resolution?.address ?? null,
      },
    )
  }
  for (const related of rows.actRelatedTemp) {
    addEvidence(
      'Act_related_temp',
      JSON.stringify([related.nodeId, related.position]),
      'resolved-act-identities-retained-as-evidence',
      {
        sourceActId: related.nodeId,
        relatedSourceActId: related.value,
        targetActId: input.targetIdFor(
          targetIdentity('PublicDiscussionAct', related.nodeId),
        ),
        relatedTargetActId: input.targetIdFor(
          targetIdentity('PublicDiscussionAct', related.value),
        ),
        position: related.position,
      },
    )
  }

  const evidenceRelations = [
    ['_AboutTranslation', rows.aboutTranslationEdges],
    ['_ActCategory', rows.actCategoryEdges],
    ['_ActComments', rows.actCommentEdges],
    ['_ActLikes', rows.actLikeEdges],
    ['_ActType', rows.actTypeEdges],
    ['_CategoryTranslation', rows.categoryTranslationEdges],
    ['_CommentToComment', rows.commentParentEdges],
    ['_CommentToUsersUser', rows.commentUserEdges],
    ['_LikeComments', rows.commentLikeEdges],
    ['_LikeToUsersUser', rows.likeUserEdges],
    ['_SectionAct', rows.sectionActEdges],
    ['_SectionComments', rows.sectionCommentEdges],
    ['_SectionLikes', rows.sectionLikeEdges],
    ['_TagTranslations', rows.tagTranslationEdges],
    ['_TypeTranslation', rows.typeTranslationEdges],
    ['_UnitGeoPoint', rows.consultationAddressEdges],
  ] as const
  for (const [entityType, edges] of evidenceRelations) {
    for (const edge of edges) {
      addEvidence(
        entityType,
        JSON.stringify([edge.a, edge.b]),
        'relation-incorporated-into-target-aggregate',
        edge,
      )
    }
  }

  const reportUnused = (
    entityType: string,
    legacyId: string,
    path: string,
  ): void =>
    issues.add(identity(entityType, legacyId), {
      severity: 'blocker',
      code: 'unused-decision',
      path,
      message:
        'Reviewed Public Discussions decision does not apply to this immutable source graph',
    })
  for (const selection of input.decisions.translationSelections) {
    const key = `${selection.kind}:${selection.ownerId}`
    if (!usedTranslationSelections.has(key)) {
      reportUnused('TranslationSelection', key, 'translationSelections')
    }
  }
  for (const mapping of input.decisions.actorMappings) {
    if (!indexes.users.has(mapping.legacyUserId)) {
      reportUnused('ActorMapping', mapping.legacyUserId, 'actorMappings')
    }
  }
  for (const mapping of input.decisions.communityStructureMappings) {
    if (!usedCommunityMappings.has(mapping.legacyId)) {
      reportUnused(
        'CommunityStructureMapping',
        mapping.legacyId,
        'communityStructureMappings',
      )
    }
  }
  for (const mapping of input.decisions.enterpriseMappings) {
    if (!usedEnterpriseMappings.has(mapping.legacyId)) {
      reportUnused('EnterpriseMapping', mapping.legacyId, 'enterpriseMappings')
    }
  }
  for (const mapping of input.decisions.documentMappings) {
    if (!usedDocumentMappings.has(mapping.legacyId)) {
      reportUnused('DocumentMapping', mapping.legacyId, 'documentMappings')
    }
  }
  for (const resolution of input.decisions.addressResolutions) {
    if (!usedAddressResolutions.has(resolution.addressId)) {
      reportUnused(
        'AddressResolution',
        resolution.addressId,
        'addressResolutions',
      )
    }
  }
  for (const replacement of input.decisions.richTextReplacements) {
    const key = `${replacement.ownerKind}:${replacement.ownerId}`
    if (!usedRichTextReplacements.has(key)) {
      reportUnused('RichTextReplacement', key, 'richTextReplacements')
    }
  }
  for (const replacement of input.decisions.textReplacements) {
    const key = `${replacement.ownerKind}:${replacement.ownerId}`
    if (!usedTextReplacements.has(key)) {
      reportUnused('TextReplacement', key, 'textReplacements')
    }
  }
  for (const approval of input.decisions.ambiguousTimestampApprovals) {
    if (!usedTimestampApprovals.has(approval.path)) {
      reportUnused(
        'TimestampApproval',
        approval.path,
        'ambiguousTimestampApprovals',
      )
    }
  }
  for (const resolution of input.decisions.lifecycleResolutions) {
    if (!usedLifecycleResolutions.has(resolution.actId)) {
      reportUnused(
        'LifecycleResolution',
        resolution.actId,
        'lifecycleResolutions',
      )
    }
  }
  for (const resolution of input.decisions.consultationStartResolutions) {
    if (!usedConsultationResolutions.has(resolution.consultationId)) {
      reportUnused(
        'ConsultationStartResolution',
        resolution.consultationId,
        'consultationStartResolutions',
      )
    }
  }

  for (const targetKind of [
    'public-discussion-category',
    'public-discussion-type',
    'public-discussion-tag',
  ] as const) {
    const names = new Map<string, string>()
    for (const item of records.filter(
      (
        candidate,
      ): candidate is PublicDiscussionsPlanRecord & {
        readonly value: Extract<
          PublicDiscussionsMigrationValue,
          { readonly kind: typeof targetKind }
        >
      } => candidate.value.kind === targetKind,
    )) {
      const normalized = item.value.name.toLocaleLowerCase('uk-UA')
      const prior = names.get(normalized)
      if (prior) {
        issues.add(identity(item.identity.entityType, item.identity.legacyId), {
          severity: 'blocker',
          code: 'duplicate-target-value',
          path: 'name',
          message:
            'Public Discussions dictionary names collide under target case-insensitive uniqueness',
        })
      }
      names.set(normalized, item.identity.legacyId)
    }
  }

  const planIdentityKeys = new Set<string>()
  for (const item of records) {
    const key = `${item.identity.entityType}\u001f${item.identity.legacyId}`
    if (planIdentityKeys.has(key)) {
      issues.add(identity(item.identity.entityType, item.identity.legacyId), {
        severity: 'blocker',
        code: 'duplicate-target-value',
        path: 'identity',
        message:
          'Public Discussions plan contains duplicate stable mapping identities',
      })
    }
    planIdentityKeys.add(key)
  }

  const loadRank = (item: PublicDiscussionsPlanRecord): number => {
    switch (item.value.kind) {
      case 'public-discussion-mapping-evidence':
        return 0
      case 'public-discussion-category':
      case 'public-discussion-type':
      case 'public-discussion-tag':
        return 10
      case 'public-discussion-stored-object':
        return 20
      case 'public-discussions-settings':
        return 30
      case 'public-discussion-act':
        return 40
      case 'public-discussion-section':
      case 'public-discussion-consultation':
        return 50
      case 'public-discussion-comment':
        return item.value.parentId === null ? 60 : 61
      case 'public-discussion-act-tag':
      case 'public-discussion-act-document':
      case 'public-discussion-act-reaction':
      case 'public-discussion-section-reaction':
      case 'public-discussion-comment-reaction':
      case 'public-discussion-consultation-act':
      case 'public-discussion-content-object':
        return 70
    }
  }
  records.sort(
    (left, right) =>
      loadRank(left) - loadRank(right) ||
      `${left.identity.entityType}\u001f${left.identity.legacyId}`.localeCompare(
        `${right.identity.entityType}\u001f${right.identity.legacyId}`,
      ),
  )
  const counts = Object.fromEntries(
    records.map(({ value }) => value.kind).map((kind) => [kind, 0]),
  ) as Record<PublicDiscussionsMigrationValue['kind'], number>
  for (const item of records) counts[item.value.kind] += 1

  const featureEnabled = source.manifest.featureAssignment === 'active'
  const safeLegacyId = (value: string): boolean =>
    /^[A-Za-z0-9._~-]{1,200}$/u.test(value)
  const publicRoutes: string[] = []
  if (featureEnabled) {
    for (const item of records) {
      if (
        item.value.kind === 'public-discussion-act' &&
        item.value.visibility === 'public' &&
        ['open', 'closed'].includes(item.value.lifecycle)
      ) {
        const targetId = input.targetIdFor(item.identity)
        publicRoutes.push(`/public-discussions/show/${targetId}`)
        if (safeLegacyId(item.value.legacyId)) {
          publicRoutes.push(`/public-discussions/show/${item.value.legacyId}`)
        } else {
          issues.add(identity('Act', item.value.legacyId), {
            severity: 'blocker',
            code: 'target-model-gap',
            path: 'legacyId',
            message:
              'Public Discussions legacy Act ID is not safe for exact route aliasing',
          })
        }
      }
      if (
        item.value.kind === 'public-discussion-consultation' &&
        item.value.visibility === 'public' &&
        item.value.archivedAt === null
      ) {
        const targetId = input.targetIdFor(item.identity)
        publicRoutes.push(`/public-discussions/consultation/${targetId}`)
        if (safeLegacyId(item.value.legacyId)) {
          publicRoutes.push(
            `/public-discussions/consultation/${item.value.legacyId}`,
          )
        } else {
          issues.add(identity('Consultation', item.value.legacyId), {
            severity: 'blocker',
            code: 'target-model-gap',
            path: 'legacyId',
            message:
              'Public Discussions legacy Consultation ID is not safe for exact route aliasing',
          })
        }
      }
    }
  }
  publicRoutes.sort()
  issues.values.sort((left, right) =>
    `${left.severity}\u001f${left.code}\u001f${left.entityType}\u001f${left.legacyId}\u001f${left.path}`.localeCompare(
      `${right.severity}\u001f${right.code}\u001f${right.entityType}\u001f${right.legacyId}\u001f${right.path}`,
    ),
  )

  const sourceCounts = createPublicDiscussionsSourceCounts(rows)
  return {
    featureEnabled,
    sourceAdapter: selectPublicDiscussionsSourceAdapter(
      source.manifest.sourceVersion,
    ),
    coreAssignment: source.manifest.coreAssignment,
    records,
    objects: [...objectEvidence.values()]
      .map(({ object }) => object)
      .sort((left, right) =>
        left.target.objectId.localeCompare(right.target.objectId),
      ),
    references: [...references.values()].sort((left, right) =>
      `${left.kind}:${left.legacyId}`.localeCompare(
        `${right.kind}:${right.legacyId}`,
      ),
    ),
    issues: issues.values,
    counts,
    sourceCounts,
    publicRoutes,
    sourceInventoryChecksum: checksumJson({
      schemaFingerprint: source.manifest.schemaFingerprint,
      physicalDatabaseFingerprint: source.manifest.physicalDatabaseFingerprint,
      sourceCounts,
      tableChecksums: source.manifest.tableChecksums,
      recordsChecksum: source.manifest.recordsChecksum,
      objectsChecksum: source.manifest.objectsChecksum,
    }),
    counterEvidence: {
      comments: rows.comments.length,
      likes: rows.likes.filter(({ type }) => type === 'LIKE').length,
      dislikes: rows.likes.filter(({ type }) => type === 'DISLIKE').length,
    },
  }
}
