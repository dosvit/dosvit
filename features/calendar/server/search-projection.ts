import type { CalendarAdminEvent } from '@dosvit/contracts/calendar'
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

import { calendarFeatureDefinition } from '../definition'
import { isCalendarSearchCandidate } from './publication-policy'
import type { CalendarRepository } from './repository'

export const calendarSearchIndexDefinition = {
  featureKey: calendarFeatureDefinition.key,
  version: 1,
} as const

type CalendarSearchClient = Pick<
  MeilisearchClient,
  | 'addOrUpdateDocuments'
  | 'deleteDocuments'
  | 'ensureFeatureIndex'
  | 'getIndexOrNull'
  | 'rebuildFeatureIndex'
>

export type CalendarSearchSyncResult = {
  readonly action: 'deleted' | 'unchanged' | 'upserted'
  readonly recordId: string
}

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

export const calendarDocumentToPlainText = (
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
    throw new Error(`Calendar ${field} is not a supported timestamp.`)
  }
  return timestamp
}

const organizerLabel = (event: CalendarAdminEvent): string | null => {
  if (!event.organizer) return null
  return event.organizer.kind === 'community-structure-unit'
    ? event.organizer.unit.label
    : event.organizer.enterprise.title
}

export const createCalendarSearchProjection = (
  municipalityId: string,
  event: CalendarAdminEvent,
): SearchProjectionDocument | null => {
  if (!isCalendarSearchCandidate(event)) return null

  const startAtMilliseconds = timestampToMilliseconds(event.startAt, 'startAt')
  const updatedAtMilliseconds = timestampToMilliseconds(
    event.updatedAt,
    'updatedAt',
  )
  const labels = [
    event.address?.displayLabel,
    event.territorialUnit?.label,
    organizerLabel(event),
  ].filter((value): value is string => value !== null && value !== undefined)

  return {
    id: createProjectionDocumentId(municipalityId, event.id),
    municipalityId,
    featureKey: calendarFeatureDefinition.key,
    recordId: event.id,
    locale: 'uk-UA',
    visibility: 'public',
    publicationState: 'published',
    publishedAtUnix: Math.floor(startAtMilliseconds / 1_000),
    publicFromUnix: null,
    publicUntilUnix: null,
    updatedAtUnix: Math.floor(updatedAtMilliseconds / 1_000),
    sourceVersion: updatedAtMilliseconds,
    path: `${calendarFeatureDefinition.publicPath}/${event.slug}`,
    title: event.title,
    summary: event.type.label,
    text: truncateSearchProjectionText(
      [calendarDocumentToPlainText(event.body), ...labels]
        .filter((value) => value.length > 0)
        .join('\n'),
    ),
    keywords: [
      event.type.label,
      `type:${event.type.id}`,
      ...event.tags.flatMap((tag) => [tag.label, `tag:${tag.id}`]),
      ...labels,
    ],
  }
}

export const loadCalendarSearchProjections = async (
  repository: CalendarRepository,
  municipalityId: string,
): Promise<readonly SearchProjectionDocument[]> => {
  const documents: SearchProjectionDocument[] = []
  const pageSize = 100
  let page = 1
  let observed = 0

  while (true) {
    const result = await repository.listAdmin({
      page,
      pageSize,
      state: 'published',
    })
    for (const item of result.items) {
      const event = await repository.findAdmin(item.id)
      if (!event) continue
      const projection = createCalendarSearchProjection(municipalityId, event)
      if (projection) documents.push(projection)
    }

    observed += result.items.length
    if (result.items.length === 0 || observed >= result.total) break
    page += 1
    if (page > 10_000) {
      throw new Error('Calendar search projection pagination did not end.')
    }
  }

  return documents.sort((left, right) => left.id.localeCompare(right.id))
}

export const removeCalendarSearchProjection = async (input: {
  readonly client: CalendarSearchClient
  readonly municipalityId: string
  readonly recordId: string
}): Promise<CalendarSearchSyncResult> => {
  const indexUid = createFeatureIndexUid(
    calendarFeatureDefinition.key,
    calendarSearchIndexDefinition.version,
  )
  if ((await input.client.getIndexOrNull(indexUid)) === null) {
    return { action: 'unchanged', recordId: input.recordId }
  }
  try {
    await input.client.deleteDocuments(
      calendarFeatureDefinition.key,
      [createProjectionDocumentId(input.municipalityId, input.recordId)],
      calendarSearchIndexDefinition.version,
    )
  } catch (error) {
    if (error instanceof MeilisearchError && error.code === 'INDEX_NOT_FOUND') {
      return { action: 'unchanged', recordId: input.recordId }
    }
    throw error
  }
  return { action: 'deleted', recordId: input.recordId }
}

export const syncCalendarSearchProjection = async (input: {
  readonly client: CalendarSearchClient
  readonly municipalityId: string
  readonly recordId: string
  readonly repository: CalendarRepository
}): Promise<CalendarSearchSyncResult> => {
  const event = await input.repository.findAdmin(input.recordId)
  const projection = event
    ? createCalendarSearchProjection(input.municipalityId, event)
    : null
  if (!projection) return removeCalendarSearchProjection(input)

  await input.client.ensureFeatureIndex(calendarSearchIndexDefinition)
  await input.client.addOrUpdateDocuments(
    calendarFeatureDefinition.key,
    [projection],
    calendarSearchIndexDefinition.version,
  )
  return { action: 'upserted', recordId: input.recordId }
}

export const rebuildCalendarSearchIndex = async (input: {
  readonly client: CalendarSearchClient
  readonly generation: string
  readonly municipalities: readonly {
    readonly id: string
    readonly repository: CalendarRepository
  }[]
}): Promise<{
  readonly indexedDocuments: number
  readonly liveIndexUid: string
}> => {
  const documents: SearchProjectionDocument[] = []
  for (const municipality of input.municipalities) {
    documents.push(
      ...(await loadCalendarSearchProjections(
        municipality.repository,
        municipality.id,
      )),
    )
  }
  documents.sort((left, right) => left.id.localeCompare(right.id))

  return input.client.rebuildFeatureIndex({
    definition: calendarSearchIndexDefinition,
    generation: input.generation,
    documents,
  })
}
