import { call } from '@orpc/server'
import { beforeEach, describe, expect, it } from 'vitest'

import { prozorroTendersFeatureDefinition } from '../definition'
import type { ProzorroTendersServerContext } from './context'
import { createInMemoryProzorroTendersRepository } from './in-memory-repository'
import type { InMemoryProzorroTendersRepository } from './repository'
import { prozorroTendersRouter } from './router'
import { createProzorroTendersTestFixture } from './test-fixture'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const organizationId = 'org_test_hromada'
const fixture = createProzorroTendersTestFixture(
  municipalityId,
  'Вигадана тестова громада',
  new Date('2026-01-01T00:00:00.000Z'),
)

const actorWith = (scopes: readonly string[]) => ({
  actorId: '97000000-0000-4000-8000-000000000099',
  displayName: 'Вигадана адміністраторка',
  subject: 'fictional-admin',
  organizationId,
  scopes,
})

let repository: InMemoryProzorroTendersRepository
let context: ProzorroTendersServerContext

beforeEach(() => {
  repository = createInMemoryProzorroTendersRepository(fixture)
  context = {
    actor: null,
    municipality: {
      id: municipalityId,
      organizationId,
      enabledFeatureKeys: [prozorroTendersFeatureDefinition.key],
    },
    requestId: 'request-prozorro-router',
    now: new Date('2026-01-02T00:00:00.000Z'),
    prozorroTendersRepository: repository,
  }
})

describe('Prozorro Tenders router', () => {
  it('serves the current imported read model publicly', async () => {
    const list = await call(
      prozorroTendersRouter.public.list,
      {
        page: 1,
        pageSize: 50,
        sort: 'source-modified-desc',
        ownerIds: [],
        edrpous: [],
        statuses: [],
        statusGroups: [],
        procurementMethodTypes: [],
      },
      { context },
    )
    expect(list.total).toBe(2)
    expect(list.items[0]).not.toHaveProperty('sourcePayloadSha256')
  })

  it('returns not found when the municipality disabled the feature', async () => {
    context = {
      ...context,
      municipality: { ...context.municipality, enabledFeatureKeys: [] },
    }
    await expect(
      call(prozorroTendersRouter.public.facets, {}, { context }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND', status: 404 })
  })

  it('requires same-organization admin read permission', async () => {
    context = {
      ...context,
      actor: actorWith([]),
    }
    await expect(
      call(prozorroTendersRouter.admin.overview, {}, { context }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN', status: 403 })

    context = {
      ...context,
      actor: actorWith([
        prozorroTendersFeatureDefinition.permissions.readAdmin,
      ]),
    }
    await expect(
      call(prozorroTendersRouter.admin.overview, {}, { context }),
    ).resolves.toMatchObject({ currentTenderCount: 2, retainedTenderCount: 1 })
  })

  it('uses optimistic revisions and audits settings writes', async () => {
    context = {
      ...context,
      actor: actorWith([
        prozorroTendersFeatureDefinition.permissions.configure,
      ]),
    }
    await expect(
      call(
        prozorroTendersRouter.admin.updateSettings,
        { expectedRevision: 0, relatedDocumentsTagId: null },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT', status: 409 })

    const updated = await call(
      prozorroTendersRouter.admin.updateSettings,
      {
        expectedRevision: fixture.settings.revision,
        relatedDocumentsTagId: null,
      },
      { context },
    )
    expect(updated.revision).toBe(2)
    expect(repository.listSettingsAuditEvents()).toHaveLength(1)
  })
})
