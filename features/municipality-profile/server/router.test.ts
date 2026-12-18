import type {
  MunicipalityFeedbackSubmit,
  MunicipalityProfileUpdate,
} from '@dosvit/contracts/municipality-profile'
import type { TiptapDocument } from '@dosvit/contracts/rich-text'
import { call } from '@orpc/server'
import { describe, expect, it, vi } from 'vitest'

import { municipalityProfileFeatureDefinition } from '../definition'
import type { MunicipalityProfileServerContext } from './context'
import { createStaticMunicipalityHeadReader } from './head-reader'
import { createInMemoryMunicipalityProfileRepository } from './repository'
import { municipalityProfileRouter } from './router'
import { createMunicipalityProfileTestFixture } from './test-fixture'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const now = new Date('2026-01-02T00:00:00.000Z')
const fixture = createMunicipalityProfileTestFixture(
  municipalityId,
  'Вигадана тестова громада',
  'Вигадана громада',
  new Date('2026-01-01T00:00:00.000Z'),
)

const createContext = (
  scopes: readonly string[] | null,
  repository = createInMemoryMunicipalityProfileRepository(fixture),
): MunicipalityProfileServerContext => ({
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
    enabledFeatureKeys: [municipalityProfileFeatureDefinition.key],
  },
  requestId: 'municipality-profile-router-test',
  now,
  municipalityProfileRepository: repository,
  municipalityHeadReader: createStaticMunicipalityHeadReader(fixture.head),
})

const profileUpdate = (): MunicipalityProfileUpdate => ({
  name: fixture.profile.name,
  shortName: fixture.profile.shortName,
  description: `${fixture.profile.description} Оновлено.`,
  email: fixture.profile.email,
  phone: fixture.profile.phone,
  addressLine: fixture.profile.addressLine,
  latitude: fixture.profile.latitude,
  longitude: fixture.profile.longitude,
  regionName: fixture.profile.regionName,
  administrativeCenterName: fixture.profile.administrativeCenterName,
  edrpou: fixture.profile.edrpou,
  koatuu: fixture.profile.koatuu,
  contactsTitle: fixture.profile.contactsTitle,
  contactsEnabled: fixture.profile.contactsEnabled,
  hotlineDescription: fixture.profile.hotlineDescription,
  hotlineContacts: fixture.profile.hotlineContacts.map((item) => ({ ...item })),
  officeHours: fixture.profile.officeHours.map((item) => ({ ...item })),
  socialLinks: { ...fixture.profile.socialLinks },
})

const feedbackInput = (
  attachmentObjectIds: readonly string[] = [],
): MunicipalityFeedbackSubmit => ({
  name: 'Нова Тестова Мешканка',
  email: 'new.resident@example.test',
  subject: 'Нове звернення',
  message: 'Повністю вигадане повідомлення для тесту.',
  attachmentObjectIds: [...attachmentObjectIds],
  personalDataConsent: true,
})

const commentDocument = (text: string): TiptapDocument => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
})

describe('municipality profile router', () => {
  it('returns public contacts and the current Community Structure head', async () => {
    const result = await call(
      municipalityProfileRouter.get,
      {},
      {
        context: createContext(null),
      },
    )

    expect(result.hotlineContacts).toHaveLength(2)
    expect(result.officeHours).toHaveLength(2)
    expect(result.socialLinks.facebook).toMatch(/^https:/u)
    expect(result.chief).toEqual(fixture.head)
  })

  it('updates all contact settings atomically and audits the actor', async () => {
    const repository = createInMemoryMunicipalityProfileRepository(fixture)
    const context = createContext(
      [municipalityProfileFeatureDefinition.permissions.profileWrite],
      repository,
    )
    const result = await call(
      municipalityProfileRouter.update,
      profileUpdate(),
      { context },
    )

    expect(result.description).toMatch(/Оновлено/u)
    expect(result.chief).toEqual(fixture.head)
    expect(repository.listAuditEvents()).toMatchObject([
      {
        action: 'municipality-profile.updated',
        requestId: context.requestId,
        target: { type: 'municipality-profile', id: municipalityId },
      },
    ])
  })

  it('accepts anonymous feedback, returns only a receipt, and deduplicates retries', async () => {
    const repository = createInMemoryMunicipalityProfileRepository(fixture)
    const context = createContext(null, repository)
    const first = await call(
      municipalityProfileRouter.feedback.submit,
      feedbackInput(),
      { context },
    )
    const repeated = await call(
      municipalityProfileRouter.feedback.submit,
      feedbackInput(),
      { context },
    )

    expect(first).toEqual(repeated)
    expect(first).toEqual({
      id: expect.any(String),
      submittedAt: now.toISOString(),
    })
    expect(repository.listFeedbackRecords()).toHaveLength(3)
  })

  it('attaches only ready Municipality Profile objects', async () => {
    const repository = createInMemoryMunicipalityProfileRepository(fixture)
    const context = createContext(null, repository)
    const objectId = fixture.storedObjects[0]?.id
    if (!objectId) throw new Error('Fixture feedback object is missing')

    await expect(
      call(
        municipalityProfileRouter.feedback.submit,
        feedbackInput([objectId]),
        { context },
      ),
    ).resolves.toMatchObject({ submittedAt: now.toISOString() })
    await expect(
      call(
        municipalityProfileRouter.feedback.submit,
        feedbackInput(['47000000-0000-4000-8000-000000000999']),
        { context: { ...context, requestId: 'different-request' } },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
  })

  it('rejects unsupported or collectively oversized attachment objects', async () => {
    const baseObject = fixture.storedObjects[0]
    if (!baseObject) throw new Error('Fixture feedback object is missing')
    const firstId = '47000000-0000-4000-8000-000000000801'
    const secondId = '47000000-0000-4000-8000-000000000802'
    const textId = '47000000-0000-4000-8000-000000000803'
    const repository = createInMemoryMunicipalityProfileRepository({
      profile: fixture.profile,
      storedObjects: [
        { ...baseObject, id: firstId, sizeBytes: 6 * 1_024 * 1_024 },
        { ...baseObject, id: secondId, sizeBytes: 6 * 1_024 * 1_024 },
        { ...baseObject, id: textId, mediaType: 'text/plain' },
      ],
    })
    const context = createContext(null, repository)

    await expect(
      call(
        municipalityProfileRouter.feedback.submit,
        feedbackInput([firstId, secondId]),
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
    await expect(
      call(municipalityProfileRouter.feedback.submit, feedbackInput([textId]), {
        context: { ...context, requestId: 'unsupported-media-request' },
      }),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
  })

  it('uses the constrained anonymous attachment uploader', async () => {
    const upload = vi.fn(async () => ({
      id: '47000000-0000-4000-8000-000000000299',
      ownerFeature: 'municipality-profile' as const,
      originalName: 'attachment.pdf',
      mediaType: 'application/pdf' as const,
      sizeBytes: 4,
      sha256: '0'.repeat(64),
      state: 'ready' as const,
      createdAt: now.toISOString(),
      readyAt: now.toISOString(),
    }))
    const context: MunicipalityProfileServerContext = {
      ...createContext(null),
      municipalityFeedbackUploader: { upload },
    }
    const file = new File(['test'], 'attachment.pdf', {
      type: 'application/pdf',
    })

    await expect(
      call(municipalityProfileRouter.feedback.upload, { file }, { context }),
    ).resolves.toMatchObject({ ownerFeature: 'municipality-profile' })
    expect(upload).toHaveBeenCalledWith(file, now)
  })

  it('provides a permission-scoped feedback inbox and processing workflow', async () => {
    const repository = createInMemoryMunicipalityProfileRepository(fixture)
    const readContext = createContext(
      [municipalityProfileFeatureDefinition.permissions.feedbackRead],
      repository,
    )
    const list = await call(
      municipalityProfileRouter.feedback.admin.list,
      { page: 1, pageSize: 20, status: 'new' },
      { context: readContext },
    )
    expect(list.total).toBe(1)
    expect(list.newCount).toBe(1)
    const item = list.items[0]
    if (!item) throw new Error('Fixture feedback is missing')
    const detail = await call(
      municipalityProfileRouter.feedback.admin.get,
      { id: item.id },
      { context: readContext },
    )
    expect(detail.email).toBe('resident@example.test')

    const manageContext = createContext(
      [municipalityProfileFeatureDefinition.permissions.feedbackManage],
      repository,
    )
    const staffComment = commentDocument(
      'Опрацьовано тестовою адміністраторкою.',
    )
    const saved = await call(
      municipalityProfileRouter.feedback.admin.update,
      {
        id: item.id,
        status: 'processed',
        staffComment,
      },
      { context: manageContext },
    )
    expect(saved.status).toBe('processed')
    expect(saved.staffComment).toEqual(staffComment)
    await expect(
      call(
        municipalityProfileRouter.feedback.admin.list,
        { page: 1, pageSize: 20, status: 'processed' },
        { context: readContext },
      ),
    ).resolves.toMatchObject({
      items: expect.arrayContaining([
        expect.objectContaining({ id: item.id, hasStaffComment: true }),
      ]),
    })
    expect(repository.listAuditEvents()).toMatchObject([
      {
        action: 'municipality-profile.feedback.updated',
        target: { type: 'municipality-feedback', id: item.id },
        details: { status: 'processed' },
      },
    ])
  })

  it('authorizes short-lived admin attachment downloads', async () => {
    const createDownloadUrl = vi.fn(async () =>
      Promise.resolve('https://objects.example.test/signed-feedback'),
    )
    const context: MunicipalityProfileServerContext = {
      ...createContext([
        municipalityProfileFeatureDefinition.permissions.feedbackRead,
      ]),
      municipalityFeedbackDownloadSigner: { createDownloadUrl },
    }
    const attachmentId = fixture.feedback[0]?.attachments[0]?.id
    if (!attachmentId) throw new Error('Fixture attachment is missing')

    const result = await call(
      municipalityProfileRouter.feedback.admin.download,
      { id: attachmentId },
      { context },
    )
    expect(result).toMatchObject({
      url: 'https://objects.example.test/signed-feedback',
      originalName: 'vyhadane-zvernennia.pdf',
      expiresAt: new Date(now.getTime() + 15 * 60 * 1_000).toISOString(),
    })
  })

  it('keeps profile and feedback administration separately permissioned', async () => {
    await expect(
      call(municipalityProfileRouter.update, profileUpdate(), {
        context: createContext([
          municipalityProfileFeatureDefinition.permissions.feedbackManage,
        ]),
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(
      call(
        municipalityProfileRouter.feedback.admin.list,
        { page: 1, pageSize: 20 },
        {
          context: createContext([
            municipalityProfileFeatureDefinition.permissions.profileWrite,
          ]),
        },
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  it('hides public feedback when contacts are disabled', async () => {
    const hidden = createMunicipalityProfileTestFixture(
      '00000000-0000-4000-8000-000000000201',
      'Громада Обрій',
      'Обрій',
      new Date('2026-01-01T00:00:00.000Z'),
    )
    const context = createContext(
      null,
      createInMemoryMunicipalityProfileRepository(hidden),
    )

    await expect(
      call(municipalityProfileRouter.feedback.submit, feedbackInput(), {
        context,
      }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('rolls back audited writes when audit persistence fails', async () => {
    const repository = createInMemoryMunicipalityProfileRepository(
      fixture,
      async () => {
        throw new Error('injected audit failure')
      },
    )
    const context = createContext(
      [municipalityProfileFeatureDefinition.permissions.profileWrite],
      repository,
    )

    await expect(
      call(municipalityProfileRouter.update, profileUpdate(), { context }),
    ).rejects.toThrow(/injected audit failure/u)
    await expect(repository.get()).resolves.toEqual(fixture.profile)
    expect(repository.listAuditEvents()).toEqual([])
  })
})
