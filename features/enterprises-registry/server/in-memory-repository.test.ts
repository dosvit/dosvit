import { describe, expect, it } from 'vitest'
import { createInMemoryEnterprisesRegistryRepository } from './in-memory-repository'
import type { EnterprisesRegistryMutation } from './repository'
import { createEnterprisesRegistryTestFixture } from './test-fixture'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const fixture = createEnterprisesRegistryTestFixture(
  municipalityId,
  'Вигадана тестова громада',
  new Date('2026-01-01T00:00:00.000Z'),
)
const mutation: EnterprisesRegistryMutation = {
  actor: {
    id: '00000000-0000-4000-8000-000000000003',
    municipalityId,
    subject: 'user_test_hromada',
    organizationId: 'org_test_hromada',
    displayName: 'Вигадана адміністраторка',
  },
  requestId: 'request_enterprise_repository_test',
  occurredAt: new Date('2026-02-01T12:00:00.000Z'),
}

describe('in-memory Enterprises Registry repository', () => {
  it('combines search and explicit filter arrays without leaking inactive rows', async () => {
    const repository = createInMemoryEnterprisesRegistryRepository(fixture)
    const active = fixture.enterprises[0]
    if (!active) {
      throw new Error('Active fixture enterprise is missing')
    }

    const found = await repository.listPublic({
      page: 1,
      pageSize: 20,
      search: '00000000',
      sectorIds: [active.sector.id],
      ownershipTypeIds: [active.ownershipType.id],
      territorialUnitIds: [active.territorialUnitId],
    })
    const missing = await repository.listPublic({
      page: 1,
      pageSize: 20,
      search: '00000000',
      sectorIds: [fixture.sectors[1]?.id ?? crypto.randomUUID()],
      ownershipTypeIds: [],
      territorialUnitIds: [],
    })

    expect(found.items.map((enterprise) => enterprise.id)).toEqual([active.id])
    expect(missing.total).toBe(0)
  })

  it('resolves stable references with lifecycle state but no copied details', async () => {
    const repository = createInMemoryEnterprisesRegistryRepository(fixture)
    const references = await repository.resolveReferences(
      fixture.enterprises.map((enterprise) => enterprise.id),
    )

    expect(references).toHaveLength(2)
    expect(references.map((reference) => reference.status).sort()).toEqual([
      'active',
      'inactive',
    ])
    expect(Object.keys(references[0] ?? {}).sort()).toEqual([
      'id',
      'publicPath',
      'slug',
      'status',
      'title',
    ])
  })

  it('requires an exact dictionary reorder and audits only accepted order', async () => {
    const repository = createInMemoryEnterprisesRegistryRepository(fixture)
    const firstId = fixture.sectors[0]?.id
    const secondId = fixture.sectors[1]?.id
    if (!firstId || !secondId) {
      throw new Error('Sector fixture is incomplete')
    }

    await expect(
      repository.reorderSectors([firstId], mutation),
    ).resolves.toEqual({ kind: 'order-conflict' })
    expect(repository.listAuditEvents()).toEqual([])

    await expect(
      repository.reorderSectors([secondId, firstId], mutation),
    ).resolves.toMatchObject({
      kind: 'saved',
      sectors: [{ id: secondId }, { id: firstId }],
    })
    expect(repository.listAuditEvents()[0]?.action).toBe(
      'enterprises-registry.sectors.reordered',
    )
  })

  it('cannot move schedule or offering IDs between enterprise aggregates', async () => {
    const repository = createInMemoryEnterprisesRegistryRepository(fixture)
    const owner = fixture.enterprises[0]
    const target = fixture.enterprises[1]
    const ownedSchedule = owner?.schedule[0]
    const ownedOffering = owner?.offerings[0]
    if (!owner || !target || !ownedSchedule || !ownedOffering) {
      throw new Error('Nested enterprise fixture is incomplete')
    }

    const result = await repository.update(
      target.id,
      {
        slug: target.slug,
        title: target.title,
        sectorId: target.sector.id,
        ownershipTypeId: target.ownershipType.id,
        propertyType: target.propertyType,
        edrpou: target.edrpou,
        employeeCount: target.employeeCount,
        managerName: target.managerName,
        description: target.description,
        phones: [...target.phones],
        emails: [...target.emails],
        website: target.website,
        address: { ...target.address },
        schedule: [
          {
            id: ownedSchedule.id,
            label: 'Чужий графік',
            workingHours: '00:00–00:01',
            breakHours: null,
            sortOrder: 10,
          },
        ],
        offerings: [
          {
            id: ownedOffering.id,
            kind: 'service',
            status: 'active',
            title: 'Чужа пропозиція',
            description: null,
            sortOrder: 10,
          },
        ],
        mainImage: null,
        gallery: [],
        attachments: [],
        relatedDocumentIds: [],
      },
      mutation,
    )

    expect(result).toEqual({ kind: 'invalid-state' })
    expect(repository.listAuditEvents()).toEqual([])
    const unchangedOwner = await repository.findAdmin(owner.id)
    const unchangedTarget = await repository.findAdmin(target.id)
    expect(unchangedOwner?.schedule.map(({ id }) => id)).toContain(
      ownedSchedule.id,
    )
    expect(unchangedOwner?.offerings.map(({ id }) => id)).toContain(
      ownedOffering.id,
    )
    expect(unchangedTarget?.schedule).toEqual([])
    expect(unchangedTarget?.offerings).toEqual([])
  })
})
