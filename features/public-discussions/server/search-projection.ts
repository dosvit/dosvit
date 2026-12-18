import type {
  PublicDiscussionActAdminDetail,
  PublicDiscussionConsultationAdminDetail,
  PublicDiscussionReference,
} from '@dosvit/contracts/public-discussions'
import type {
  TiptapInlineNode,
  TiptapManagedBlockNode,
  TiptapManagedDocument,
} from '@dosvit/contracts/rich-text'
import {
  createFeatureIndexUid,
  createProjectionDocumentId,
  type MeilisearchClient,
  MeilisearchError,
  type SearchProjectionDocument,
  truncateSearchProjectionText,
} from '@dosvit/search-meilisearch'
import { v5 as uuidV5 } from 'uuid'

import { publicDiscussionsFeatureDefinition } from '../definition'
import type { PublicDiscussionsRepository } from './repository'

export const publicDiscussionsSearchIndexDefinition = {
  featureKey: publicDiscussionsFeatureDefinition.key,
  version: 1,
} as const

export type PublicDiscussionsSearchRecordKind = 'act' | 'consultation'

type PublicDiscussionsSearchClient = Pick<
  MeilisearchClient,
  | 'addOrUpdateDocuments'
  | 'deleteDocuments'
  | 'ensureFeatureIndex'
  | 'getIndexOrNull'
  | 'rebuildFeatureIndex'
>

export type PublicDiscussionsSearchSyncResult = {
  readonly action: 'deleted' | 'unchanged' | 'upserted'
  readonly kind: PublicDiscussionsSearchRecordKind
  readonly recordId: string
}

const publicDiscussionsSearchRecordNamespace =
  '2ad32d8c-37f5-5b65-9d5d-357ab32e5c70'

/** Keeps Act and Consultation identities disjoint inside one feature index. */
export const createPublicDiscussionsSearchRecordId = (
  kind: PublicDiscussionsSearchRecordKind,
  recordId: string,
): string =>
  uuidV5(`${kind}\u001f${recordId}`, publicDiscussionsSearchRecordNamespace)

const inlineText = (nodes: readonly TiptapInlineNode[] | undefined): string =>
  (nodes ?? [])
    .map((node) => (node.type === 'text' ? node.text : '\n'))
    .join('')

const blockText = (block: TiptapManagedBlockNode): string => {
  switch (block.type) {
    case 'paragraph':
    case 'heading':
      return inlineText(block.content)
    case 'blockquote':
      return block.content.map(blockText).join('\n')
    case 'bulletList':
    case 'orderedList':
      return block.content
        .map((item) => item.content.map(blockText).join('\n'))
        .join('\n')
    case 'horizontalRule':
      return '\n'
    case 'managedImage':
      return block.attrs.alt
    case 'table':
      return block.content
        .map((row) =>
          row.content
            .map((cell) => cell.content.map(blockText).join('\n'))
            .join('\t'),
        )
        .join('\n')
  }
}

export const publicDiscussionsDocumentToPlainText = (
  document: TiptapManagedDocument,
): string =>
  document.content
    .map(blockText)
    .join('\n')
    .replace(/[^\S\n]+/gu, ' ')
    .replace(/\n{3,}/gu, '\n\n')
    .trim()

const timestampToMilliseconds = (value: string, field: string): number => {
  const timestamp = Date.parse(value)
  if (!Number.isSafeInteger(timestamp) || timestamp < 0) {
    throw new Error(`Public Discussions ${field} is not a supported timestamp.`)
  }
  return timestamp
}

const referenceLabel = (reference: PublicDiscussionReference): string =>
  reference.kind === 'community-structure-unit'
    ? reference.unit.label
    : reference.enterprise.title

export const isPublicDiscussionActSearchCandidate = (
  act: PublicDiscussionActAdminDetail,
): boolean =>
  act.visibility === 'public' &&
  ['scheduled', 'open', 'closed'].includes(act.lifecycle) &&
  act.archivedAt === null &&
  act.category.isActive &&
  act.type.isActive &&
  act.tags.every(({ isActive }) => isActive)

export const isPublicDiscussionConsultationSearchCandidate = (
  consultation: PublicDiscussionConsultationAdminDetail,
): boolean =>
  consultation.visibility === 'public' && consultation.archivedAt === null

export const createPublicDiscussionActSearchProjection = (
  municipalityId: string,
  act: PublicDiscussionActAdminDetail,
): SearchProjectionDocument | null => {
  if (!isPublicDiscussionActSearchCandidate(act)) return null

  const updatedAtMilliseconds = timestampToMilliseconds(
    act.updatedAt,
    'Act updatedAt',
  )
  const opensAtMilliseconds = timestampToMilliseconds(
    act.opensAt,
    'Act opensAt',
  )
  const recordId = createPublicDiscussionsSearchRecordId('act', act.id)
  const author = referenceLabel(act.author)
  const initiator = referenceLabel(act.initiator)
  const sectionText = act.sections.flatMap((section) => [
    section.title ?? '',
    publicDiscussionsDocumentToPlainText(section.content),
  ])

  return {
    id: createProjectionDocumentId(municipalityId, recordId),
    municipalityId,
    featureKey: publicDiscussionsFeatureDefinition.key,
    recordId,
    locale: 'uk-UA',
    visibility: 'public',
    publicationState: 'published',
    publishedAtUnix: Math.floor(opensAtMilliseconds / 1_000),
    publicFromUnix: Math.ceil(opensAtMilliseconds / 1_000),
    publicUntilUnix: null,
    updatedAtUnix: Math.floor(updatedAtMilliseconds / 1_000),
    sourceVersion: updatedAtMilliseconds,
    path: act.publicPath,
    title: act.title,
    summary: `${act.type.name} · ${act.category.name}`,
    text: truncateSearchProjectionText(
      [
        publicDiscussionsDocumentToPlainText(act.intro),
        ...sectionText,
        author,
        initiator,
        ...act.relatedDocuments.map(({ title }) => title),
      ]
        .filter((value) => value.length > 0)
        .join('\n'),
    ),
    keywords: [
      'kind:act',
      act.category.name,
      `category:${act.category.id}`,
      act.type.name,
      `type:${act.type.id}`,
      ...act.tags.flatMap((tag) => [tag.name, `tag:${tag.id}`]),
      author,
      initiator,
      ...act.relatedDocuments.map(({ title }) => title),
    ],
  }
}

export const createPublicDiscussionConsultationSearchProjection = (
  municipalityId: string,
  consultation: PublicDiscussionConsultationAdminDetail,
): SearchProjectionDocument | null => {
  if (!isPublicDiscussionConsultationSearchCandidate(consultation)) return null

  const updatedAtMilliseconds = timestampToMilliseconds(
    consultation.updatedAt,
    'Consultation updatedAt',
  )
  const startsAtMilliseconds = timestampToMilliseconds(
    consultation.startsAt,
    'Consultation startsAt',
  )
  const recordId = createPublicDiscussionsSearchRecordId(
    'consultation',
    consultation.id,
  )
  const initiator = consultation.initiator
    ? referenceLabel(consultation.initiator)
    : null
  const addressParts = [
    consultation.address.displayLabel,
    consultation.address.country,
    consultation.address.region,
    consultation.address.district,
    consultation.address.locality,
    consultation.address.street,
    consultation.address.building,
    consultation.address.postcode,
    consultation.addressNote,
  ].filter((value): value is string => value !== null)

  return {
    id: createProjectionDocumentId(municipalityId, recordId),
    municipalityId,
    featureKey: publicDiscussionsFeatureDefinition.key,
    recordId,
    locale: 'uk-UA',
    visibility: 'public',
    publicationState: 'published',
    publishedAtUnix: Math.floor(startsAtMilliseconds / 1_000),
    publicFromUnix: null,
    publicUntilUnix: null,
    updatedAtUnix: Math.floor(updatedAtMilliseconds / 1_000),
    sourceVersion: updatedAtMilliseconds,
    path: consultation.publicPath,
    title: consultation.title,
    summary: consultation.address.displayLabel,
    text: truncateSearchProjectionText(
      [
        publicDiscussionsDocumentToPlainText(consultation.description),
        ...addressParts,
        ...(initiator ? [initiator] : []),
      ].join('\n'),
    ),
    keywords: [
      'kind:consultation',
      consultation.address.locality,
      consultation.address.region ?? '',
      consultation.address.country ?? '',
      ...(initiator ? [initiator] : []),
    ].filter((value) => value.length > 0),
  }
}

const loadActSearchProjections = async (
  repository: PublicDiscussionsRepository,
  municipalityId: string,
  now: Date,
): Promise<readonly SearchProjectionDocument[]> => {
  const documents: SearchProjectionDocument[] = []
  const pageSize = 100
  let page = 1
  let observed = 0

  while (true) {
    const result = await repository.listAdminActs(
      {
        query: '',
        lifecycle: [],
        visibility: [],
        typeIds: [],
        tagIds: [],
        openedFrom: null,
        openedTo: null,
        page,
        pageSize,
        view: 'list',
      },
      now,
    )
    for (const item of result.items) {
      const act = await repository.findAdminAct(item.id, now, null)
      if (!act) continue
      const projection = createPublicDiscussionActSearchProjection(
        municipalityId,
        act,
      )
      if (projection) documents.push(projection)
    }

    observed += result.items.length
    if (result.items.length === 0 || observed >= result.total) break
    page += 1
    if (page > 10_000) {
      throw new Error(
        'Public Discussions Act search projection pagination did not end.',
      )
    }
  }
  return documents
}

const loadConsultationSearchProjections = async (
  repository: PublicDiscussionsRepository,
  municipalityId: string,
  now: Date,
): Promise<readonly SearchProjectionDocument[]> => {
  const documents: SearchProjectionDocument[] = []
  const pageSize = 100
  let page = 1
  let observed = 0

  while (true) {
    const result = await repository.listAdminConsultations(
      {
        query: '',
        timing: 'all',
        startsFrom: null,
        startsTo: null,
        page,
        pageSize,
      },
      now,
    )
    for (const item of result.items) {
      const consultation = await repository.findAdminConsultation(item.id, now)
      if (!consultation) continue
      const projection = createPublicDiscussionConsultationSearchProjection(
        municipalityId,
        consultation,
      )
      if (projection) documents.push(projection)
    }

    observed += result.items.length
    if (result.items.length === 0 || observed >= result.total) break
    page += 1
    if (page > 10_000) {
      throw new Error(
        'Public Discussions Consultation search projection pagination did not end.',
      )
    }
  }
  return documents
}

export const loadPublicDiscussionsSearchProjections = async (
  repository: PublicDiscussionsRepository,
  municipalityId: string,
  now: Date,
): Promise<readonly SearchProjectionDocument[]> => {
  const [acts, consultations] = await Promise.all([
    loadActSearchProjections(repository, municipalityId, now),
    loadConsultationSearchProjections(repository, municipalityId, now),
  ])
  return [...acts, ...consultations].sort((left, right) =>
    left.id.localeCompare(right.id),
  )
}

export const removePublicDiscussionsSearchProjection = async (input: {
  readonly client: PublicDiscussionsSearchClient
  readonly municipalityId: string
  readonly kind: PublicDiscussionsSearchRecordKind
  readonly recordId: string
}): Promise<PublicDiscussionsSearchSyncResult> => {
  const indexUid = createFeatureIndexUid(
    publicDiscussionsFeatureDefinition.key,
    publicDiscussionsSearchIndexDefinition.version,
  )
  if ((await input.client.getIndexOrNull(indexUid)) === null) {
    return {
      action: 'unchanged',
      kind: input.kind,
      recordId: input.recordId,
    }
  }
  const projectionRecordId = createPublicDiscussionsSearchRecordId(
    input.kind,
    input.recordId,
  )
  try {
    await input.client.deleteDocuments(
      publicDiscussionsFeatureDefinition.key,
      [createProjectionDocumentId(input.municipalityId, projectionRecordId)],
      publicDiscussionsSearchIndexDefinition.version,
    )
  } catch (error) {
    if (error instanceof MeilisearchError && error.code === 'INDEX_NOT_FOUND') {
      return {
        action: 'unchanged',
        kind: input.kind,
        recordId: input.recordId,
      }
    }
    throw error
  }
  return { action: 'deleted', kind: input.kind, recordId: input.recordId }
}

export const syncPublicDiscussionsSearchProjection = async (input: {
  readonly client: PublicDiscussionsSearchClient
  readonly municipalityId: string
  readonly kind: PublicDiscussionsSearchRecordKind
  readonly recordId: string
  readonly repository: PublicDiscussionsRepository
  readonly now: Date
}): Promise<PublicDiscussionsSearchSyncResult> => {
  let projection: SearchProjectionDocument | null
  if (input.kind === 'act') {
    const act = await input.repository.findAdminAct(
      input.recordId,
      input.now,
      null,
    )
    projection = act
      ? createPublicDiscussionActSearchProjection(input.municipalityId, act)
      : null
  } else {
    const consultation = await input.repository.findAdminConsultation(
      input.recordId,
      input.now,
    )
    projection = consultation
      ? createPublicDiscussionConsultationSearchProjection(
          input.municipalityId,
          consultation,
        )
      : null
  }

  if (!projection) return removePublicDiscussionsSearchProjection(input)

  await input.client.ensureFeatureIndex(publicDiscussionsSearchIndexDefinition)
  await input.client.addOrUpdateDocuments(
    publicDiscussionsFeatureDefinition.key,
    [projection],
    publicDiscussionsSearchIndexDefinition.version,
  )
  return { action: 'upserted', kind: input.kind, recordId: input.recordId }
}

export const rebuildPublicDiscussionsSearchIndex = async (input: {
  readonly client: PublicDiscussionsSearchClient
  readonly generation: string
  readonly now: Date
  readonly municipalities: readonly {
    readonly id: string
    readonly repository: PublicDiscussionsRepository
  }[]
}): Promise<{
  readonly indexedDocuments: number
  readonly liveIndexUid: string
}> => {
  const documents: SearchProjectionDocument[] = []
  for (const municipality of input.municipalities) {
    documents.push(
      ...(await loadPublicDiscussionsSearchProjections(
        municipality.repository,
        municipality.id,
        input.now,
      )),
    )
  }
  documents.sort((left, right) => left.id.localeCompare(right.id))
  return input.client.rebuildFeatureIndex({
    definition: publicDiscussionsSearchIndexDefinition,
    generation: input.generation,
    documents,
  })
}
