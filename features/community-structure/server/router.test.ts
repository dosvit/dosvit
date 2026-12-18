import type { CommunityStructureUnitWrite } from '@dosvit/contracts/community-structure'
import { call } from '@orpc/server'
import { beforeEach, describe, expect, it } from 'vitest'

import { communityStructureFeatureDefinition } from '../definition'
import type { CommunityStructureServerContext } from './context'
import { createInMemoryCommunityStructureRepository } from './in-memory-repository'
import type { InMemoryCommunityStructureRepository } from './repository'
import { communityStructureRouter } from './router'
import { createCommunityStructureTestFixture } from './test-fixture'
import type { StoredCommunityStructureUnit } from './unit-model'

const now = new Date('2026-01-01T12:00:00.000Z')
const municipalityId = '00000000-0000-4000-8000-000000000001'
const organizationId = 'org_test_hromada'
const fixture = createCommunityStructureTestFixture(
  municipalityId,
  'Вигадана тестова громада',
  new Date('2026-01-01T00:00:00.000Z'),
)

const toWrite = (
  unit: StoredCommunityStructureUnit,
): CommunityStructureUnitWrite => {
  const common = {
    slug: unit.slug,
    status: unit.status,
    displayInStructure: unit.displayInStructure,
    sortOrder: unit.sortOrder,
    parentId: unit.parentId,
    phones: [...unit.phones],
    emails: [...unit.emails],
    websites: [...unit.websites],
    address: unit.address,
    addressData: unit.addressData ? { ...unit.addressData } : null,
    schedule: unit.schedule.map((entry) => ({ ...entry })),
    photoObjectId: unit.photo?.id ?? null,
    files: unit.files.map((file) => ({
      id: file.id,
      objectId: file.object.id,
      title: file.title,
      sortOrder: file.sortOrder,
    })),
    reports: unit.reports.map((file) => ({
      id: file.id,
      objectId: file.object.id,
      title: file.title,
      sortOrder: file.sortOrder,
    })),
    relatedDocumentIds: [...unit.relatedDocumentIds],
  }
  if (unit.kind === 'department') {
    return {
      ...common,
      kind: 'department',
      title: unit.title,
      description: unit.description,
      staffLabel: unit.staffLabel,
      edrpou: unit.edrpou,
      managerId: unit.managerId,
    }
  }
  return {
    ...common,
    kind: 'person',
    familyName: unit.familyName,
    givenName: unit.givenName,
    patronymic: unit.patronymic,
    position: unit.position,
    officeStatus: unit.officeStatus,
    departedOn: unit.departedOn,
    displayAfterDeparture: unit.displayAfterDeparture,
    education: unit.education,
    birthDate: unit.birthDate,
    showBirthDate: unit.showBirthDate,
    activities: unit.activities.map((activity) => ({ ...activity })),
    authorities: [...unit.authorities],
    electedTerms: unit.electedTerms.map((term) => ({
      ...term,
      districtAddresses: [...term.districtAddresses],
    })),
  }
}

const actorWith = (scopes: readonly string[]) => ({
  actorId: '00000000-0000-4000-8000-000000000003',
  displayName: 'Вигадана адміністраторка',
  subject: 'user_test_hromada',
  organizationId,
  scopes,
})

let context: CommunityStructureServerContext
let repository: InMemoryCommunityStructureRepository

beforeEach(() => {
  repository = createInMemoryCommunityStructureRepository(fixture)
  context = {
    actor: null,
    municipality: {
      id: municipalityId,
      organizationId,
      enabledFeatureKeys: [communityStructureFeatureDefinition.key],
    },
    requestId: 'request_community_structure_test',
    now,
    communityStructureRepository: repository,
    communityStructureDocumentResolver: {
      async resolvePublicReferences(ids) {
        return ids.map((id) => ({
          id,
          number: 'ТЕСТ-7/2026',
          title: 'Пов’язане тестове рішення',
          type: {
            id: '61000000-0000-4000-8000-000000000001',
            title: 'Рішення',
            color: '#de2329',
            sortOrder: 0,
            isActive: true,
          },
          publicationDate: '2026-01-15',
          publicPath: `/documents/${id}`,
        }))
      },
      async resolveAdminReferences(ids) {
        return this.resolvePublicReferences(ids)
      },
    },
  }
})

describe('Community Structure router', () => {
  it('returns only public hierarchy units and preserves ancestors on search', async () => {
    const tree = await call(communityStructureRouter.tree, {}, { context })
    expect(tree.total).toBe(7)
    expect(JSON.stringify(tree.roots)).not.toContain(
      'neaktyvnyi-testovyi-pidrozdil',
    )

    const searched = await call(
      communityStructureRouter.tree,
      { search: 'Марко' },
      { context },
    )
    expect(searched.total).toBe(1)
    expect(JSON.stringify(searched.roots)).toContain(
      'spetsialist-testovykh-posluh',
    )
    expect(JSON.stringify(searched.roots)).toContain('vykonavchyi-komitet')
  })

  it('does not promote descendants when a parent is hidden from the tree', async () => {
    repository = createInMemoryCommunityStructureRepository({
      units: fixture.units.map((unit) =>
        unit.slug === 'vykonavchyi-komitet'
          ? { ...unit, displayInStructure: false }
          : unit,
      ),
    })
    context = { ...context, communityStructureRepository: repository }

    const tree = await call(communityStructureRouter.tree, {}, { context })
    const serialized = JSON.stringify(tree.roots)
    expect(tree.total).toBe(4)
    expect(serialized).not.toContain('vykonavchyi-komitet')
    expect(serialized).not.toContain('viddil-testovykh-posluh')
    expect(serialized).not.toContain('spetsialist-testovykh-posluh')
  })

  it('publishes explicit current and ended elected terms', async () => {
    const current = await call(
      communityStructureRouter.get,
      { slug: 'deputatka-testovoho-okruhu' },
      { context },
    )
    const ended = await call(
      communityStructureRouter.get,
      { slug: 'zavershena-testova-kadentsiia' },
      { context },
    )

    expect(current.kind).toBe('person')
    expect(
      current.kind === 'person' && current.electedTerms[0]?.isCurrent,
    ).toBe(true)
    expect(ended.kind).toBe('person')
    expect(
      ended.kind === 'person' && ended.electedTerms[0]?.displayAfterEnd,
    ).toBe(true)
    expect(ended.kind === 'person' && ended.electedTerms[0]?.isCurrent).toBe(
      false,
    )
    expect(ended.kind === 'person' && ended.officeStatus).toBe('former')
  })

  it('projects owned media and authoritative related Documents without copies', async () => {
    const head = await call(
      communityStructureRouter.get,
      { slug: 'holova-vyhadanoi-hromady' },
      { context },
    )
    expect(head.photo).toMatchObject({
      originalName: 'голова-тестової-громади.jpg',
      mediaType: 'image/jpeg',
    })
    expect(head.files).toMatchObject([
      {
        title: 'Біографічна довідка',
        object: { mediaType: 'application/pdf' },
      },
    ])
    expect(head.relatedDocuments).toMatchObject([
      { title: 'Пов’язане тестове рішення' },
    ])

    const deputy = await call(
      communityStructureRouter.get,
      { slug: 'deputatka-testovoho-okruhu' },
      { context },
    )
    expect(
      deputy.kind === 'person' && deputy.electedTerms[0]?.party?.title,
    ).toBe('Вигадана тестова партія')
    expect(
      deputy.kind === 'person' && deputy.electedTerms[0]?.commission?.title,
    ).toBe('Комісія з тестових даних')
  })

  it('does not treat a future term as an ended public term', async () => {
    const futurePerson: StoredCommunityStructureUnit = {
      id: '21000000-0000-4000-8000-000000000099',
      kind: 'person',
      slug: 'maibutnia-testova-kadentsiia',
      status: 'active',
      displayInStructure: true,
      sortOrder: 99,
      parentId: null,
      phones: [],
      emails: [],
      websites: [],
      address: null,
      addressData: null,
      schedule: [],
      photo: null,
      files: [],
      reports: [],
      relatedDocumentIds: [],
      familyName: 'Майбутня',
      givenName: 'Каденція',
      patronymic: null,
      position: 'Майбутня тестова депутатка',
      officeStatus: 'current',
      departedOn: null,
      displayAfterDeparture: false,
      education: null,
      birthDate: null,
      showBirthDate: false,
      activities: [],
      authorities: [],
      electedTerms: [
        {
          id: '21000000-0000-4000-8000-000000000098',
          role: 'deputy',
          title: 'Майбутня депутатка',
          officeStatus: 'current',
          startsOn: '2027-01-01',
          endsOn: null,
          displayAfterEnd: true,
          convocation: null,
          districtNumber: null,
          districtAddresses: [],
          partyId: null,
          commissionId: null,
        },
      ],
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    }
    repository = createInMemoryCommunityStructureRepository({
      units: [...fixture.units, futurePerson],
    })
    context = { ...context, communityStructureRepository: repository }

    const tree = await call(communityStructureRouter.tree, {}, { context })
    expect(JSON.stringify(tree.roots)).toContain('maibutnia-testova-kadentsiia')
    expect(
      tree.roots.find(
        (node) => node.unit.slug === 'maibutnia-testova-kadentsiia',
      )?.unit.departureLabel,
    ).toBeNull()
    const detail = await call(
      communityStructureRouter.get,
      { slug: futurePerson.slug },
      { context },
    )
    expect(detail.kind === 'person' && detail.electedTerms).toEqual([])
  })

  it('hides every procedure when the feature is disabled', async () => {
    context = {
      ...context,
      municipality: { ...context.municipality, enabledFeatureKeys: [] },
    }
    await expect(
      call(communityStructureRouter.tree, {}, { context }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('requires municipality-scoped read permission for administration', async () => {
    await expect(
      call(
        communityStructureRouter.admin.list,
        { page: 1, pageSize: 20 },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED' })

    context = {
      ...context,
      actor: {
        ...actorWith([communityStructureFeatureDefinition.permissions.read]),
        organizationId: 'org_other_hromada',
      },
    }
    await expect(
      call(
        communityStructureRouter.admin.list,
        { page: 1, pageSize: 20 },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  it('creates and audits a department with stable request attribution', async () => {
    context = {
      ...context,
      actor: actorWith([communityStructureFeatureDefinition.permissions.write]),
    }
    const parent = fixture.units.find(
      (unit) => unit.slug === 'vykonavchyi-komitet',
    )
    if (!parent) {
      throw new Error('Fixture parent is missing')
    }

    const created = await call(
      communityStructureRouter.admin.create,
      {
        kind: 'department',
        slug: 'novyi-testovyi-pidrozdil',
        status: 'active',
        displayInStructure: true,
        sortOrder: 80,
        parentId: parent.id,
        phones: [],
        emails: ['new-department@example.test'],
        websites: [],
        address: null,
        addressData: null,
        schedule: [],
        photoObjectId: null,
        files: [],
        reports: [],
        relatedDocumentIds: [],
        title: 'Новий тестовий підрозділ',
        description: null,
        staffLabel: null,
        edrpou: null,
        managerId: null,
      },
      { context },
    )

    expect(created.slug).toBe('novyi-testovyi-pidrozdil')
    expect(repository.listAuditEvents()).toMatchObject([
      {
        actor: {
          id: '00000000-0000-4000-8000-000000000003',
          municipalityId,
          organizationId,
        },
        requestId: context.requestId,
        action: 'community-structure.unit.created',
        target: { id: created.id },
      },
    ])
  })

  it('guards object ownership and readiness on unit writes', async () => {
    context = {
      ...context,
      actor: actorWith([communityStructureFeatureDefinition.permissions.write]),
    }
    await expect(
      call(
        communityStructureRouter.admin.create,
        {
          kind: 'department',
          slug: 'pidrozdil-z-nevidomym-failom',
          status: 'inactive',
          displayInStructure: false,
          sortOrder: 500,
          parentId: null,
          phones: [],
          emails: [],
          websites: [],
          address: null,
          addressData: null,
          schedule: [],
          photoObjectId: '21000000-0000-4000-8000-000000009999',
          files: [],
          reports: [],
          relatedDocumentIds: [],
          title: 'Підрозділ з невідомим файлом',
          description: null,
          staffLabel: null,
          edrpou: null,
          managerId: null,
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
  })

  it('administers dictionaries under a dedicated scope and protects in-use values', async () => {
    context = {
      ...context,
      actor: actorWith([communityStructureFeatureDefinition.permissions.write]),
    }
    await expect(
      call(
        communityStructureRouter.admin.dictionaries.create,
        { kind: 'party', value: { title: 'Ще одна вигадана партія' } },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })

    context = {
      ...context,
      actor: actorWith([
        communityStructureFeatureDefinition.permissions.read,
        communityStructureFeatureDefinition.permissions.dictionaries,
      ]),
    }
    const created = await call(
      communityStructureRouter.admin.dictionaries.create,
      { kind: 'party', value: { title: 'Ще одна вигадана партія' } },
      { context },
    )
    expect(created.title).toBe('Ще одна вигадана партія')
    await expect(
      call(
        communityStructureRouter.admin.dictionaries.remove,
        { kind: 'party', id: fixture.parties[0]!.id },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
    await expect(
      call(
        communityStructureRouter.admin.dictionaries.remove,
        { kind: 'party', id: created.id },
        { context },
      ),
    ).resolves.toEqual({ id: created.id })
  })

  it('rejects deactivation while active children still depend on a unit', async () => {
    context = {
      ...context,
      actor: actorWith([communityStructureFeatureDefinition.permissions.write]),
    }
    const executive = fixture.units.find(
      (unit) => unit.slug === 'vykonavchyi-komitet',
    )
    if (!executive) {
      throw new Error('Fixture executive unit is missing')
    }

    await expect(
      call(
        communityStructureRouter.admin.update,
        {
          id: executive.id,
          unit: { ...toWrite(executive), status: 'inactive' },
        },
        { context },
      ),
    ).rejects.toMatchObject({
      code: 'CONFLICT',
      message: expect.stringMatching(/hierarchy/u),
    })
    expect(repository.listAuditEvents()).toHaveLength(0)
  })

  it('rejects deactivation while an active department names the person as manager', async () => {
    context = {
      ...context,
      actor: actorWith([communityStructureFeatureDefinition.permissions.write]),
    }
    const specialist = fixture.units.find(
      (unit) => unit.slug === 'spetsialist-testovykh-posluh',
    )
    if (!specialist) {
      throw new Error('Fixture specialist is missing')
    }

    await expect(
      call(
        communityStructureRouter.admin.update,
        {
          id: specialist.id,
          unit: { ...toWrite(specialist), status: 'inactive' },
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })

    if (specialist.kind !== 'person') {
      throw new Error('Fixture specialist must be a person')
    }
    const specialistWrite = toWrite(specialist)
    if (specialistWrite.kind !== 'person') {
      throw new Error('Fixture specialist write shape must be a person')
    }
    await expect(
      call(
        communityStructureRouter.admin.update,
        {
          id: specialist.id,
          unit: {
            ...specialistWrite,
            officeStatus: 'former',
            displayAfterDeparture: true,
          },
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
  })

  it('rejects overlapping community-head terms', async () => {
    context = {
      ...context,
      actor: actorWith([communityStructureFeatureDefinition.permissions.write]),
    }

    await expect(
      call(
        communityStructureRouter.admin.create,
        {
          kind: 'person',
          slug: 'druhyi-testovyi-holova',
          status: 'active',
          displayInStructure: true,
          sortOrder: 100,
          parentId: null,
          phones: [],
          emails: [],
          websites: [],
          address: null,
          addressData: null,
          schedule: [],
          photoObjectId: null,
          files: [],
          reports: [],
          relatedDocumentIds: [],
          familyName: 'Другий',
          givenName: 'Голова',
          patronymic: null,
          position: 'Інший тестовий голова',
          officeStatus: 'current',
          departedOn: null,
          displayAfterDeparture: false,
          education: null,
          birthDate: null,
          showBirthDate: false,
          activities: [],
          authorities: [],
          electedTerms: [
            {
              role: 'community-head',
              title: 'Голова громади',
              officeStatus: 'current',
              startsOn: '2027-01-01',
              endsOn: null,
              displayAfterEnd: false,
              convocation: null,
              districtNumber: null,
              districtAddresses: [],
              partyId: null,
              commissionId: null,
            },
          ],
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
  })

  it('keeps the person/department kind immutable', async () => {
    context = {
      ...context,
      actor: actorWith([communityStructureFeatureDefinition.permissions.write]),
    }
    const specialist = fixture.units.find(
      (unit) => unit.slug === 'spetsialist-testovykh-posluh',
    )
    if (!specialist) {
      throw new Error('Fixture specialist is missing')
    }

    await expect(
      call(
        communityStructureRouter.admin.update,
        {
          id: specialist.id,
          unit: {
            kind: 'department',
            slug: specialist.slug,
            status: specialist.status,
            displayInStructure: specialist.displayInStructure,
            sortOrder: specialist.sortOrder,
            parentId: specialist.parentId,
            phones: [],
            emails: [],
            websites: [],
            address: null,
            addressData: null,
            schedule: [],
            photoObjectId: null,
            files: [],
            reports: [],
            relatedDocumentIds: [],
            title: 'Неприпустима зміна типу',
            description: null,
            staffLabel: null,
            edrpou: null,
            managerId: null,
          },
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
  })
})
