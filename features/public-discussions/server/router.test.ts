import type {
  PublicDiscussionActCreate,
  PublicDiscussionActUpdate,
  PublicDiscussionConsultationCreate,
} from '@dosvit/contracts/public-discussions'
import { call } from '@orpc/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { publicDiscussionsFeatureDefinition } from '../definition'
import type { PublicDiscussionsServerContext } from './context'
import { createInMemoryPublicDiscussionsRepository } from './in-memory-repository'
import type {
  InMemoryPublicDiscussionsRepository,
  PublicDiscussionActRecord,
} from './repository'
import { publicDiscussionsRouter } from './router'
import { createPublicDiscussionsTestFixture } from './test-fixture'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const organizationId = 'org_test_hromada'
const now = new Date('2026-08-15T12:00:00.000Z')
const fixture = createPublicDiscussionsTestFixture(
  municipalityId,
  'Тестова громада',
  new Date('2026-01-01T00:00:00.000Z'),
)

const actorWith = (
  scopes: readonly string[],
  actorId = '81000000-0000-4000-8000-000000000903',
  actorOrganizationId = organizationId,
) => ({
  actorId,
  displayName: 'Вигадана користувачка',
  subject: `subject_${actorId}`,
  organizationId: actorOrganizationId,
  scopes,
})

const writeFor = (
  act: PublicDiscussionActRecord,
): PublicDiscussionActCreate => ({
  title: act.title,
  intro: structuredClone(act.intro),
  categoryId: act.categoryId,
  typeId: act.typeId,
  tagIds: [...act.tagIds],
  author: structuredClone(act.author),
  initiator: structuredClone(act.initiator),
  opensAt: act.opensAt,
  closesAt: act.closesAt,
  sections: act.sections.map((section) => ({
    id: section.id,
    anchorKey: section.anchorKey,
    title: section.title,
    content: structuredClone(section.content),
    position: section.position,
  })),
  relatedDocumentIds: [...act.relatedDocumentIds],
})

const consultationWriteFor = (
  consultation: (typeof fixture.consultations)[number],
): PublicDiscussionConsultationCreate => ({
  title: consultation.title,
  description: structuredClone(consultation.description),
  startsAt: consultation.startsAt,
  visibility: consultation.visibility,
  initiator: consultation.initiator
    ? structuredClone(consultation.initiator)
    : null,
  address: structuredClone(consultation.address),
  addressNote: consultation.addressNote,
  actIds: [...consultation.actIds],
})

let context: PublicDiscussionsServerContext
let repository: InMemoryPublicDiscussionsRepository
let generatedId = 700

beforeEach(() => {
  generatedId = 700
  repository = createInMemoryPublicDiscussionsRepository(fixture, {
    generateId: () =>
      `89000000-0000-4000-8000-${String(generatedId++).padStart(12, '0')}`,
  })
  context = {
    actor: null,
    municipality: {
      id: municipalityId,
      organizationId,
      enabledFeatureKeys: [publicDiscussionsFeatureDefinition.key],
    },
    requestId: 'request_public_discussions_test',
    now,
    publicDiscussionsRepository: repository,
  }
})

describe('Public Discussions router', () => {
  it('derives public lifecycle at exact clock boundaries and fails closed', async () => {
    const beforeOpening = {
      ...context,
      now: new Date('2026-08-01T08:59:59.999Z'),
    }
    await expect(
      call(
        publicDiscussionsRouter.acts.get,
        { id: fixture.ids.primaryAct },
        { context: beforeOpening },
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })

    const atOpening = {
      ...context,
      now: new Date('2026-08-01T09:00:00.000Z'),
    }
    await expect(
      call(
        publicDiscussionsRouter.acts.get,
        { id: fixture.ids.primaryAct },
        { context: atOpening },
      ),
    ).resolves.toMatchObject({ lifecycle: 'open', visibility: 'public' })

    const atClosing = {
      ...context,
      now: new Date('2026-09-30T18:00:00.000Z'),
    }
    await expect(
      call(
        publicDiscussionsRouter.acts.get,
        { id: fixture.ids.primaryAct },
        { context: atClosing },
      ),
    ).resolves.toMatchObject({ lifecycle: 'closed' })

    const primaryAct = fixture.acts.find(
      (act) => act.id === fixture.ids.primaryAct,
    )
    const publicConsultation = fixture.consultations.find(
      (consultation) => consultation.visibility === 'public',
    )
    if (!primaryAct?.legacyId || !publicConsultation?.legacyId) {
      throw new Error('The public legacy identifier fixtures are incomplete.')
    }
    await expect(
      call(
        publicDiscussionsRouter.acts.get,
        { id: primaryAct.legacyId },
        { context },
      ),
    ).resolves.toMatchObject({
      id: primaryAct.id,
      publicPath: `/public-discussions/show/${primaryAct.id}`,
    })
    await expect(
      call(
        publicDiscussionsRouter.consultations.get,
        { id: publicConsultation.legacyId },
        { context },
      ),
    ).resolves.toMatchObject({ id: publicConsultation.id })

    const hidden = fixture.acts.find((act) => act.visibility === 'hidden')
    const draft = fixture.acts.find((act) => act.lifecycle === 'draft')
    const hiddenConsultation = fixture.consultations.find(
      (consultation) => consultation.visibility === 'hidden',
    )
    if (
      !hidden?.legacyId ||
      !draft?.legacyId ||
      !hiddenConsultation?.legacyId
    ) {
      throw new Error('The visibility fixture matrix is incomplete.')
    }
    for (const id of [hidden.id, hidden.legacyId, draft.id, draft.legacyId]) {
      await expect(
        call(publicDiscussionsRouter.acts.get, { id }, { context }),
      ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    }
    await expect(
      call(
        publicDiscussionsRouter.consultations.get,
        { id: hiddenConsultation.legacyId },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('hides every endpoint when the municipality feature is disabled', async () => {
    const disabledFixture = createPublicDiscussionsTestFixture(
      '00000000-0000-4000-8000-000000000201',
      'Обріївська громада',
      new Date('2026-01-01T00:00:00.000Z'),
    )
    const disabledContext: PublicDiscussionsServerContext = {
      ...context,
      actor: actorWith([publicDiscussionsFeatureDefinition.permissions.read]),
      municipality: {
        id: disabledFixture.municipalityId,
        organizationId,
        enabledFeatureKeys: [],
      },
      publicDiscussionsRepository:
        createInMemoryPublicDiscussionsRepository(disabledFixture),
    }

    await expect(
      call(publicDiscussionsRouter.overview, {}, { context: disabledContext }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(
      call(
        publicDiscussionsRouter.admin.acts.list,
        {},
        { context: disabledContext },
      ),
    ).rejects.toMatchObject({ code: 'FEATURE_DISABLED' })
  })

  it('enforces municipality organization membership and scoped administration', async () => {
    await expect(
      call(publicDiscussionsRouter.admin.references, {}, { context }),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED' })

    context = {
      ...context,
      actor: actorWith(
        [publicDiscussionsFeatureDefinition.permissions.read],
        undefined,
        'org_other_municipality',
      ),
    }
    await expect(
      call(publicDiscussionsRouter.admin.references, {}, { context }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })

    context = {
      ...context,
      actor: actorWith([publicDiscussionsFeatureDefinition.permissions.read]),
    }
    await expect(
      call(publicDiscussionsRouter.admin.references, {}, { context }),
    ).resolves.toMatchObject({ categories: expect.any(Array) })
    await expect(
      call(
        publicDiscussionsRouter.admin.settings.update,
        {
          expectedRevision: 0,
          data: { about: structuredClone(fixture.settings.about) },
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })

    context = { ...context, actor: null }
    await expect(
      call(
        publicDiscussionsRouter.comments.create,
        {
          target: { kind: 'act', id: fixture.ids.primaryAct },
          parentId: null,
          message: 'Вигаданий коментар.',
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED' })

    context = {
      ...context,
      actor: actorWith([], undefined, 'org_other_municipality'),
    }
    await expect(
      call(
        publicDiscussionsRouter.comments.react,
        {
          target: { kind: 'act', id: fixture.ids.primaryAct },
          reaction: 'like',
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  it('keeps draft section identity, sanitizes Tiptap, and rejects stale revisions', async () => {
    const draft = fixture.acts.find((act) => act.lifecycle === 'draft')
    if (!draft) {
      throw new Error('The draft fixture act is missing.')
    }
    const write: PublicDiscussionActUpdate = {
      id: draft.id,
      expectedRevision: draft.revision,
      ...writeFor(draft),
      intro: {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [{ type: 'text', text: '<script>not markup</script>' }],
          },
        ],
      },
      sections: draft.sections.map((section) => ({
        anchorKey: section.anchorKey,
        title: section.title,
        position: section.position,
        content: {
          type: 'doc',
          content: [
            {
              type: 'paragraph',
              content: [{ type: 'text', text: '<img onerror=bad>' }],
            },
          ],
        },
      })),
    }
    context = {
      ...context,
      actor: actorWith([publicDiscussionsFeatureDefinition.permissions.write]),
    }

    const updated = await call(
      publicDiscussionsRouter.admin.acts.update,
      write,
      { context },
    )
    expect(updated.revision).toBe(1)
    expect(updated.sections.map((section) => section.id)).toEqual(
      draft.sections.map((section) => section.id),
    )
    expect(updated.introHtml).toBe(
      '<p>&lt;script&gt;not markup&lt;/script&gt;</p>',
    )
    expect(updated.sections[0]?.contentHtml).toBe(
      '<p>&lt;img onerror=bad&gt;</p>',
    )
    await expect(
      call(publicDiscussionsRouter.admin.acts.update, write, { context }),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
    expect(repository.listAuditEvents()).toMatchObject([
      { action: 'public-discussions.act.updated' },
    ])
  })

  it('enforces forward-only lifecycle commands and audits each revision', async () => {
    const draft = fixture.acts.find((act) => act.lifecycle === 'draft')
    if (!draft) {
      throw new Error('The draft fixture act is missing.')
    }
    const write = writeFor(draft)
    context = {
      ...context,
      actor: actorWith([
        publicDiscussionsFeatureDefinition.permissions.write,
        publicDiscussionsFeatureDefinition.permissions.publish,
      ]),
    }
    const created = await call(
      publicDiscussionsRouter.admin.acts.create,
      {
        ...write,
        title: 'Нове вигадане обговорення',
        sections: write.sections.map(
          ({ id: _id, ...sectionWithoutIdentity }) => sectionWithoutIdentity,
        ),
      },
      { context },
    )
    expect(created).toMatchObject({ lifecycle: 'draft', revision: 0 })

    const scheduled = await call(
      publicDiscussionsRouter.admin.acts.schedule,
      { id: created.id, expectedRevision: 0 },
      { context },
    )
    expect(scheduled).toMatchObject({ lifecycle: 'open', revision: 1 })
    await expect(
      call(
        publicDiscussionsRouter.admin.acts.update,
        { id: created.id, expectedRevision: 1, ...write },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })

    const visible = await call(
      publicDiscussionsRouter.admin.acts.visibility,
      { id: created.id, expectedRevision: 1, visibility: 'public' },
      { context },
    )
    expect(visible).toMatchObject({ visibility: 'public', revision: 2 })
    const closed = await call(
      publicDiscussionsRouter.admin.acts.close,
      {
        id: created.id,
        expectedRevision: 2,
        reason: 'Вигадана дострокова причина',
      },
      { context },
    )
    expect(closed).toMatchObject({ lifecycle: 'closed', revision: 3 })
    const archived = await call(
      publicDiscussionsRouter.admin.acts.archive,
      { id: created.id, expectedRevision: 3 },
      { context },
    )
    expect(archived).toMatchObject({
      lifecycle: 'archived',
      visibility: 'hidden',
      revision: 4,
    })
    expect(repository.listAuditEvents().map((event) => event.action)).toEqual([
      'public-discussions.act.created',
      'public-discussions.act.scheduled',
      'public-discussions.act.visibility-changed',
      'public-discussions.act.closed',
      'public-discussions.act.archived',
    ])
  })

  it('sanitizes and revision-checks settings and consultations', async () => {
    const consultation = fixture.consultations[0]
    if (!consultation) {
      throw new Error('The consultation fixture is missing.')
    }
    context = {
      ...context,
      actor: actorWith([
        publicDiscussionsFeatureDefinition.permissions.write,
        publicDiscussionsFeatureDefinition.permissions.publish,
      ]),
    }
    const settings = await call(
      publicDiscussionsRouter.admin.settings.update,
      {
        expectedRevision: 0,
        data: {
          about: {
            type: 'doc',
            content: [
              {
                type: 'paragraph',
                content: [{ type: 'text', text: '<script>escaped</script>' }],
              },
            ],
          },
        },
      },
      { context },
    )
    expect(settings).toMatchObject({
      revision: 1,
      aboutHtml: '<p>&lt;script&gt;escaped&lt;/script&gt;</p>',
    })

    const created = await call(
      publicDiscussionsRouter.admin.consultations.create,
      {
        ...consultationWriteFor(consultation),
        title: 'Нова вигадана консультація',
        description: {
          type: 'doc',
          content: [
            {
              type: 'paragraph',
              content: [{ type: 'text', text: '<iframe>escaped</iframe>' }],
            },
          ],
        },
      },
      { context },
    )
    expect(created).toMatchObject({
      revision: 0,
      descriptionHtml: '<p>&lt;iframe&gt;escaped&lt;/iframe&gt;</p>',
    })
    const updated = await call(
      publicDiscussionsRouter.admin.consultations.update,
      {
        id: created.id,
        expectedRevision: 0,
        ...consultationWriteFor(consultation),
        title: 'Оновлена вигадана консультація',
      },
      { context },
    )
    expect(updated).toMatchObject({ revision: 1 })
    await expect(
      call(
        publicDiscussionsRouter.admin.consultations.archive,
        { id: created.id, expectedRevision: 0 },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
    await expect(
      call(
        publicDiscussionsRouter.admin.consultations.archive,
        { id: created.id, expectedRevision: 1 },
        { context },
      ),
    ).resolves.toMatchObject({ revision: 2, archivedAt: expect.any(String) })
  })

  it('resolves managed images from municipality-owned ready objects', async () => {
    const validObjectId = '81000000-0000-4000-8000-000000000981'
    const foreignObjectId = '81000000-0000-4000-8000-000000000982'
    repository = createInMemoryPublicDiscussionsRepository({
      ...fixture,
      storedObjects: [
        {
          id: validObjectId,
          municipalityId,
          ownerFeature: 'public-discussions',
          state: 'ready',
          mediaType: 'image/png',
          imageUrl: `https://images.example.test/${validObjectId}.webp`,
        },
        {
          id: foreignObjectId,
          municipalityId: '00000000-0000-4000-8000-000000000099',
          ownerFeature: 'public-discussions',
          state: 'ready',
          mediaType: 'image/png',
          imageUrl: `https://images.example.test/${foreignObjectId}.webp`,
        },
      ],
    })
    context = {
      ...context,
      actor: actorWith([publicDiscussionsFeatureDefinition.permissions.write]),
      publicDiscussionsRepository: repository,
    }
    const managedDocument = (objectId: string) => ({
      type: 'doc' as const,
      content: [
        {
          type: 'table' as const,
          content: [
            {
              type: 'tableRow' as const,
              content: [
                {
                  type: 'tableCell' as const,
                  attrs: { colspan: 1, rowspan: 1, colwidth: null },
                  content: [
                    {
                      type: 'managedImage' as const,
                      attrs: { objectId, alt: 'Вигадана схема громади' },
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    })

    const saved = await call(
      publicDiscussionsRouter.admin.settings.update,
      {
        expectedRevision: fixture.settings.revision,
        data: { about: managedDocument(validObjectId) },
      },
      { context },
    )
    expect(saved.aboutHtml).toContain(
      `src="https://images.example.test/${validObjectId}.webp"`,
    )
    expect(saved.aboutHtml).toContain('<table>')

    await expect(
      call(
        publicDiscussionsRouter.admin.settings.update,
        {
          expectedRevision: saved.revision,
          data: { about: managedDocument(foreignObjectId) },
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
  })

  it('enforces parent target equality and exactly one reply level', async () => {
    context = { ...context, actor: actorWith([]) }

    await expect(
      call(
        publicDiscussionsRouter.comments.create,
        {
          target: { kind: 'section', id: fixture.ids.primarySection },
          parentId: fixture.ids.topLevelComment,
          message: 'Ціль навмисно не збігається.',
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
    await expect(
      call(
        publicDiscussionsRouter.comments.create,
        {
          target: { kind: 'act', id: fixture.ids.primaryAct },
          parentId: fixture.ids.replyComment,
          message: 'Другий рівень відповіді заборонено.',
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })

    const created = await call(
      publicDiscussionsRouter.comments.create,
      {
        target: { kind: 'act', id: fixture.ids.primaryAct },
        parentId: fixture.ids.topLevelComment,
        message: 'Дозволена вигадана відповідь.',
      },
      { context },
    )
    expect(created.parentId).toBe(fixture.ids.topLevelComment)
    expect(created.replies).toEqual([])

    const closed = fixture.acts.find(
      (act) => act.id !== fixture.ids.primaryAct && act.visibility === 'public',
    )
    if (!closed) {
      throw new Error('The closed fixture act is missing.')
    }
    await expect(
      call(
        publicDiscussionsRouter.comments.create,
        {
          target: { kind: 'act', id: closed.id },
          parentId: null,
          message: 'Закрите обговорення незмінне.',
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
  })

  it('keeps one reaction per actor and derives correct toggle/change counts', async () => {
    context = { ...context, actor: actorWith([]) }
    const target = { kind: 'act' as const, id: fixture.ids.primaryAct }

    const added = await call(
      publicDiscussionsRouter.comments.react,
      { target, reaction: 'like' },
      { context },
    )
    expect(added).toMatchObject({ reaction: 'like', likesCount: 2 })

    const toggled = await call(
      publicDiscussionsRouter.comments.react,
      { target, reaction: 'like' },
      { context },
    )
    expect(toggled).toMatchObject({ reaction: 'none', likesCount: 1 })

    const disliked = await call(
      publicDiscussionsRouter.comments.react,
      { target, reaction: 'dislike' },
      { context },
    )
    expect(disliked).toMatchObject({
      reaction: 'dislike',
      likesCount: 1,
      dislikesCount: 1,
    })

    const changed = await call(
      publicDiscussionsRouter.comments.react,
      { target, reaction: 'like' },
      { context },
    )
    expect(changed).toMatchObject({
      reaction: 'like',
      likesCount: 2,
      dislikesCount: 0,
    })

    const [first, second] = await Promise.all([
      call(
        publicDiscussionsRouter.comments.react,
        { target, reaction: 'like' },
        { context },
      ),
      call(
        publicDiscussionsRouter.comments.react,
        { target, reaction: 'like' },
        { context },
      ),
    ])
    expect([first.reaction, second.reaction]).toEqual(['none', 'like'])
    const detail = await call(
      publicDiscussionsRouter.acts.get,
      { id: fixture.ids.primaryAct },
      { context },
    )
    expect(detail).toMatchObject({
      reaction: 'like',
      likesCount: 2,
      dislikesCount: 0,
    })
  })

  it('retains moderated evidence while public reads blank hidden text', async () => {
    const original = fixture.comments.find(
      (comment) => comment.id === fixture.ids.topLevelComment,
    )
    if (!original) {
      throw new Error('The moderation fixture comment is missing.')
    }
    context = {
      ...context,
      actor: actorWith([
        publicDiscussionsFeatureDefinition.permissions.moderate,
      ]),
    }
    const queue = await call(
      publicDiscussionsRouter.admin.comments.list,
      {
        query: original.actor.displayName,
        moderation: ['visible'],
        targetKinds: [original.target.kind],
        page: 1,
        pageSize: 50,
      },
      { context },
    )
    expect(queue.items).toContainEqual(
      expect.objectContaining({
        id: original.id,
        actId: fixture.ids.primaryAct,
        actor: original.actor,
        message: original.message,
        moderation: 'visible',
      }),
    )
    expect(Object.keys(queue.items[0]?.actor ?? {}).sort()).toEqual([
      'displayName',
      'id',
    ])

    const moderated = await call(
      publicDiscussionsRouter.admin.moderation,
      {
        commentId: original.id,
        moderation: 'hidden',
        expectedUpdatedAt: original.updatedAt,
      },
      { context },
    )
    expect(moderated.message).toBe(original.message)
    await expect(
      call(
        publicDiscussionsRouter.admin.comments.list,
        { moderation: ['hidden'] },
        { context },
      ),
    ).resolves.toMatchObject({
      items: expect.arrayContaining([
        expect.objectContaining({ id: original.id, moderation: 'hidden' }),
      ]),
    })

    context = { ...context, actor: null }
    const list = await call(
      publicDiscussionsRouter.comments.list,
      { target: original.target },
      { context },
    )
    expect(list.items[0]).toMatchObject({
      id: original.id,
      moderation: 'hidden',
      message: '',
    })
    expect(repository.listAuditEvents()[0]).toMatchObject({
      action: 'public-discussions.comment.moderated',
      actor: { municipalityId },
    })
  })

  it('blocks in-use dictionaries and audits revisioned state changes', async () => {
    context = {
      ...context,
      actor: actorWith([
        publicDiscussionsFeatureDefinition.permissions.dictionaries,
      ]),
    }
    await expect(
      call(
        publicDiscussionsRouter.admin.categories.deactivate,
        { id: fixture.ids.usedCategory, expectedRevision: 0 },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })

    const deactivated = await call(
      publicDiscussionsRouter.admin.categories.deactivate,
      { id: fixture.ids.unusedCategory, expectedRevision: 0 },
      { context },
    )
    expect(deactivated).toMatchObject({ isActive: false, revision: 1 })
    await expect(
      call(
        publicDiscussionsRouter.admin.categories.reactivate,
        { id: fixture.ids.unusedCategory, expectedRevision: 0 },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
    const reactivated = await call(
      publicDiscussionsRouter.admin.categories.reactivate,
      { id: fixture.ids.unusedCategory, expectedRevision: 1 },
      { context },
    )
    expect(reactivated).toMatchObject({ isActive: true, revision: 2 })
    expect(repository.listAuditEvents().map((event) => event.action)).toEqual([
      'public-discussions.dictionary.deactivated',
      'public-discussions.dictionary.reactivated',
    ])
  })

  it('requests search projection work only after successful writes', async () => {
    const draft = fixture.acts.find((act) => act.lifecycle === 'draft')
    const consultation = fixture.consultations[0]
    if (!draft || !consultation) {
      throw new Error('The search publisher fixtures are incomplete.')
    }

    const updatedActTitle = 'Оновлене обговорення для пошуку'
    const updatedConsultationTitle = 'Оновлена консультація для пошуку'
    const dictionaryName = 'Нова категорія для пошуку'
    const requestActProjection = vi.fn(async (mutation) => {
      const persisted = await repository.findAdminAct(
        mutation.targetId,
        now,
        null,
      )
      expect(persisted).toMatchObject({
        title: updatedActTitle,
        revision: draft.revision + 1,
      })
    })
    const requestConsultationProjection = vi.fn(async (mutation) => {
      const persisted = await repository.findAdminConsultation(
        mutation.targetId,
        now,
      )
      expect(persisted).toMatchObject({
        title: updatedConsultationTitle,
        revision: consultation.revision + 1,
      })
    })
    const requestFullRebuild = vi.fn(async (mutation) => {
      const persisted = (
        await repository.listDictionaries('category', true)
      ).find(({ id }) => id === mutation.targetId)
      expect(persisted).toMatchObject({ name: dictionaryName, revision: 0 })
    })
    context = {
      ...context,
      actor: actorWith([
        publicDiscussionsFeatureDefinition.permissions.write,
        publicDiscussionsFeatureDefinition.permissions.dictionaries,
      ]),
      publicDiscussionsSearchPublisher: {
        requestActProjection,
        requestConsultationProjection,
        requestFullRebuild,
      },
    }

    const actInput: PublicDiscussionActUpdate = {
      id: draft.id,
      expectedRevision: draft.revision,
      ...writeFor(draft),
      title: updatedActTitle,
    }
    const updatedAct = await call(
      publicDiscussionsRouter.admin.acts.update,
      actInput,
      { context },
    )
    const updatedConsultation = await call(
      publicDiscussionsRouter.admin.consultations.update,
      {
        id: consultation.id,
        expectedRevision: consultation.revision,
        ...consultationWriteFor(consultation),
        title: updatedConsultationTitle,
      },
      { context },
    )
    const createdCategory = await call(
      publicDiscussionsRouter.admin.categories.create,
      { name: dictionaryName, color: null },
      { context },
    )

    expect(requestActProjection).toHaveBeenCalledWith({
      municipalityId,
      requestId: context.requestId,
      action: 'update',
      targetId: updatedAct.id,
    })
    expect(requestConsultationProjection).toHaveBeenCalledWith({
      municipalityId,
      requestId: context.requestId,
      action: 'update',
      targetId: updatedConsultation.id,
    })
    expect(requestFullRebuild).toHaveBeenCalledWith({
      municipalityId,
      requestId: context.requestId,
      action: 'create-category',
      targetId: createdCategory.id,
    })

    await expect(
      call(publicDiscussionsRouter.admin.acts.update, actInput, { context }),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
    expect(requestActProjection).toHaveBeenCalledTimes(1)
    expect(requestConsultationProjection).toHaveBeenCalledTimes(1)
    expect(requestFullRebuild).toHaveBeenCalledTimes(1)
  })
})
