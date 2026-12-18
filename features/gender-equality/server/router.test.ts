import { call } from '@orpc/server'
import { beforeEach, describe, expect, it } from 'vitest'

import { genderEqualityFeatureDefinition } from '../definition'
import type { GenderEqualityServerContext } from './context'
import { createInMemoryGenderEqualityRepository } from './in-memory-repository'
import type { InMemoryGenderEqualityRepository } from './repository'
import { genderEqualityRouter } from './router'
import { createGenderEqualityTestFixture } from './test-fixture'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const organizationId = 'org_test_hromada'
const fixture = createGenderEqualityTestFixture(
  municipalityId,
  'Вигадана тестова громада',
  new Date('2026-01-01T00:00:00.000Z'),
)

const actorWith = (
  scopes: readonly string[],
  organization = organizationId,
) => ({
  actorId: '97000000-0000-4000-8000-000000000099',
  displayName: 'Вигадана адміністраторка',
  subject: 'fictional-admin',
  organizationId: organization,
  scopes,
})

let repository: InMemoryGenderEqualityRepository
let context: GenderEqualityServerContext

beforeEach(() => {
  repository = createInMemoryGenderEqualityRepository(fixture)
  context = {
    actor: null,
    municipality: {
      id: municipalityId,
      organizationId,
      enabledFeatureKeys: [
        genderEqualityFeatureDefinition.key,
        'news',
        'documents',
      ],
    },
    requestId: 'request-gender-equality-router',
    now: new Date('2026-01-02T00:00:00.000Z'),
    genderEqualityRepository: repository,
  }
})

describe('Gender Equality router', () => {
  it('returns only published sections and enabled related features publicly', async () => {
    const result = await call(
      genderEqualityRouter.public.content,
      {},
      { context },
    )
    expect(result.sections).toHaveLength(8)
    expect(result.sections.every((section) => !('body' in section))).toBe(true)
    expect(result.relatedNews).toHaveLength(1)
    expect(result.relatedDocuments).toHaveLength(1)

    context = {
      ...context,
      municipality: {
        ...context.municipality,
        enabledFeatureKeys: [genderEqualityFeatureDefinition.key],
      },
    }
    const withoutDependencies = await call(
      genderEqualityRouter.public.content,
      {},
      { context },
    )
    expect(withoutDependencies.relatedNews).toEqual([])
    expect(withoutDependencies.relatedDocuments).toEqual([])
  })

  it('returns not found when the municipality disabled the feature', async () => {
    context = {
      ...context,
      municipality: { ...context.municipality, enabledFeatureKeys: [] },
    }
    await expect(
      call(genderEqualityRouter.public.content, {}, { context }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND', status: 404 })
  })

  it('requires both scope and same-organization membership for admin reads', async () => {
    context = { ...context, actor: actorWith([]) }
    await expect(
      call(genderEqualityRouter.admin.overview, {}, { context }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN', status: 403 })

    context = {
      ...context,
      actor: actorWith(
        [genderEqualityFeatureDefinition.permissions.read],
        'org_other',
      ),
    }
    await expect(
      call(genderEqualityRouter.admin.overview, {}, { context }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN', status: 403 })
  })

  it('sanitizes, revises, and audits section writes without logging body text', async () => {
    context = {
      ...context,
      actor: actorWith([genderEqualityFeatureDefinition.permissions.write]),
    }
    const section = fixture.sections[0]
    if (!section) {
      throw new Error('Fixture section is missing.')
    }
    const marker = 'Новий вигаданий текст, який не належить до аудиту.'
    const updated = await call(
      genderEqualityRouter.admin.updateSection,
      {
        key: section.key,
        body: {
          type: 'doc',
          content: [
            { type: 'paragraph', content: [{ type: 'text', text: marker }] },
          ],
        },
        isPublished: false,
        expectedRevision: section.revision,
      },
      { context },
    )
    expect(updated.revision).toBe(section.revision + 1)
    expect(updated.bodyHtml).toContain(marker)
    const [event] = repository.listAuditEvents()
    expect(event?.details.changedFields).toEqual(['body', 'isPublished'])
    expect(JSON.stringify(event)).not.toContain(marker)

    await expect(
      call(
        genderEqualityRouter.admin.updateSection,
        {
          key: section.key,
          body: section.body,
          isPublished: true,
          expectedRevision: section.revision,
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT', status: 409 })
  })

  it('rejects missing tag references and new assignments to disabled dependencies', async () => {
    context = {
      ...context,
      actor: actorWith([genderEqualityFeatureDefinition.permissions.write]),
    }
    await expect(
      call(
        genderEqualityRouter.admin.updateSettings,
        {
          newsTagId: 'aaaaaaaa-0000-4000-8000-000000000001',
          documentsTagId: fixture.settings.documentsTagId,
          expectedRevision: fixture.settings.revision,
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT', status: 409 })

    context = {
      ...context,
      municipality: {
        ...context.municipality,
        enabledFeatureKeys: [genderEqualityFeatureDefinition.key, 'documents'],
      },
    }
    await expect(
      call(
        genderEqualityRouter.admin.updateSettings,
        {
          newsTagId: null,
          documentsTagId: fixture.settings.documentsTagId,
          expectedRevision: fixture.settings.revision,
        },
        { context },
      ),
    ).resolves.toMatchObject({ newsTagId: null, revision: 2 })
  })
})
