import { call } from '@orpc/server'
import { describe, expect, it } from 'vitest'

import { linksFeatureDefinition } from '../definition'
import type { LinksServerContext } from './context'
import { createInMemoryLinksRepository } from './in-memory-repository'
import { linksRouter } from './router'
import { createLinksTestFixture } from './test-fixture'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const fixture = createLinksTestFixture(municipalityId, 'Тестова громада')
const createdId = '61000000-0000-4000-8000-000000000099'
const firstFixtureLink = fixture.links[0]
const secondFixtureLink = fixture.links[1]
if (!firstFixtureLink || !secondFixtureLink) {
  throw new Error('Links fixture must contain two public rows')
}

const createContext = (
  scopes: readonly string[] | null,
  enabledFeatureKeys: readonly string[] = [linksFeatureDefinition.key],
): LinksServerContext => ({
  actor: scopes
    ? {
        actorId: '00000000-0000-4000-8000-000000000003',
        displayName: 'Вигадана адміністраторка',
        subject: 'test-user',
        organizationId: 'org_test_hromada',
        scopes,
      }
    : null,
  municipality: {
    id: municipalityId,
    organizationId: 'org_test_hromada',
    enabledFeatureKeys,
  },
  requestId: 'links-router-test',
  now: new Date('2026-02-01T12:00:00.000Z'),
  linksRepository: createInMemoryLinksRepository(fixture.links),
})

describe('Links router', () => {
  it('returns only active links in deterministic public shape', async () => {
    const result = await call(
      linksRouter.list,
      {},
      {
        context: createContext(null),
      },
    )

    expect(result).toHaveLength(2)
    expect(result.map((link) => link.id)).toEqual([
      firstFixtureLink.id,
      secondFixtureLink.id,
    ])
    expect(result[0]).not.toHaveProperty('isActive')
    expect(result[0]).not.toHaveProperty('createdAt')
    expect(result[0]).not.toHaveProperty('updatedAt')
  })

  it('allows read-scoped administrators to inspect inactive rows', async () => {
    const result = await call(
      linksRouter.admin.list,
      {},
      {
        context: createContext([linksFeatureDefinition.permissions.read]),
      },
    )

    expect(result).toEqual(fixture.links)
    expect(result.filter((link) => !link.isActive)).toHaveLength(1)
  })

  it('keeps content, activation, and removal as explicit audited operations', async () => {
    const repository = createInMemoryLinksRepository(
      fixture.links,
      undefined,
      () => createdId,
    )
    const context: LinksServerContext = {
      ...createContext([linksFeatureDefinition.permissions.write]),
      linksRepository: repository,
    }

    const created = await call(
      linksRouter.admin.create,
      {
        label: 'Новий тестовий сервіс',
        url: 'https://new-service.example.test/path',
        colorToken: 'BrightBlue',
        isActive: false,
      },
      { context },
    )
    expect(created).toMatchObject({ id: createdId, isActive: false })

    const updated = await call(
      linksRouter.admin.update,
      {
        id: createdId,
        label: 'Оновлений тестовий сервіс',
        url: 'http://updated-service.example.test/path',
        colorToken: 'GreenSoft',
      },
      { context },
    )
    expect(updated).toMatchObject({
      id: createdId,
      label: 'Оновлений тестовий сервіс',
      isActive: false,
    })

    const activated = await call(
      linksRouter.admin.setActive,
      { id: createdId, isActive: true },
      { context },
    )
    expect(activated.isActive).toBe(true)
    await expect(
      call(linksRouter.list, {}, { context }),
    ).resolves.toContainEqual({
      id: createdId,
      label: activated.label,
      url: activated.url,
      colorToken: activated.colorToken,
    })

    await expect(
      call(linksRouter.admin.remove, { id: createdId }, { context }),
    ).resolves.toEqual({ id: createdId })
    expect(repository.listAuditEvents().map((event) => event.action)).toEqual([
      'links.link.created',
      'links.link.updated',
      'links.link.activation-changed',
      'links.link.removed',
    ])
  })

  it.each([
    ['update', linksRouter.admin.update],
    ['setActive', linksRouter.admin.setActive],
    ['remove', linksRouter.admin.remove],
  ] as const)(
    'returns not found from %s for an unknown row',
    async (_, procedure) => {
      const context = createContext([linksFeatureDefinition.permissions.write])
      const id = '61000000-0000-4000-8000-000000000098'
      const input =
        procedure === linksRouter.admin.update
          ? {
              id,
              label: 'Невідоме посилання',
              url: 'https://unknown.example.test',
              colorToken: 'Blue' as const,
            }
          : procedure === linksRouter.admin.setActive
            ? { id, isActive: true }
            : { id }

      await expect(
        call(
          procedure as typeof linksRouter.admin.remove,
          input as { id: string },
          { context },
        ),
      ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    },
  )

  it('enforces distinct read and write scopes', async () => {
    await expect(
      call(
        linksRouter.admin.list,
        {},
        {
          context: createContext([linksFeatureDefinition.permissions.write]),
        },
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(
      call(
        linksRouter.admin.create,
        {
          label: 'Недозволене посилання',
          url: 'https://forbidden.example.test',
          colorToken: 'RedLight',
          isActive: true,
        },
        {
          context: createContext([linksFeatureDefinition.permissions.read]),
        },
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  it('requires authentication and matching municipality organization', async () => {
    await expect(
      call(linksRouter.admin.list, {}, { context: createContext(null) }),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED' })

    const context = createContext([linksFeatureDefinition.permissions.read])
    if (!context.actor) {
      throw new Error('Scoped Links context must include an actor')
    }
    const mismatched: LinksServerContext = {
      ...context,
      actor: {
        ...context.actor,
        organizationId: 'org_other_hromada',
      },
    }
    await expect(
      call(linksRouter.admin.list, {}, { context: mismatched }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  it('hides every procedure when Links is disabled', async () => {
    await expect(
      call(linksRouter.list, {}, { context: createContext(null, []) }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(
      call(
        linksRouter.admin.list,
        {},
        {
          context: createContext([linksFeatureDefinition.permissions.read], []),
        },
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('does not expose admin state through the repository public projection', async () => {
    const context = createContext(null)
    const result: unknown[] = await call(linksRouter.list, {}, { context })
    expect(
      result.every(
        (link) =>
          typeof link === 'object' &&
          link !== null &&
          !('isActive' in link) &&
          !('createdAt' in link),
      ),
    ).toBe(true)
  })
})
