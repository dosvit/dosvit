import {
  createProjectionDocumentId,
  type MeilisearchClient,
  type MeilisearchTask,
  type SearchProjectionDocument,
} from '@dosvit/search-meilisearch'
import { describe, expect, it, vi } from 'vitest'

import {
  type CalendarSearchDataSource,
  type CalendarSearchMunicipality,
  createCalendarSearchOperations,
} from './calendar-operations'

const municipalityId = '10000000-0000-4000-8000-000000000011'
const secondMunicipalityId = '10000000-0000-4000-8000-000000000012'
const disabledMunicipalityId = '10000000-0000-4000-8000-000000000013'
const recordId = '20000000-0000-4000-8000-000000000011'

type SearchClient = Pick<
  MeilisearchClient,
  | 'addOrUpdateDocuments'
  | 'deleteDocuments'
  | 'ensureFeatureIndex'
  | 'getIndexOrNull'
  | 'rebuildFeatureIndex'
>

const task: MeilisearchTask = {
  status: 'succeeded',
  type: 'documentAdditionOrUpdate',
  uid: 1,
}

const municipality = (
  id: string,
  calendarAccess: CalendarSearchMunicipality['calendarAccess'] = 'enabled',
): CalendarSearchMunicipality => ({ id, calendarAccess })

const projection = (
  tenantId: string,
  eventId: string,
): SearchProjectionDocument => ({
  featureKey: 'calendar',
  id: createProjectionDocumentId(tenantId, eventId),
  keywords: ['Тестова подія'],
  locale: 'uk-UA',
  municipalityId: tenantId,
  path: `/calendar/${eventId}`,
  publicationState: 'published',
  publishedAtUnix: 1_785_000_000,
  publicFromUnix: null,
  publicUntilUnix: null,
  recordId: eventId,
  sourceVersion: 7,
  summary: 'Громадська подія',
  text: 'Повний текст вигаданої календарної події.',
  title: 'Тестова подія',
  updatedAtUnix: 1_785_000_100,
  visibility: 'public',
})

const createClient = () =>
  ({
    addOrUpdateDocuments: vi.fn<SearchClient['addOrUpdateDocuments']>(
      async () => task,
    ),
    deleteDocuments: vi.fn<SearchClient['deleteDocuments']>(async () => task),
    ensureFeatureIndex: vi.fn<SearchClient['ensureFeatureIndex']>(
      async () => 'dosvit_calendar_v1',
    ),
    getIndexOrNull: vi.fn<SearchClient['getIndexOrNull']>(async () => ({
      uid: 'dosvit_calendar_v1',
      primaryKey: 'id',
    })),
    rebuildFeatureIndex: vi.fn<SearchClient['rebuildFeatureIndex']>(
      async ({ documents }) => ({
        liveIndexUid: 'dosvit_calendar_v1',
        indexedDocuments: documents.length,
      }),
    ),
  }) satisfies SearchClient

const createDataSource = () =>
  ({
    findMunicipality: vi.fn<CalendarSearchDataSource['findMunicipality']>(
      async () => null,
    ),
    listMunicipalities: vi.fn<CalendarSearchDataSource['listMunicipalities']>(
      async () => [],
    ),
    readAllProjections: vi.fn<CalendarSearchDataSource['readAllProjections']>(
      async () => [],
    ),
    readRecordProjection: vi.fn<
      CalendarSearchDataSource['readRecordProjection']
    >(async () => null),
  }) satisfies CalendarSearchDataSource

describe('Calendar search operations', () => {
  it.each([
    { access: 'missing' as const, resolved: null },
    {
      access: 'disabled' as const,
      resolved: municipality(municipalityId, 'disabled'),
    },
  ])(
    'removes stale data when feature access is $access',
    async ({ access, resolved }) => {
      const client = createClient()
      const dataSource = createDataSource()
      dataSource.findMunicipality.mockResolvedValue(resolved)
      const operations = createCalendarSearchOperations({ client, dataSource })

      await expect(
        operations.syncCalendarEvent({ municipalityId, recordId }),
      ).resolves.toEqual({
        access,
        action: 'deleted',
        municipalityId,
        recordId,
      })
      expect(dataSource.readRecordProjection).not.toHaveBeenCalled()
      expect(client.deleteDocuments).toHaveBeenCalledWith(
        'calendar',
        [createProjectionDocumentId(municipalityId, recordId)],
        1,
      )
    },
  )

  it('rechecks enablement after tenant reads before upserting', async () => {
    const client = createClient()
    const dataSource = createDataSource()
    dataSource.findMunicipality
      .mockResolvedValueOnce(municipality(municipalityId))
      .mockResolvedValueOnce(municipality(municipalityId, 'disabled'))
    dataSource.readRecordProjection.mockResolvedValue(
      projection(municipalityId, recordId),
    )
    const operations = createCalendarSearchOperations({ client, dataSource })

    await expect(
      operations.syncCalendarEvent({ municipalityId, recordId }),
    ).resolves.toMatchObject({ access: 'disabled', action: 'deleted' })
    expect(client.addOrUpdateDocuments).not.toHaveBeenCalled()
  })

  it('initializes once and upserts the authoritative projection', async () => {
    const client = createClient()
    const dataSource = createDataSource()
    dataSource.findMunicipality.mockResolvedValue(municipality(municipalityId))
    dataSource.readRecordProjection.mockResolvedValue(
      projection(municipalityId, recordId),
    )
    const operations = createCalendarSearchOperations({ client, dataSource })

    await expect(
      operations.syncCalendarEvent({ municipalityId, recordId }),
    ).resolves.toMatchObject({ access: 'enabled', action: 'upserted' })
    expect(client.ensureFeatureIndex).toHaveBeenCalledWith({
      featureKey: 'calendar',
      version: 1,
    })
    expect(client.addOrUpdateDocuments).toHaveBeenCalledWith(
      'calendar',
      [projection(municipalityId, recordId)],
      1,
    )
  })

  it('rebuilds one sorted index and skips disabled municipalities', async () => {
    const client = createClient()
    const dataSource = createDataSource()
    dataSource.listMunicipalities.mockResolvedValue([
      municipality(secondMunicipalityId),
      municipality(disabledMunicipalityId, 'disabled'),
      municipality(municipalityId),
    ])
    dataSource.findMunicipality.mockImplementation(async (id) =>
      municipality(id),
    )
    dataSource.readAllProjections.mockImplementation(async (resolved) => [
      projection(resolved.id, recordId),
    ])
    const operations = createCalendarSearchOperations({ client, dataSource })

    await expect(
      operations.rebuildCalendar({ generation: 'periodic_12345678' }),
    ).resolves.toEqual({
      indexedDocuments: 2,
      indexedMunicipalities: 2,
      liveIndexUid: 'dosvit_calendar_v1',
      skippedMunicipalities: 1,
    })
    expect(dataSource.readAllProjections).not.toHaveBeenCalledWith(
      municipality(disabledMunicipalityId, 'disabled'),
    )
    const documents =
      client.rebuildFeatureIndex.mock.calls[0]?.[0].documents ?? []
    expect(documents.map((document) => document.id)).toEqual(
      [...documents]
        .map((document) => document.id)
        .sort((left, right) => left.localeCompare(right)),
    )
  })
})
