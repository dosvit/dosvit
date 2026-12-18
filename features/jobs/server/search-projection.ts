import type {
  JobOrganizationReference,
  JobVacancyDetail,
} from '@dosvit/contracts/jobs'
import { sanitizedRichTextHtmlToPlainText } from '@dosvit/rich-text'
import {
  createFeatureIndexUid,
  createProjectionDocumentId,
  type MeilisearchClient,
  MeilisearchError,
  type SearchProjectionDocument,
  truncateSearchProjectionText,
} from '@dosvit/search-meilisearch'

import { jobsFeatureDefinition } from '../definition'
import type { JobsRepository } from './repository'

export const jobsSearchIndexDefinition = {
  featureKey: jobsFeatureDefinition.key,
  version: 1,
} as const

type JobsSearchClient = Pick<
  MeilisearchClient,
  | 'addOrUpdateDocuments'
  | 'deleteDocuments'
  | 'ensureFeatureIndex'
  | 'getIndexOrNull'
  | 'rebuildFeatureIndex'
>

export type JobsSearchSyncResult = {
  readonly action: 'deleted' | 'unchanged' | 'upserted'
  readonly recordId: string
}

const timestampToMilliseconds = (value: string, field: string): number => {
  const timestamp = Date.parse(value)
  if (!Number.isSafeInteger(timestamp) || timestamp < 0) {
    throw new Error(`Jobs ${field} is not a supported timestamp.`)
  }
  return timestamp
}

const organizationTitle = (value: JobOrganizationReference): string =>
  value.kind === 'community-structure-unit'
    ? value.unit.label
    : value.enterprise.title

const employmentTypeLabel = (
  value: JobVacancyDetail['employmentType'],
): string => {
  switch (value) {
    case 'full-time':
      return 'Повна зайнятість'
    case 'part-time':
      return 'Неповна зайнятість'
    case 'internship':
      return 'Стажування'
    case 'remote':
      return 'Дистанційна робота'
    case 'project':
      return 'Проєктна робота'
  }
}

const appointmentTypeLabel = (
  value: JobVacancyDetail['appointmentType'],
): string => (value === 'fixed-term' ? 'Строкове призначення' : 'Безстрокове')

const civilServiceCategoryLabel = (
  value: JobVacancyDetail['civilServiceCategory'],
): string =>
  value === 'other' ? 'Інша категорія' : `Категорія ${value.toUpperCase()}`

export const createJobsSearchProjection = (
  municipalityId: string,
  vacancy: JobVacancyDetail,
): SearchProjectionDocument => {
  const createdAtMilliseconds = timestampToMilliseconds(
    vacancy.createdAt,
    'createdAt',
  )
  const updatedAtMilliseconds = timestampToMilliseconds(
    vacancy.updatedAt,
    'updatedAt',
  )
  const owner = organizationTitle(vacancy.owner)
  const contact = vacancy.contact ? organizationTitle(vacancy.contact) : null
  const employment = employmentTypeLabel(vacancy.employmentType)
  const appointment = appointmentTypeLabel(vacancy.appointmentType)
  const civilServiceCategory = civilServiceCategoryLabel(
    vacancy.civilServiceCategory,
  )

  return {
    id: createProjectionDocumentId(municipalityId, vacancy.id),
    municipalityId,
    featureKey: jobsFeatureDefinition.key,
    recordId: vacancy.id,
    locale: 'uk-UA',
    visibility: 'public',
    publicationState: 'published',
    publishedAtUnix: Math.floor(createdAtMilliseconds / 1_000),
    publicFromUnix: null,
    publicUntilUnix: null,
    updatedAtUnix: Math.floor(updatedAtMilliseconds / 1_000),
    sourceVersion: updatedAtMilliseconds,
    path: vacancy.publicPath,
    title: vacancy.title,
    summary: `${vacancy.category.name} · ${employment}`,
    text: truncateSearchProjectionText(
      [
        owner,
        contact,
        vacancy.territorialUnit?.label ?? null,
        vacancy.education,
        sanitizedRichTextHtmlToPlainText(vacancy.experienceHtml),
        vacancy.languageProficiency,
        appointment,
        vacancy.appointmentNote,
        sanitizedRichTextHtmlToPlainText(vacancy.legislationKnowledgeHtml),
        ...vacancy.additionalRequirements.map(({ text }) => text),
        ...vacancy.responsibilities.map(({ text }) => text),
        civilServiceCategory,
        `Заробітна плата: ${vacancy.salaryAmount}`,
        vacancy.salaryNote,
        ...vacancy.requiredDocuments.map(({ text }) => text),
        vacancy.applicationsCloseAt
          ? `Приймання заяв до: ${vacancy.applicationsCloseAt}`
          : null,
        vacancy.competitionAt ? `Конкурс: ${vacancy.competitionAt}` : null,
        vacancy.competitionAddress?.displayLabel ?? null,
      ]
        .filter((value): value is string => Boolean(value))
        .join('\n'),
    ),
    keywords: [
      vacancy.state,
      vacancy.category.name,
      vacancy.employmentType,
      employment,
      vacancy.appointmentType,
      appointment,
      vacancy.civilServiceCategory,
      civilServiceCategory,
      vacancy.salaryAmount,
      owner,
      ...(vacancy.legacyId ? [vacancy.legacyId] : []),
      ...(contact ? [contact] : []),
      ...(vacancy.territorialUnit ? [vacancy.territorialUnit.label] : []),
    ],
  }
}

export const loadJobsSearchProjection = async (
  repository: JobsRepository,
  municipalityId: string,
  recordId: string,
  now: Date,
): Promise<SearchProjectionDocument | null> => {
  const vacancy = await repository.findPublicVacancy(recordId, null, now)
  return vacancy ? createJobsSearchProjection(municipalityId, vacancy) : null
}

export const loadJobsSearchProjections = async (
  repository: JobsRepository,
  municipalityId: string,
  now: Date,
): Promise<readonly SearchProjectionDocument[]> => {
  const documents: SearchProjectionDocument[] = []
  const pageSize = 50
  let page = 1
  let observed = 0

  while (true) {
    const result = await repository.listPublicVacancies(
      {
        query: '',
        categoryIds: [],
        employmentTypes: [],
        territorialUnitIds: [],
        ownerIds: [],
        salaryMin: null,
        salaryMax: null,
        applicationsCloseFrom: null,
        applicationsCloseTo: null,
        page,
        pageSize,
        view: 'list',
        states: [],
      },
      now,
    )
    for (const item of result.items) {
      const projection = await loadJobsSearchProjection(
        repository,
        municipalityId,
        item.id,
        now,
      )
      if (projection) documents.push(projection)
    }

    observed += result.items.length
    if (result.items.length === 0 || observed >= result.total) break
    page += 1
    if (page > 10_000) {
      throw new Error('Jobs search projection pagination did not end.')
    }
  }

  return documents.sort((left, right) => left.id.localeCompare(right.id))
}

export const removeJobsSearchProjection = async (input: {
  readonly client: JobsSearchClient
  readonly municipalityId: string
  readonly recordId: string
}): Promise<JobsSearchSyncResult> => {
  const indexUid = createFeatureIndexUid(
    jobsFeatureDefinition.key,
    jobsSearchIndexDefinition.version,
  )
  if ((await input.client.getIndexOrNull(indexUid)) === null) {
    return { action: 'unchanged', recordId: input.recordId }
  }
  try {
    await input.client.deleteDocuments(
      jobsFeatureDefinition.key,
      [createProjectionDocumentId(input.municipalityId, input.recordId)],
      jobsSearchIndexDefinition.version,
    )
  } catch (error) {
    if (error instanceof MeilisearchError && error.code === 'INDEX_NOT_FOUND') {
      return { action: 'unchanged', recordId: input.recordId }
    }
    throw error
  }
  return { action: 'deleted', recordId: input.recordId }
}

export const syncJobsSearchProjection = async (input: {
  readonly client: JobsSearchClient
  readonly municipalityId: string
  readonly now: Date
  readonly recordId: string
  readonly repository: JobsRepository
}): Promise<JobsSearchSyncResult> => {
  const projection = await loadJobsSearchProjection(
    input.repository,
    input.municipalityId,
    input.recordId,
    input.now,
  )
  if (!projection) return removeJobsSearchProjection(input)

  await input.client.ensureFeatureIndex(jobsSearchIndexDefinition)
  await input.client.addOrUpdateDocuments(
    jobsFeatureDefinition.key,
    [projection],
    jobsSearchIndexDefinition.version,
  )
  return { action: 'upserted', recordId: input.recordId }
}

export const rebuildJobsSearchIndex = async (input: {
  readonly client: JobsSearchClient
  readonly generation: string
  readonly municipalities: readonly {
    readonly id: string
    readonly repository: JobsRepository
  }[]
  readonly now: Date
}): Promise<{
  readonly indexedDocuments: number
  readonly liveIndexUid: string
}> => {
  const documents = (
    await Promise.all(
      input.municipalities.map(({ id, repository }) =>
        loadJobsSearchProjections(repository, id, input.now),
      ),
    )
  )
    .flat()
    .sort((left, right) => left.id.localeCompare(right.id))

  return input.client.rebuildFeatureIndex({
    definition: jobsSearchIndexDefinition,
    generation: input.generation,
    documents,
  })
}
