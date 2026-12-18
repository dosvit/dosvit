import type {
  PetitionCreateMine,
  PetitionSettingsWrite,
  PetitionWriteDocument,
} from '@dosvit/contracts/petitions'
import type {
  PrivateExportRequest,
  PrivateExportWriter,
} from '@dosvit/private-exports'
import { call } from '@orpc/server'
import { beforeEach, describe, expect, it } from 'vitest'

import { petitionsFeatureDefinition } from '../definition'
import type { PetitionsServerContext } from './context'
import { createInMemoryPetitionsRepository } from './in-memory-repository'
import type { InMemoryPetitionsRepository } from './repository'
import { petitionsRouter } from './router'
import {
  createPetitionsTestFixture,
  type PetitionsTestFixture,
} from './test-fixture'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const sparseMunicipalityId = '00000000-0000-4000-8000-000000000101'
const disabledMunicipalityId = '00000000-0000-4000-8000-000000000201'
const organizationId = 'org_test_hromada'
let exportRequests: PrivateExportRequest[] = []
const privateExportWriter: PrivateExportWriter = {
  create: async (input) => {
    exportRequests.push(input)
    return {
      objectId: '99000000-0000-4000-8000-000000009999',
      url: `https://storage.example.test/${input.filenameBase}.${input.format}?signed=test`,
      filename: `${input.filenameBase}.${input.format}`,
      mediaType:
        input.format === 'csv'
          ? 'text/csv'
          : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      expiresAt: new Date(
        input.generatedAt.getTime() + 5 * 60_000,
      ).toISOString(),
      sizeBytes: 128,
    }
  },
}

const document = (text: string): PetitionWriteDocument => ({
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      content: [{ type: 'text', text }],
    },
  ],
})

const actorWith = (
  actorId: string,
  scopes: readonly string[],
  actorOrganizationId = organizationId,
) => ({
  actorId,
  displayName: `Поточний вигаданий актор ${actorId.slice(-3)}`,
  email: 'current.petitions.actor@example.test',
  phone: '+380000009999',
  subject: `subject_${actorId}`,
  organizationId: actorOrganizationId,
  scopes,
})

const writeFor = (
  fixture: PetitionsTestFixture,
  overrides: Partial<PetitionCreateMine> = {},
): PetitionCreateMine => ({
  title: 'Нова повністю вигадана петиція',
  categoryId: fixture.ids.primaryCategory,
  body: document('Повністю вигаданий зміст нової петиції.'),
  coverObjectId: null,
  gallery: [],
  documents: [],
  ...overrides,
})

let generatedId: number
let fixture: PetitionsTestFixture
let repository: InMemoryPetitionsRepository
let context: PetitionsServerContext

beforeEach(() => {
  generatedId = 1
  exportRequests = []
  fixture = createPetitionsTestFixture(municipalityId)
  repository = createInMemoryPetitionsRepository(fixture, {
    generateId: () =>
      `99000000-0000-4000-8000-${String(generatedId++).padStart(12, '0')}`,
    privateExportWriter,
  })
  context = {
    actor: null,
    municipality: {
      id: municipalityId,
      organizationId,
      enabledFeatureKeys: [petitionsFeatureDefinition.key],
    },
    requestId: 'request_petitions_test',
    now: fixture.clock,
    petitionsRepository: repository,
  }
})

describe('Petitions router', () => {
  it('enforces feature state, authentication, organization, and endpoint scopes', async () => {
    await expect(
      call(petitionsRouter.member.createMine, writeFor(fixture), { context }),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED' })
    await expect(
      call(petitionsRouter.admin.references, {}, { context }),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED' })

    context = {
      ...context,
      actor: actorWith(
        fixture.ids.owner,
        [petitionsFeatureDefinition.permissions.readAdmin],
        'org_other_municipality',
      ),
    }
    await expect(
      call(petitionsRouter.member.listMine, {}, { context }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(
      call(petitionsRouter.admin.references, {}, { context }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })

    context = {
      ...context,
      actor: actorWith(fixture.ids.owner, []),
    }
    await expect(
      call(petitionsRouter.member.createMine, writeFor(fixture), { context }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(
      call(petitionsRouter.admin.references, {}, { context }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  it('uses one privacy-safe public projection and preserves owner-only states', async () => {
    const publicList = await call(petitionsRouter.public.list, {}, { context })
    expect(publicList.items.map(({ id }) => id)).not.toContain(
      fixture.ids.pendingPetition,
    )
    expect(publicList.items.map(({ id }) => id)).not.toContain(
      fixture.ids.rejectedPetition,
    )
    const detail = await call(
      petitionsRouter.public.get,
      { id: fixture.ids.collectingPetition },
      { context },
    )
    expect(detail).not.toHaveProperty('author')
    expect(detail).not.toHaveProperty('signers')
    expect(detail.media.cover).not.toHaveProperty('objectId')
    expect(detail.signatureCount).toBe(1)

    context = {
      ...context,
      actor: actorWith(fixture.ids.owner, []),
    }
    const [pendingDetail, ownerList] = await Promise.all([
      call(
        petitionsRouter.member.getMine,
        { id: fixture.ids.pendingPetition },
        { context },
      ),
      call(petitionsRouter.member.listMine, {}, { context }),
    ])
    expect(pendingDetail).toMatchObject({
      id: fixture.ids.pendingPetition,
      lifecycle: 'pending-moderation',
    })
    expect(ownerList.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: fixture.ids.pendingPetition,
          lifecycle: 'pending-moderation',
          publishedAt: null,
          publicPath: null,
        }),
      ]),
    )

    context = {
      ...context,
      actor: actorWith(fixture.ids.otherMember, []),
    }
    await expect(
      call(petitionsRouter.member.listMine, {}, { context }),
    ).resolves.toMatchObject({
      items: expect.arrayContaining([
        expect.objectContaining({
          id: fixture.ids.rejectedPetition,
          lifecycle: 'rejected',
          publishedAt: null,
          publicPath: null,
        }),
      ]),
    })
    await expect(
      call(
        petitionsRouter.member.getMine,
        { id: fixture.ids.pendingPetition },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  it('serves bounded overview, file, member, and administration reads', async () => {
    const [overview, activeCategories] = await Promise.all([
      call(petitionsRouter.public.overview, {}, { context }),
      call(petitionsRouter.public.activeCategories, {}, { context }),
    ])
    expect(overview).toMatchObject({
      statistics: {
        publicPetitions: 5,
        answeredPetitions: 1,
        signatures: 10,
      },
    })
    expect(
      overview.receptionPoints[0]?.schedules.map(({ position }) => position),
    ).toEqual([10, 20])
    expect(activeCategories).toEqual([
      expect.objectContaining({
        id: fixture.ids.primaryCategory,
        isActive: true,
      }),
    ])
    await expect(
      call(petitionsRouter.public.rules, {}, { context }),
    ).resolves.toMatchObject({ version: 'fictional-help-v1' })
    await expect(
      call(
        petitionsRouter.public.download,
        { relationId: fixture.ids.coverRelation },
        { context },
      ),
    ).resolves.toMatchObject({
      filename: 'fictional-cover.png',
      mediaType: 'image/png',
    })

    context = {
      ...context,
      actor: actorWith(fixture.ids.signer, []),
    }
    await expect(
      call(petitionsRouter.member.listSigned, {}, { context }),
    ).resolves.toMatchObject({ total: 4 })

    context = {
      ...context,
      actor: actorWith(fixture.ids.owner, []),
    }
    await expect(
      call(
        petitionsRouter.member.downloadMine,
        { relationId: fixture.ids.coverRelation },
        { context },
      ),
    ).resolves.toMatchObject({ filename: 'fictional-cover.png' })

    context = {
      ...context,
      actor: actorWith(fixture.ids.staff, [
        petitionsFeatureDefinition.permissions.readAdmin,
      ]),
    }
    const [references, list, detail, statistics, deliveries] =
      await Promise.all([
        call(petitionsRouter.admin.references, {}, { context }),
        call(petitionsRouter.admin.list, {}, { context }),
        call(
          petitionsRouter.admin.get,
          { id: fixture.ids.pendingPetition },
          { context },
        ),
        call(petitionsRouter.admin.statistics, {}, { context }),
        call(petitionsRouter.admin.notifications.list, {}, { context }),
      ])
    expect(references).toMatchObject({
      categories: expect.arrayContaining([
        expect.objectContaining({ id: fixture.ids.primaryCategory }),
      ]),
      communityStructureUnits: [
        expect.objectContaining({ id: fixture.ids.unit }),
      ],
    })
    expect(list.total).toBe(7)
    expect(detail.author.actorId).toBe(fixture.ids.owner)
    await expect(
      call(
        petitionsRouter.admin.get,
        { id: fixture.ids.collectingPetition },
        { context },
      ),
    ).resolves.toMatchObject({
      media: {
        cover: {
          relationId: fixture.ids.coverRelation,
          objectId: fixture.ids.coverObject,
        },
      },
    })
    expect(statistics).toMatchObject({ petitions: 7, signatures: 10 })
    expect(deliveries.total).toBe(2)
  })

  it('derives citizen identity, source, sequence, lifecycle, and policy snapshots', async () => {
    context = {
      ...context,
      actor: actorWith(fixture.ids.owner, [
        petitionsFeatureDefinition.permissions.submit,
      ]),
    }
    const unsafe = writeFor(fixture, {
      body: document('<script>вигаданий код</script> безпечний текст'),
    })
    const [first, second] = await Promise.all([
      call(petitionsRouter.member.createMine, unsafe, { context }),
      call(petitionsRouter.member.createMine, writeFor(fixture), {
        context: { ...context, requestId: 'request_petitions_second' },
      }),
    ])

    expect(new Set([first.number, second.number])).toEqual(new Set([108, 109]))
    expect(first).toMatchObject({
      source: 'citizen',
      lifecycle: 'pending-moderation',
      requiredSignatureCount: 3,
      signatureDurationDays: 30,
      revision: 0,
    })
    expect(first.bodyHtml).toContain('&lt;script&gt;')
    const stored = repository
      .listRetainedPetitions()
      .find(({ id }) => id === first.id)
    expect(stored).toMatchObject({
      author: { actorId: fixture.ids.owner },
      submittedBy: { actorId: fixture.ids.owner },
      history: [
        {
          from: null,
          to: 'pending-moderation',
          actor: { actorId: fixture.ids.owner },
        },
      ],
    })
    expect(
      repository
        .listAuditEvents()
        .slice(-2)
        .map(({ action }) => action),
    ).toEqual(['petitions.created', 'petitions.created'])
    expect(
      repository
        .listOutboxIntents()
        .slice(-2)
        .every(({ templateKey }) => templateKey === 'petition-submitted'),
    ).toBe(true)
  })

  it('records represented member separately from acting staff', async () => {
    context = {
      ...context,
      actor: actorWith(fixture.ids.staff, [
        petitionsFeatureDefinition.permissions.moderate,
      ]),
    }
    const created = await call(
      petitionsRouter.admin.createForMember,
      {
        memberProfileId: fixture.ids.otherMemberProfile,
        ...writeFor(fixture),
      },
      { context },
    )

    expect(created).toMatchObject({
      number: 108,
      source: 'admin',
      lifecycle: 'pending-moderation',
      author: { actorId: fixture.ids.otherMember },
      submittedBy: { actorId: fixture.ids.staff },
    })
    expect(repository.listAuditEvents().at(-1)).toMatchObject({
      details: { representedActorId: fixture.ids.otherMember },
    })
  })

  it('round-trips admin attachment object IDs without replacing relations', async () => {
    context = {
      ...context,
      actor: actorWith(fixture.ids.staff, [
        petitionsFeatureDefinition.permissions.moderate,
      ]),
    }
    const created = await call(
      petitionsRouter.admin.createForMember,
      {
        memberProfileId: fixture.ids.otherMemberProfile,
        ...writeFor(fixture, { coverObjectId: fixture.ids.coverObject }),
      },
      { context },
    )
    expect(created.media.cover).toMatchObject({
      objectId: fixture.ids.coverObject,
    })
    const relationId = created.media.cover?.relationId

    const updated = await call(
      petitionsRouter.admin.updateContent,
      {
        id: created.id,
        expectedRevision: created.revision,
        title: `${created.title} · уточнено`,
        categoryId: created.category.id,
        body: created.body,
        coverObjectId: created.media.cover?.objectId ?? null,
        gallery: created.media.gallery.map(({ objectId, title, position }) => ({
          objectId,
          title,
          position,
        })),
        documents: created.media.documents.map(
          ({ objectId, title, position }) => ({ objectId, title, position }),
        ),
      },
      { context },
    )
    expect(updated.media.cover).toMatchObject({
      relationId,
      objectId: fixture.ids.coverObject,
    })
  })

  it('validates active categories, visible content, and municipality-owned media', async () => {
    context = {
      ...context,
      actor: actorWith(fixture.ids.owner, [
        petitionsFeatureDefinition.permissions.submit,
      ]),
    }
    await expect(
      call(
        petitionsRouter.member.createMine,
        writeFor(fixture, { categoryId: fixture.ids.inactiveCategory }),
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
    await expect(
      call(
        petitionsRouter.member.createMine,
        writeFor(fixture, { coverObjectId: fixture.ids.wrongFeatureObject }),
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
    await expect(
      call(
        petitionsRouter.member.createMine,
        writeFor(fixture, { body: { type: 'doc', content: [] } }),
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
    expect(repository.listRetainedPetitions()).toHaveLength(7)
  })

  it('signs with server identity and exact consent once per municipality actor', async () => {
    context = {
      ...context,
      actor: actorWith(fixture.ids.otherMember, [
        petitionsFeatureDefinition.permissions.sign,
      ]),
    }
    await expect(
      call(
        petitionsRouter.member.sign,
        {
          petitionId: fixture.ids.collectingPetition,
          consentVersion: 'stale-fictional-consent',
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })

    const signed = await call(
      petitionsRouter.member.sign,
      {
        petitionId: fixture.ids.collectingPetition,
        consentVersion: 'fictional-consent-v1',
      },
      { context },
    )
    expect(signed).toMatchObject({
      petitionId: fixture.ids.collectingPetition,
      signatureCount: 2,
      state: {
        canSign: false,
        reason: 'already-signed',
      },
    })
    const stored = repository
      .listRetainedPetitions()
      .find(({ id }) => id === fixture.ids.collectingPetition)
    expect(stored?.votes.at(-1)).toMatchObject({
      actor: { actorId: fixture.ids.otherMember },
      consentVersion: 'fictional-consent-v1',
      imported: false,
    })
    await expect(
      call(
        petitionsRouter.member.sign,
        {
          petitionId: fixture.ids.collectingPetition,
          consentVersion: 'fictional-consent-v1',
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
  })

  it('admits exactly one winner for concurrent signatures by the same actor', async () => {
    context = {
      ...context,
      actor: actorWith(fixture.ids.otherMember, [
        petitionsFeatureDefinition.permissions.sign,
      ]),
    }
    const input = {
      petitionId: fixture.ids.collectingPetition,
      consentVersion: 'fictional-consent-v1',
    }
    const outcomes = await Promise.allSettled([
      call(petitionsRouter.member.sign, input, { context }),
      call(petitionsRouter.member.sign, input, {
        context: { ...context, requestId: 'request_duplicate_signature' },
      }),
    ])

    expect(outcomes.map(({ status }) => status).sort()).toEqual([
      'fulfilled',
      'rejected',
    ])
    expect(
      repository
        .listRetainedPetitions()
        .find(({ id }) => id === fixture.ids.collectingPetition)?.votes,
    ).toHaveLength(2)
    expect(
      repository
        .listAuditEvents()
        .filter(({ action }) => action === 'petitions.signed'),
    ).toHaveLength(1)
  })

  it('rejects author and ineligible signatures without changing Vote rows', async () => {
    const before = repository
      .listRetainedPetitions()
      .find(({ id }) => id === fixture.ids.collectingPetition)?.votes.length
    context = {
      ...context,
      actor: actorWith(fixture.ids.owner, [
        petitionsFeatureDefinition.permissions.sign,
      ]),
    }
    await expect(
      call(
        petitionsRouter.member.sign,
        {
          petitionId: fixture.ids.collectingPetition,
          consentVersion: 'fictional-consent-v1',
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })

    context = {
      ...context,
      actor: actorWith(fixture.ids.ineligibleMember, [
        petitionsFeatureDefinition.permissions.sign,
      ]),
    }
    await expect(
      call(
        petitionsRouter.member.sign,
        {
          petitionId: fixture.ids.collectingPetition,
          consentVersion: 'fictional-consent-v1',
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
    expect(
      repository
        .listRetainedPetitions()
        .find(({ id }) => id === fixture.ids.collectingPetition)?.votes,
    ).toHaveLength(before ?? 0)
  })

  it('uses the exact stored deadline and threshold boundary', async () => {
    const sparseFixture = createPetitionsTestFixture(sparseMunicipalityId)
    const sparseRepository = createInMemoryPetitionsRepository(sparseFixture)
    let sparseContext: PetitionsServerContext = {
      actor: actorWith(
        sparseFixture.ids.otherMember,
        [petitionsFeatureDefinition.permissions.sign],
        'org_test_veselka',
      ),
      municipality: {
        id: sparseMunicipalityId,
        organizationId: 'org_test_veselka',
        enabledFeatureKeys: [petitionsFeatureDefinition.key],
      },
      requestId: 'request_sparse_boundary',
      now: sparseFixture.clock,
      petitionsRepository: sparseRepository,
    }
    await expect(
      call(
        petitionsRouter.member.signatureState,
        { petitionId: sparseFixture.ids.beforeDeadlinePetition },
        { context: sparseContext },
      ),
    ).resolves.toMatchObject({ canSign: true, reason: 'available' })

    sparseContext = {
      ...sparseContext,
      actor: actorWith(
        sparseFixture.ids.owner,
        [petitionsFeatureDefinition.permissions.sign],
        'org_test_veselka',
      ),
    }
    await expect(
      call(
        petitionsRouter.member.signatureState,
        { petitionId: sparseFixture.ids.boundaryPetition },
        { context: sparseContext },
      ),
    ).resolves.toMatchObject({
      canSign: false,
      reason: 'deadline-passed',
    })

    sparseContext = {
      ...sparseContext,
      actor: actorWith(
        sparseFixture.ids.staff,
        [petitionsFeatureDefinition.permissions.moderate],
        'org_test_veselka',
      ),
    }
    await expect(
      call(
        petitionsRouter.admin.completeCollection,
        { id: sparseFixture.ids.beforeDeadlinePetition, expectedRevision: 1 },
        { context: sparseContext },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
    await expect(
      call(
        petitionsRouter.admin.completeCollection,
        { id: sparseFixture.ids.boundaryPetition, expectedRevision: 1 },
        { context: sparseContext },
      ),
    ).resolves.toMatchObject({
      lifecycle: 'awaiting-response',
      revision: 2,
    })
  })

  it('closes an overdue below-threshold collection as insufficient', async () => {
    context = {
      ...context,
      actor: actorWith(fixture.ids.staff, [
        petitionsFeatureDefinition.permissions.moderate,
      ]),
      now: new Date('2026-10-01T09:00:00.000Z'),
    }
    const completed = await call(
      petitionsRouter.admin.completeCollection,
      { id: fixture.ids.collectingPetition, expectedRevision: 1 },
      { context },
    )

    expect(completed).toMatchObject({
      lifecycle: 'insufficient-support',
      signatureCount: 1,
      requiredSignatureCount: 3,
      revision: 2,
    })
    expect(repository.listOutboxIntents().at(-1)).toMatchObject({
      templateKey: 'petition-insufficient-support',
      recipientActorId: fixture.ids.owner,
    })
  })

  it('publishes with server time and current settings under optimistic revision', async () => {
    context = {
      ...context,
      actor: actorWith(fixture.ids.staff, [
        petitionsFeatureDefinition.permissions.moderate,
      ]),
    }
    const published = await call(
      petitionsRouter.admin.publish,
      { id: fixture.ids.pendingPetition, expectedRevision: 0 },
      { context },
    )
    expect(published).toMatchObject({
      lifecycle: 'collecting',
      publishedAt: fixture.clock.toISOString(),
      signatureDeadlineAt: '2026-09-30T09:00:00.000Z',
      requiredSignatureCount: 3,
      signatureDurationDays: 30,
      revision: 1,
    })
    await expect(
      call(
        petitionsRouter.admin.publish,
        { id: fixture.ids.pendingPetition, expectedRevision: 0 },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
    expect(repository.listOutboxIntents().slice(-2)).toMatchObject([
      { kind: 'notification', templateKey: 'petition-published' },
      { kind: 'deadline-evaluation' },
    ])
  })

  it('enforces rejection, collection completion, and answer transition rules', async () => {
    context = {
      ...context,
      actor: actorWith(fixture.ids.staff, [
        petitionsFeatureDefinition.permissions.moderate,
      ]),
    }
    const rejected = await call(
      petitionsRouter.admin.reject,
      {
        id: fixture.ids.pendingPetition,
        expectedRevision: 0,
        reason: 'Повністю вигадана причина відхилення.',
      },
      { context },
    )
    expect(rejected).toMatchObject({ lifecycle: 'rejected', revision: 1 })
    expect(rejected.history.at(-1)).toMatchObject({
      from: 'pending-moderation',
      to: 'rejected',
      reason: 'Повністю вигадана причина відхилення.',
    })

    const completed = await call(
      petitionsRouter.admin.completeCollection,
      { id: fixture.ids.boundaryPetition, expectedRevision: 1 },
      { context },
    )
    expect(completed).toMatchObject({
      lifecycle: 'awaiting-response',
      signatureCount: 3,
      revision: 2,
    })

    context = {
      ...context,
      actor: actorWith(fixture.ids.staff, [
        petitionsFeatureDefinition.permissions.answer,
      ]),
    }
    const current = await repository.findAdmin(fixture.ids.awaitingPetition)
    if (!current) throw new Error('Awaiting fixture is missing.')
    const answered = await call(
      petitionsRouter.admin.answer,
      {
        id: current.id,
        expectedRevision: current.revision,
        response: document('Нова повністю вигадана офіційна відповідь.'),
        responsible: {
          kind: 'community-structure-unit',
          id: fixture.ids.unit,
        },
        responseAttachments: [],
      },
      { context },
    )
    expect(answered).toMatchObject({
      lifecycle: 'answered',
      answeredAt: fixture.clock.toISOString(),
      responsible: {
        kind: 'community-structure-unit',
        unit: { id: fixture.ids.unit },
      },
    })
    expect(repository.listAuditEvents().at(-1)?.action).toBe(
      'petitions.answered',
    )
  })

  it('preserves lossless schedule display while ordering nested rows', async () => {
    context = {
      ...context,
      actor: actorWith(fixture.ids.staff, [
        petitionsFeatureDefinition.permissions.readAdmin,
        petitionsFeatureDefinition.permissions.dictionaries,
      ]),
    }
    const points = await call(
      petitionsRouter.admin.receptionPoints.list,
      {},
      { context },
    )
    const point = points[0]
    if (!point) throw new Error('Reception fixture is missing.')
    const firstSchedule = point.schedules[0]
    if (!firstSchedule)
      throw new Error('Reception schedule fixture is missing.')
    expect(point.schedules.map(({ position }) => position)).toEqual([10, 20])
    expect(point.schedules[1]).toMatchObject({
      displayDays: 'щовівторка та останньої суботи місяця',
      displayTime: 'з дев’ятої до шістнадцятої, перерва 12:30–13:15',
      normalizedDay: null,
    })

    await expect(
      call(
        petitionsRouter.admin.receptionPoints.update,
        {
          id: point.id,
          expectedRevision: point.revision,
          name: point.name,
          address: {
            ...point.address,
            provider:
              point.address.provider === 'legacy-unverified'
                ? 'manual'
                : point.address.provider,
          },
          schedules: [
            {
              ...firstSchedule,
              id: fixture.ids.primaryCategory,
            },
          ],
          contacts: [],
          position: point.position,
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })

    const updated = await call(
      petitionsRouter.admin.receptionPoints.update,
      {
        id: point.id,
        expectedRevision: point.revision,
        name: point.name,
        address: {
          ...point.address,
          provider:
            point.address.provider === 'legacy-unverified'
              ? 'manual'
              : point.address.provider,
        },
        schedules: point.schedules.map((schedule) => ({ ...schedule })),
        contacts: point.contacts.map((contact) => ({ ...contact })),
        position: point.position,
      },
      { context },
    )
    expect(updated.schedules).toEqual(point.schedules)
    expect(updated.contacts.map(({ position }) => position)).toEqual([10, 20])
    expect(updated.revision).toBe(1)
  })

  it('guards settings references, revisions, and sanitized consent updates', async () => {
    context = {
      ...context,
      actor: actorWith(fixture.ids.staff, [
        petitionsFeatureDefinition.permissions.readAdmin,
        petitionsFeatureDefinition.permissions.configure,
      ]),
    }
    const settings = await call(
      petitionsRouter.admin.settings.get,
      {},
      { context },
    )
    const write: PetitionSettingsWrite = {
      requiredSignatureCount: 9,
      signatureDurationDays: 10,
      profileRequirements: settings.profileRequirements,
      consent: {
        content: document('<script>вигадана згода</script>'),
        version: 'fictional-consent-v2',
        effectiveAt: fixture.clock.toISOString(),
      },
      relatedNewsIds: [fixture.ids.news],
      relatedDocumentIds: [fixture.ids.document],
      moderationReminderHours: 24,
      responseReminderHours: 48,
    }
    await expect(
      call(
        petitionsRouter.admin.settings.update,
        {
          expectedRevision: settings.revision,
          data: {
            ...write,
            relatedNewsIds: ['85000000-0000-4000-8000-000000009999'],
          },
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })

    const updated = await call(
      petitionsRouter.admin.settings.update,
      { expectedRevision: settings.revision, data: write },
      { context },
    )
    expect(updated).toMatchObject({
      requiredSignatureCount: 9,
      signatureDurationDays: 10,
      revision: 1,
      consent: { version: 'fictional-consent-v2' },
    })
    expect(updated.consent.contentHtml).toContain('&lt;script&gt;')
    await expect(
      call(
        petitionsRouter.admin.settings.update,
        { expectedRevision: 0, data: write },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
  })

  it('applies optimistic dictionary, reception, help, and export commands', async () => {
    context = {
      ...context,
      actor: actorWith(fixture.ids.staff, [
        petitionsFeatureDefinition.permissions.dictionaries,
        petitionsFeatureDefinition.permissions.configure,
        petitionsFeatureDefinition.permissions.exportSensitive,
      ]),
    }
    const createdCategory = await call(
      petitionsRouter.admin.categories.create,
      {
        code: 'fictional-water',
        label: 'Вигадане водопостачання',
        color: '#123abc',
        position: 30,
      },
      { context },
    )
    const updatedCategory = await call(
      petitionsRouter.admin.categories.update,
      {
        id: createdCategory.id,
        expectedRevision: 0,
        code: createdCategory.code,
        label: 'Оновлене вигадане водопостачання',
        color: createdCategory.color,
        position: 40,
      },
      { context },
    )
    const deactivated = await call(
      petitionsRouter.admin.categories.deactivate,
      { id: updatedCategory.id, expectedRevision: 1 },
      { context },
    )
    await expect(
      call(
        petitionsRouter.admin.categories.reactivate,
        { id: deactivated.id, expectedRevision: 2 },
        { context },
      ),
    ).resolves.toMatchObject({ isActive: true, revision: 3 })

    const fixturePoint = fixture.receptionPoints[0]
    if (!fixturePoint) throw new Error('Reception fixture is missing.')
    const createdPoint = await call(
      petitionsRouter.admin.receptionPoints.create,
      {
        name: 'Друга вигадана приймальня',
        address: {
          ...fixturePoint.address,
          provider:
            fixturePoint.address.provider === 'legacy-unverified'
              ? 'manual'
              : fixturePoint.address.provider,
        },
        schedules: [
          {
            displayDays: 'за попереднім вигаданим записом',
            displayTime: '10:15–12:45',
            normalizedDay: null,
            startsAt: null,
            endsAt: null,
            position: 0,
          },
        ],
        contacts: [],
        position: 20,
      },
      { context },
    )
    expect(createdPoint).toMatchObject({ revision: 0, isActive: true })

    const currentHelp = await repository.getHelp()
    const updatedHelp = await call(
      petitionsRouter.admin.help.update,
      {
        expectedRevision: currentHelp.revision,
        data: {
          content: document('<script>оновлені вигадані правила</script>'),
          version: 'fictional-help-v2',
          effectiveAt: fixture.clock.toISOString(),
        },
      },
      { context },
    )
    expect(updatedHelp.contentHtml).toContain('&lt;script&gt;')

    const exported = await call(
      petitionsRouter.admin.signers.export,
      { petitionId: fixture.ids.collectingPetition, format: 'csv' },
      { context },
    )
    expect(exported).toMatchObject({
      rowCount: 1,
      download: { mediaType: 'text/csv' },
    })
    expect(exportRequests).toHaveLength(1)
    expect(exportRequests[0]).toMatchObject({
      filenameBase: expect.stringMatching(
        /^petition-\d+-signers-\d{4}-\d{2}-\d{2}$/u,
      ),
      format: 'csv',
      sheetName: 'Підписанти',
    })
    expect(exportRequests[0]?.columns.map(({ key }) => key)).toEqual([
      'displayName',
      'email',
      'phone',
      'actorId',
      'signedAt',
      'consentVersion',
      'imported',
    ])
    expect(exportRequests[0]?.rows).toHaveLength(1)
    expect(repository.listAuditEvents().at(-1)).toMatchObject({
      action: 'petitions.signers.exported',
      target: {
        type: 'export',
        id: '99000000-0000-4000-8000-000000009999',
      },
      details: { format: 'csv', rowCount: 1 },
    })
    expect(
      repository
        .listAuditEvents()
        .slice(-7)
        .map(({ action }) => action),
    ).toEqual([
      'petitions.category.created',
      'petitions.category.updated',
      'petitions.category.deactivated',
      'petitions.category.reactivated',
      'petitions.reception-point.created',
      'petitions.help.updated',
      'petitions.signers.exported',
    ])
  })

  it('protects signer identities and notification replay with elevated scopes', async () => {
    context = {
      ...context,
      actor: actorWith(fixture.ids.staff, [
        petitionsFeatureDefinition.permissions.readAdmin,
      ]),
    }
    await expect(
      call(
        petitionsRouter.admin.signers.list,
        { petitionId: fixture.ids.collectingPetition },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(
      call(
        petitionsRouter.admin.notifications.retry,
        { deliveryId: fixture.ids.failedNotification },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })

    context = {
      ...context,
      actor: actorWith(fixture.ids.staff, [
        petitionsFeatureDefinition.permissions.readSigners,
        petitionsFeatureDefinition.permissions.replayNotifications,
      ]),
    }
    const signers = await call(
      petitionsRouter.admin.signers.list,
      { petitionId: fixture.ids.collectingPetition },
      { context },
    )
    expect(signers.items).toHaveLength(1)
    expect(signers.items[0]?.actor.email).toMatch(/@petitions\.example\.test$/u)

    const retried = await call(
      petitionsRouter.admin.notifications.retry,
      { deliveryId: fixture.ids.failedNotification },
      { context },
    )
    expect(retried).toMatchObject({
      state: 'pending',
      attemptCount: 3,
      lastErrorCode: null,
    })
    await expect(
      call(
        petitionsRouter.admin.notifications.retry,
        { deliveryId: fixture.ids.failedNotification },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
    expect(repository.listOutboxIntents().at(-1)).toMatchObject({
      kind: 'notification',
      templateKey: 'petition-reminder',
    })
  })

  it('fails closed for a disabled municipality while retaining all rows', async () => {
    const disabledFixture = createPetitionsTestFixture(disabledMunicipalityId)
    const disabledRepository =
      createInMemoryPetitionsRepository(disabledFixture)
    const disabledContext: PetitionsServerContext = {
      actor: actorWith(
        disabledFixture.ids.staff,
        [
          petitionsFeatureDefinition.permissions.submit,
          petitionsFeatureDefinition.permissions.readAdmin,
          petitionsFeatureDefinition.permissions.moderate,
        ],
        'org_test_obrii',
      ),
      municipality: {
        id: disabledMunicipalityId,
        organizationId: 'org_test_obrii',
        enabledFeatureKeys: [],
      },
      requestId: 'request_disabled_petitions',
      now: disabledFixture.clock,
      petitionsRepository: disabledRepository,
    }

    await expect(
      call(petitionsRouter.public.overview, {}, { context: disabledContext }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(
      call(petitionsRouter.member.listMine, {}, { context: disabledContext }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(
      call(petitionsRouter.admin.list, {}, { context: disabledContext }),
    ).rejects.toMatchObject({ code: 'FEATURE_DISABLED' })
    expect(disabledRepository.listRetainedPetitions()).toHaveLength(1)
    expect(disabledRepository.listRetainedPetitions()[0]?.votes).toHaveLength(1)
    expect(disabledRepository.listAuditEvents()).toHaveLength(1)
  })

  it('keeps sequences and records isolated between municipality repositories', async () => {
    const sparseFixture = createPetitionsTestFixture(sparseMunicipalityId)
    const sparseRepository = createInMemoryPetitionsRepository(sparseFixture)
    const mainContext: PetitionsServerContext = {
      ...context,
      actor: actorWith(fixture.ids.owner, [
        petitionsFeatureDefinition.permissions.submit,
      ]),
    }
    const sparseContext: PetitionsServerContext = {
      actor: actorWith(
        sparseFixture.ids.owner,
        [petitionsFeatureDefinition.permissions.submit],
        'org_test_veselka',
      ),
      municipality: {
        id: sparseMunicipalityId,
        organizationId: 'org_test_veselka',
        enabledFeatureKeys: [petitionsFeatureDefinition.key],
      },
      requestId: 'request_sparse_create',
      now: sparseFixture.clock,
      petitionsRepository: sparseRepository,
    }
    const [mainCreated, sparseCreated] = await Promise.all([
      call(petitionsRouter.member.createMine, writeFor(fixture), {
        context: mainContext,
      }),
      call(petitionsRouter.member.createMine, writeFor(sparseFixture), {
        context: sparseContext,
      }),
    ])

    expect(mainCreated.number).toBe(108)
    expect(sparseCreated.number).toBe(507)
    expect(repository.listRetainedPetitions()).toHaveLength(8)
    expect(sparseRepository.listRetainedPetitions()).toHaveLength(4)
    expect(
      sparseRepository
        .listRetainedPetitions()
        .some(({ id }) => id === mainCreated.id),
    ).toBe(false)

    const misboundContext: PetitionsServerContext = {
      ...sparseContext,
      actor: actorWith(
        sparseFixture.ids.staff,
        [petitionsFeatureDefinition.permissions.readAdmin],
        'org_test_veselka',
      ),
      petitionsRepository: repository,
    }
    await expect(
      call(petitionsRouter.public.list, {}, { context: misboundContext }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(
      call(petitionsRouter.admin.list, {}, { context: misboundContext }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })
})
