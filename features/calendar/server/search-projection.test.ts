import type { RebuildFeatureIndexInput } from '@dosvit/search-meilisearch'
import { describe, expect, it, vi } from 'vitest'

import { createInMemoryCalendarRepository } from './in-memory-repository'
import { isCalendarEventPublic } from './publication-policy'
import {
  calendarDocumentToPlainText,
  createCalendarSearchProjection,
  loadCalendarSearchProjections,
  rebuildCalendarSearchIndex,
  syncCalendarSearchProjection,
} from './search-projection'
import { createCalendarTestFixture } from './test-fixture'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const secondMunicipalityId = '00000000-0000-4000-8000-000000000101'
const seededAt = new Date('2026-08-01T00:00:00.000Z')
const fixture = createCalendarTestFixture(
  municipalityId,
  'Вигадана тестова громада',
  {
    id: '00000000-0000-4000-8000-000000009001',
    label: 'Вигадане тестове місто',
  },
  seededAt,
)
const visible = fixture.events?.find((event) => event.state === 'published')
const draft = fixture.events?.find((event) => event.state === 'draft')
if (!visible || !draft) {
  throw new Error('Calendar fixture must cover public and draft events.')
}

const task = {
  uid: 1,
  status: 'succeeded',
  type: 'documentAdditionOrUpdate',
} as const

const createClient = () => ({
  addOrUpdateDocuments: vi.fn(async () => task),
  deleteDocuments: vi.fn(async () => task),
  ensureFeatureIndex: vi.fn(async () => 'dosvit_calendar_v1'),
  getIndexOrNull: vi.fn(async () => ({
    uid: 'dosvit_calendar_v1',
    primaryKey: 'id',
  })),
  rebuildFeatureIndex: vi.fn(async (input: RebuildFeatureIndexInput) => ({
    liveIndexUid: 'dosvit_calendar_v1',
    indexedDocuments: input.documents.length,
  })),
})

describe('Calendar search projection', () => {
  it('keeps published past and future events public while excluding drafts', () => {
    const future = fixture.events?.find(
      (event) =>
        event.state === 'published' && event.startAt.startsWith('2099'),
    )
    const past = fixture.events?.find(
      (event) =>
        event.state === 'published' && event.startAt.startsWith('2025'),
    )

    expect(future && isCalendarEventPublic(future)).toBe(true)
    expect(past && isCalendarEventPublic(past)).toBe(true)
    expect(isCalendarEventPublic(draft)).toBe(false)
    expect(createCalendarSearchProjection(municipalityId, draft)).toBeNull()
  })

  it('projects readable content, stable identity, route, and facets', () => {
    const projection = createCalendarSearchProjection(municipalityId, visible)

    expect(calendarDocumentToPlainText(visible.body)).toContain(
      'повністю вигадана подія',
    )
    expect(calendarDocumentToPlainText(visible.body)).toContain(
      'Вигаданий простір проведення події',
    )
    expect(projection).toMatchObject({
      id: `${municipalityId}_${visible.id}`,
      municipalityId,
      featureKey: 'calendar',
      recordId: visible.id,
      path: `/calendar/${visible.slug}`,
      title: visible.title,
      summary: visible.type.label,
      publicFromUnix: null,
      publicUntilUnix: null,
      publishedAtUnix: Math.floor(Date.parse(visible.startAt) / 1_000),
      sourceVersion: Date.parse(visible.updatedAt),
    })
    expect(projection?.keywords).toEqual(
      expect.arrayContaining([
        visible.type.label,
        `type:${visible.type.id}`,
        ...visible.tags.flatMap((tag) => [tag.label, `tag:${tag.id}`]),
      ]),
    )
  })

  it('indexes text and image alternatives nested in managed tables', () => {
    expect(
      calendarDocumentToPlainText({
        type: 'doc',
        content: [
          {
            type: 'table',
            content: [
              {
                type: 'tableRow',
                content: [
                  {
                    type: 'tableHeader',
                    attrs: { colspan: 1, rowspan: 1, colwidth: null },
                    content: [
                      {
                        type: 'paragraph',
                        content: [{ type: 'text', text: 'Подія' }],
                      },
                    ],
                  },
                  {
                    type: 'tableCell',
                    attrs: { colspan: 1, rowspan: 1, colwidth: null },
                    content: [
                      {
                        type: 'managedImage',
                        attrs: {
                          objectId: '31000000-0000-4000-8000-000000000031',
                          alt: 'Схема події',
                        },
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      }),
    ).toBe('Подія Схема події')
  })

  it('loads every published event regardless of dictionary status', async () => {
    const projections = await loadCalendarSearchProjections(
      createInMemoryCalendarRepository(fixture),
      municipalityId,
    )

    expect(projections).toHaveLength(5)
    expect(
      projections.some((projection) => projection.recordId === draft.id),
    ).toBe(false)
  })

  it('re-reads current lifecycle and removes stale documents', async () => {
    const client = createClient()

    await expect(
      syncCalendarSearchProjection({
        client,
        municipalityId,
        recordId: draft.id,
        repository: createInMemoryCalendarRepository(fixture),
      }),
    ).resolves.toEqual({ action: 'deleted', recordId: draft.id })
    expect(client.deleteDocuments).toHaveBeenCalledWith(
      'calendar',
      [`${municipalityId}_${draft.id}`],
      1,
    )
  })

  it('atomically rebuilds a sorted multi-municipality index', async () => {
    const secondFixture = createCalendarTestFixture(
      secondMunicipalityId,
      'Вигадана громада Веселка',
      {
        id: '00000000-0000-4000-8000-000000009101',
        label: 'Вигадане місто Веселка',
      },
      seededAt,
    )
    const client = createClient()

    await expect(
      rebuildCalendarSearchIndex({
        client,
        generation: 'testseed_20260801',
        municipalities: [
          {
            id: municipalityId,
            repository: createInMemoryCalendarRepository(fixture),
          },
          {
            id: secondMunicipalityId,
            repository: createInMemoryCalendarRepository(secondFixture),
          },
        ],
      }),
    ).resolves.toMatchObject({
      liveIndexUid: 'dosvit_calendar_v1',
      indexedDocuments: 10,
    })
    const request = client.rebuildFeatureIndex.mock.calls[0]?.[0]
    expect(request?.definition).toEqual({ featureKey: 'calendar', version: 1 })
    expect(request?.documents.map((document) => document.id)).toEqual(
      [...(request?.documents ?? [])]
        .map((document) => document.id)
        .sort((left, right) => left.localeCompare(right)),
    )
  })
})
