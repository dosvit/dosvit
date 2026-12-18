import { describe, expect, it } from 'vitest'

import { createInMemoryLinksRepository } from './in-memory-repository'
import type { LinksMutation } from './repository'
import { createLinksTestFixture } from './test-fixture'

const fixture = createLinksTestFixture(
  '00000000-0000-4000-8000-000000000001',
  'Тестова громада',
)
const firstFixtureLink = fixture.links[0]
if (!firstFixtureLink) {
  throw new Error('Links fixture must contain its first row')
}

const mutation: LinksMutation = {
  actor: {
    id: '00000000-0000-4000-8000-000000000003',
    municipalityId: '00000000-0000-4000-8000-000000000001',
    subject: 'test-user',
    organizationId: 'org_test_hromada',
    displayName: 'Вигадана адміністраторка',
  },
  requestId: 'links-repository-test',
  occurredAt: new Date('2026-02-01T12:00:00.000Z'),
}

describe('in-memory Links repository', () => {
  it('orders deterministically and projects active public fields only', async () => {
    const repository = createInMemoryLinksRepository(
      [...fixture.links].reverse(),
    )

    await expect(repository.listAdmin()).resolves.toEqual(fixture.links)
    await expect(repository.listPublic()).resolves.toEqual(
      fixture.links.slice(0, 2).map((link) => ({
        id: link.id,
        label: link.label,
        url: link.url,
        colorToken: link.colorToken,
      })),
    )
  })

  it('does not swap state when an audit append fails', async () => {
    const repository = createInMemoryLinksRepository(
      fixture.links,
      async () => {
        throw new Error('injected audit failure')
      },
      () => '61000000-0000-4000-8000-000000000099',
    )

    await expect(
      repository.update(
        firstFixtureLink.id,
        {
          label: 'Зміна, що має відкотитися',
          url: 'https://rollback.example.test',
          colorToken: 'Green',
        },
        mutation,
      ),
    ).rejects.toThrow(/injected audit failure/u)
    await expect(
      repository.create(
        {
          label: 'Також має відкотитися',
          url: 'https://rollback-create.example.test',
          colorToken: 'Blue',
          isActive: true,
        },
        mutation,
      ),
    ).rejects.toThrow(/injected audit failure/u)

    await expect(repository.listAdmin()).resolves.toEqual(fixture.links)
    expect(repository.listAuditEvents()).toEqual([])
  })
})
