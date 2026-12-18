import type { RebuildFeatureIndexInput } from '@dosvit/search-meilisearch'
import { describe, expect, it, vi } from 'vitest'

import { createInMemoryJobsRepository } from './in-memory-repository'
import {
  createJobsSearchProjection,
  loadJobsSearchProjections,
  rebuildJobsSearchIndex,
  syncJobsSearchProjection,
} from './search-projection'
import { createJobsTestFixture } from './test-fixture'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const secondMunicipalityId = '00000000-0000-4000-8000-000000000101'
const seededAt = new Date('2026-01-01T00:00:00.000Z')
const now = new Date('2026-08-01T12:00:00.000Z')
const fixture = createJobsTestFixture(
  municipalityId,
  'Вигадана тестова громада',
  {
    id: '00000000-0000-4000-8000-000000009001',
    label: 'Неіснуючий тестовий округ',
  },
  seededAt,
)

const task = {
  uid: 1,
  status: 'succeeded',
  type: 'documentAdditionOrUpdate',
} as const

const createClient = () => ({
  addOrUpdateDocuments: vi.fn(async () => task),
  deleteDocuments: vi.fn(async () => task),
  ensureFeatureIndex: vi.fn(async () => 'dosvit_jobs_v1'),
  getIndexOrNull: vi.fn(async () => ({
    uid: 'dosvit_jobs_v1',
    primaryKey: 'id',
  })),
  rebuildFeatureIndex: vi.fn(async (input: RebuildFeatureIndexInput) => ({
    liveIndexUid: 'dosvit_jobs_v1',
    indexedDocuments: input.documents.length,
  })),
})

describe('Jobs search projection', () => {
  it('projects the complete public vacancy description without application state', async () => {
    const vacancy = await createInMemoryJobsRepository(
      fixture,
    ).findPublicVacancy(fixture.ids.openVacancy, null, now)
    if (!vacancy) throw new Error('Public Jobs fixture is missing.')

    const projection = createJobsSearchProjection(municipalityId, vacancy)

    expect(projection).toMatchObject({
      id: `${municipalityId}_${vacancy.id}`,
      featureKey: 'jobs',
      recordId: vacancy.id,
      path: `/jobs/show/${vacancy.id}`,
      title: vacancy.title,
      summary: `${vacancy.category.name} · Повна зайнятість`,
      publishedAtUnix: Math.floor(Date.parse(vacancy.createdAt) / 1_000),
      sourceVersion: Date.parse(vacancy.updatedAt),
    })
    expect(projection.text).toContain(
      'Досвід із повністю вигаданими муніципальними сценаріями',
    )
    expect(projection.text).toContain('Заробітна плата: 3000000000')
    expect(projection.text).toContain(
      vacancy.owner.kind === 'community-structure-unit'
        ? vacancy.owner.unit.label
        : vacancy.owner.enterprise.title,
    )
  })

  it('never copies applications, applicant profiles, resumes, or private objects', async () => {
    const repository = createInMemoryJobsRepository(fixture)
    const projections = await loadJobsSearchProjections(
      repository,
      municipalityId,
      now,
    )
    const serialized = JSON.stringify(projections)

    for (const application of fixture.applications) {
      expect(serialized).not.toContain(application.applicant.displayName)
      if (application.applicant.email) {
        expect(serialized).not.toContain(application.applicant.email)
      }
      if (application.applicant.phone) {
        expect(serialized).not.toContain(application.applicant.phone)
      }
      if (application.resume.kind === 'text') {
        expect(serialized).not.toContain(application.resume.text)
      } else {
        expect(serialized).not.toContain(application.resume.file.objectId)
      }
    }
    expect(serialized).not.toContain(fixture.ids.resumeObject)
  })

  it('loads all and only repository-public vacancy states', async () => {
    const projections = await loadJobsSearchProjections(
      createInMemoryJobsRepository(fixture),
      municipalityId,
      now,
    )

    expect(projections).toHaveLength(3)
    expect(
      projections.some(({ recordId }) => recordId === fixture.ids.draftVacancy),
    ).toBe(false)
    expect(
      projections.some(
        ({ recordId }) => recordId === fixture.ids.archivedVacancy,
      ),
    ).toBe(true)
  })

  it('re-reads visibility and removes stale draft records', async () => {
    const client = createClient()

    await expect(
      syncJobsSearchProjection({
        client,
        municipalityId,
        now,
        recordId: fixture.ids.draftVacancy,
        repository: createInMemoryJobsRepository(fixture),
      }),
    ).resolves.toEqual({
      action: 'deleted',
      recordId: fixture.ids.draftVacancy,
    })
    expect(client.deleteDocuments).toHaveBeenCalledWith(
      'jobs',
      [`${municipalityId}_${fixture.ids.draftVacancy}`],
      1,
    )
  })

  it('atomically rebuilds a sorted multi-municipality index at one clock', async () => {
    const secondFixture = createJobsTestFixture(
      secondMunicipalityId,
      'Вигадана громада Веселка',
      {
        id: '00000000-0000-4000-8000-000000009101',
        label: 'Неіснуючий тестовий округ Веселки',
      },
      seededAt,
    )
    const client = createClient()

    await expect(
      rebuildJobsSearchIndex({
        client,
        generation: 'testseed_20260801',
        municipalities: [
          {
            id: municipalityId,
            repository: createInMemoryJobsRepository(fixture),
          },
          {
            id: secondMunicipalityId,
            repository: createInMemoryJobsRepository(secondFixture),
          },
        ],
        now,
      }),
    ).resolves.toMatchObject({
      liveIndexUid: 'dosvit_jobs_v1',
      indexedDocuments: 5,
    })
    const request = client.rebuildFeatureIndex.mock.calls[0]?.[0]
    expect(request?.documents.map((document) => document.id)).toEqual(
      [...(request?.documents ?? [])]
        .map((document) => document.id)
        .sort((left, right) => left.localeCompare(right)),
    )
  })
})
