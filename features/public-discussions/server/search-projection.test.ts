import type { RebuildFeatureIndexInput } from '@dosvit/search-meilisearch'
import { describe, expect, it, vi } from 'vitest'

import { createInMemoryPublicDiscussionsRepository } from './in-memory-repository'
import {
  createPublicDiscussionActSearchProjection,
  createPublicDiscussionConsultationSearchProjection,
  createPublicDiscussionsSearchRecordId,
  loadPublicDiscussionsSearchProjections,
  publicDiscussionsDocumentToPlainText,
  rebuildPublicDiscussionsSearchIndex,
  syncPublicDiscussionsSearchProjection,
} from './search-projection'
import { createPublicDiscussionsTestFixture } from './test-fixture'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const secondMunicipalityId = '00000000-0000-4000-8000-000000000101'
const now = new Date('2026-08-01T00:00:00.000Z')
const fixture = createPublicDiscussionsTestFixture(
  municipalityId,
  'Вигадана тестова громада',
  now,
)
const repository = createInMemoryPublicDiscussionsRepository(fixture)

const required = <Value>(
  value: Value | null | undefined,
  label: string,
): Value => {
  if (value === null || value === undefined) {
    throw new Error(`Missing Public Discussions ${label}.`)
  }
  return value
}

const task = {
  uid: 1,
  status: 'succeeded',
  type: 'documentAdditionOrUpdate',
} as const

const createClient = () => ({
  addOrUpdateDocuments: vi.fn(async () => task),
  deleteDocuments: vi.fn(async () => task),
  ensureFeatureIndex: vi.fn(async () => 'dosvit_public_discussions_v1'),
  getIndexOrNull: vi.fn(async () => ({
    uid: 'dosvit_public_discussions_v1',
    primaryKey: 'id',
  })),
  rebuildFeatureIndex: vi.fn(async (input: RebuildFeatureIndexInput) => ({
    liveIndexUid: 'dosvit_public_discussions_v1',
    indexedDocuments: input.documents.length,
  })),
})

describe('Public Discussions public-only search projection', () => {
  it('projects scheduled/open/closed public Acts with time gating and facets', async () => {
    const act = required(
      await repository.findAdminAct(fixture.ids.primaryAct, now, null),
      'primary Act',
    )
    const projection = createPublicDiscussionActSearchProjection(
      municipalityId,
      act,
    )
    const searchRecordId = createPublicDiscussionsSearchRecordId('act', act.id)

    expect(projection).toMatchObject({
      id: `${municipalityId}_${searchRecordId}`,
      municipalityId,
      featureKey: 'public-discussions',
      recordId: searchRecordId,
      path: `/public-discussions/show/${act.id}`,
      title: act.title,
      summary: `${act.type.name} · ${act.category.name}`,
      publicationState: 'published',
      publishedAtUnix: Math.floor(Date.parse(act.opensAt) / 1_000),
      publicFromUnix: Math.ceil(Date.parse(act.opensAt) / 1_000),
      publicUntilUnix: null,
      sourceVersion: Date.parse(act.updatedAt),
    })
    expect(projection?.text).toContain('Вигаданий вступ')
    expect(projection?.text).toContain('Основна вигадана пропозиція')
    expect(projection?.keywords).toEqual(
      expect.arrayContaining([
        'kind:act',
        act.category.name,
        `category:${act.category.id}`,
        act.type.name,
        `type:${act.type.id}`,
        ...act.tags.flatMap((tag) => [tag.name, `tag:${tag.id}`]),
      ]),
    )
  })

  it('excludes hidden, draft, archived, and inactive-dictionary Acts', async () => {
    const hidden = required(
      fixture.acts.find((act) => act.visibility === 'hidden'),
      'hidden Act',
    )
    const draft = required(
      fixture.acts.find((act) => act.lifecycle === 'draft'),
      'draft Act',
    )
    expect(
      createPublicDiscussionActSearchProjection(
        municipalityId,
        required(
          await repository.findAdminAct(hidden.id, now, null),
          'hidden Act detail',
        ),
      ),
    ).toBeNull()
    expect(
      createPublicDiscussionActSearchProjection(
        municipalityId,
        required(
          await repository.findAdminAct(draft.id, now, null),
          'draft Act detail',
        ),
      ),
    ).toBeNull()

    const inactiveFixture = structuredClone(fixture)
    const tag = required(inactiveFixture.tags?.[0], 'inactive Tag')
    tag.isActive = false
    const inactiveRepository =
      createInMemoryPublicDiscussionsRepository(inactiveFixture)
    const inactiveAct = required(
      await inactiveRepository.findAdminAct(
        inactiveFixture.ids.primaryAct,
        now,
        null,
      ),
      'inactive-dictionary Act detail',
    )
    expect(
      createPublicDiscussionActSearchProjection(municipalityId, inactiveAct),
    ).toBeNull()
  })

  it('projects only public, unarchived Consultations without hidden relations', async () => {
    const visible = required(
      await repository.findAdminConsultation(
        fixture.ids.upcomingConsultation,
        now,
      ),
      'upcoming Consultation',
    )
    const hidden = required(
      fixture.consultations.find(
        (consultation) => consultation.visibility === 'hidden',
      ),
      'hidden Consultation',
    )
    const projection = createPublicDiscussionConsultationSearchProjection(
      municipalityId,
      visible,
    )

    expect(projection).toMatchObject({
      recordId: createPublicDiscussionsSearchRecordId(
        'consultation',
        visible.id,
      ),
      path: `/public-discussions/consultation/${visible.id}`,
      title: visible.title,
      summary: visible.address.displayLabel,
      publicFromUnix: null,
      publishedAtUnix: Math.floor(Date.parse(visible.startsAt) / 1_000),
    })
    expect(projection?.text).toContain('Вигаданий опис консультації')
    expect(projection?.text).toContain(visible.address.displayLabel)
    expect(
      createPublicDiscussionConsultationSearchProjection(
        municipalityId,
        required(
          await repository.findAdminConsultation(hidden.id, now),
          'hidden Consultation detail',
        ),
      ),
    ).toBeNull()
  })

  it('indexes managed tables and image alternatives as readable text', () => {
    expect(
      publicDiscussionsDocumentToPlainText({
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
                        content: [{ type: 'text', text: 'Обговорення' }],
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
                          objectId: '81000000-0000-4000-8000-000000000099',
                          alt: 'Схема пропозиції',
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
    ).toBe('Обговорення Схема пропозиції')
  })

  it('loads exactly public candidates and removes a stale hidden projection', async () => {
    const projections = await loadPublicDiscussionsSearchProjections(
      repository,
      municipalityId,
      now,
    )
    expect(projections).toHaveLength(4)
    expect(projections.map(({ path }) => path)).not.toEqual(
      expect.arrayContaining([
        expect.stringContaining('000000000103'),
        expect.stringContaining('000000000104'),
        expect.stringContaining('000000000303'),
      ]),
    )

    const hidden = required(
      fixture.acts.find((act) => act.visibility === 'hidden'),
      'hidden Act',
    )
    const client = createClient()
    await expect(
      syncPublicDiscussionsSearchProjection({
        client,
        municipalityId,
        kind: 'act',
        recordId: hidden.id,
        repository,
        now,
      }),
    ).resolves.toEqual({
      action: 'deleted',
      kind: 'act',
      recordId: hidden.id,
    })
    expect(client.deleteDocuments).toHaveBeenCalledWith(
      'public-discussions',
      [
        `${municipalityId}_${createPublicDiscussionsSearchRecordId(
          'act',
          hidden.id,
        )}`,
      ],
      1,
    )
  })

  it('atomically rebuilds a sorted multi-municipality index', async () => {
    const secondFixture = createPublicDiscussionsTestFixture(
      secondMunicipalityId,
      'Вигадана громада Веселка',
      now,
    )
    const client = createClient()

    await expect(
      rebuildPublicDiscussionsSearchIndex({
        client,
        generation: 'testseed_20260801',
        now,
        municipalities: [
          { id: municipalityId, repository },
          {
            id: secondMunicipalityId,
            repository:
              createInMemoryPublicDiscussionsRepository(secondFixture),
          },
        ],
      }),
    ).resolves.toMatchObject({
      liveIndexUid: 'dosvit_public_discussions_v1',
      indexedDocuments: 6,
    })
    const request = client.rebuildFeatureIndex.mock.calls[0]?.[0]
    expect(request?.definition).toEqual({
      featureKey: 'public-discussions',
      version: 1,
    })
    expect(request?.documents.map(({ id }) => id)).toEqual(
      [...(request?.documents ?? [])]
        .map(({ id }) => id)
        .sort((left, right) => left.localeCompare(right)),
    )
  })
})
