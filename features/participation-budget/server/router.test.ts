import { call } from '@orpc/server'
import { beforeEach, describe, expect, it } from 'vitest'

import { participationBudgetFeatureDefinition } from '../definition'
import type { ParticipationBudgetServerContext } from './context'
import { createInMemoryParticipationBudgetRepository } from './in-memory-repository'
import type { InMemoryParticipationBudgetRepository } from './repository'
import { participationBudgetRouter } from './router'
import { createParticipationBudgetTestFixture } from './test-fixture'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const organizationId = 'org_test_hromada'
const fixture = createParticipationBudgetTestFixture(
  municipalityId,
  new Date('2026-01-01T00:00:00.000Z'),
)
const actorWith = (
  scopes: readonly string[],
  organization = organizationId,
) => ({
  actorId: '98000000-0000-4000-8000-000000000099',
  displayName: 'Вигадана адміністраторка',
  subject: 'fictional-admin',
  organizationId: organization,
  scopes,
})

let repository: InMemoryParticipationBudgetRepository
let context: ParticipationBudgetServerContext

beforeEach(() => {
  repository = createInMemoryParticipationBudgetRepository(fixture)
  context = {
    actor: null,
    municipality: {
      id: municipalityId,
      organizationId,
      enabledFeatureKeys: [participationBudgetFeatureDefinition.key],
    },
    requestId: 'request-participation-budget-router',
    now: new Date('2026-01-02T00:00:00.000Z'),
    participationBudgetRepository: repository,
  }
})

describe('Participation Budget router', () => {
  it('serves the cached summary publicly', async () => {
    await expect(
      call(participationBudgetRouter.public.page, {}, { context }),
    ).resolves.toMatchObject({
      presentation: { status: 'cached-summary' },
    })
  })

  it('returns not found when the feature is disabled', async () => {
    context = {
      ...context,
      municipality: { ...context.municipality, enabledFeatureKeys: [] },
    }
    await expect(
      call(participationBudgetRouter.public.page, {}, { context }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND', status: 404 })
  })

  it('requires a same-organization admin scope', async () => {
    context = {
      ...context,
      actor: actorWith(
        [participationBudgetFeatureDefinition.permissions.read],
        'org_other',
      ),
    }
    await expect(
      call(participationBudgetRouter.admin.overview, {}, { context }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN', status: 403 })
  })

  it('maps revision conflicts and audits successful writes', async () => {
    context = {
      ...context,
      actor: actorWith([
        participationBudgetFeatureDefinition.permissions.write,
      ]),
    }
    await expect(
      call(
        participationBudgetRouter.admin.updateSettings,
        { expectedRevision: 999, providerBaseUrl: null },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT', status: 409 })

    const updated = await call(
      participationBudgetRouter.admin.updateSettings,
      {
        expectedRevision: fixture.settings.revision,
        providerBaseUrl: null,
      },
      { context },
    )
    expect(updated).toMatchObject({ providerBaseUrl: null, revision: 3 })
    expect(repository.listAuditEvents()).toHaveLength(1)
  })
})
