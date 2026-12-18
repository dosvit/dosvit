import { call } from '@orpc/server'
import { describe, expect, it } from 'vitest'

import { landingFeatureDefinition } from '../definition'
import type { LandingServerContext } from './context'
import { createInMemoryLandingRepository } from './in-memory-repository'
import { landingRouter } from './router'
import { createLandingTestFixture } from './test-fixture'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const fixture = createLandingTestFixture(
  municipalityId,
  'Тестова громада',
  new Date('2026-01-01T08:00:00.000Z'),
)
const availableFeatureKeys = [
  'landing',
  'community-structure',
  'news',
  'documents',
  'calendar',
  'links',
  'survey',
] as const

const createContext = (
  scopes: readonly string[] | null,
  enabledFeatureKeys: readonly string[] = [
    'landing',
    'community-structure',
    'news',
    'documents',
    'calendar',
    'links',
  ],
): LandingServerContext => ({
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
    availableFeatureKeys,
  },
  requestId: 'landing-router-test',
  now: new Date('2026-02-01T12:00:00.000Z'),
  landingRepository: createInMemoryLandingRepository(fixture),
  landingCurrentHead: {
    async getCurrentHead() {
      return fixture.communityHead
    },
  },
})

describe('Landing router', () => {
  it('builds the anonymous page from active local content and enabled owners', async () => {
    const page = await call(
      landingRouter.page,
      {},
      { context: createContext(null) },
    )

    expect(page.communityHead).toEqual(fixture.communityHead)
    expect(page.shortcuts).toHaveLength(4)
    expect(
      page.sections.map((section) => section.contributionKey),
    ).not.toContain('survey.latest-surveys')
    expect(page.partners.every((partner) => !('isActive' in partner))).toBe(
      true,
    )
    expect(page.usefulLinks).toHaveLength(2)
  })

  it('allows read scope to inspect dormant and inactive rows', async () => {
    const editor = await call(
      landingRouter.admin.getEditor,
      {},
      {
        context: createContext([landingFeatureDefinition.permissions.read]),
      },
    )

    expect(editor.sections.map((section) => section.contributionKey)).toContain(
      'survey.latest-surveys',
    )
    expect(editor.partners.some((partner) => !partner.isActive)).toBe(true)
    expect(editor.usefulLinks.some((link) => !link.isActive)).toBe(true)
  })

  it('keeps dormant compiled shortcut keys but rejects unknown and self keys', async () => {
    const context = createContext([landingFeatureDefinition.permissions.write])

    await expect(
      call(
        landingRouter.admin.shortcuts.replace,
        { featureKeys: ['news', 'survey', 'documents'] },
        { context },
      ),
    ).resolves.toMatchObject({
      1: { featureKey: 'survey' },
    })

    await expect(
      call(
        landingRouter.admin.shortcuts.replace,
        { featureKeys: ['news', 'unknown-feature'] },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
    await expect(
      call(
        landingRouter.admin.shortcuts.replace,
        { featureKeys: ['landing'] },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
  })

  it('maps missing rows and incomplete orders to standard oRPC errors', async () => {
    const context = createContext([landingFeatureDefinition.permissions.write])

    await expect(
      call(
        landingRouter.admin.informers.update,
        {
          id: '91000000-0000-4000-8000-000000000099',
          value: '1',
          title: 'Невідомий інформер',
          description: null,
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })

    await expect(
      call(
        landingRouter.admin.partners.reorder,
        { orderedIds: [fixture.partners[0]?.id ?? ''] },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
  })

  it('enforces enabled feature, authentication, organization, and scopes', async () => {
    await expect(
      call(landingRouter.page, {}, { context: createContext(null, ['news']) }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })

    await expect(
      call(landingRouter.admin.getEditor, {}, { context: createContext(null) }),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED' })

    await expect(
      call(
        landingRouter.admin.getEditor,
        {},
        {
          context: createContext([landingFeatureDefinition.permissions.write]),
        },
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })

    const context = createContext([landingFeatureDefinition.permissions.read])
    if (!context.actor) {
      throw new Error('Scoped Landing context must include an actor')
    }
    await expect(
      call(
        landingRouter.admin.getEditor,
        {},
        {
          context: {
            ...context,
            actor: { ...context.actor, organizationId: 'org_other_hromada' },
          },
        },
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })
})
