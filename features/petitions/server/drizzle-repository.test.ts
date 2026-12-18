import { communityStructureUnits } from '@dosvit/community-structure/server/schema'
import { documents, documentTypes } from '@dosvit/documents/server/schema'
import { enterprises } from '@dosvit/enterprises-registry/server/schema'
import {
  newsArticles,
  newsArticleTags,
  newsCategories,
  newsTags,
} from '@dosvit/news/server/schema'
import { storedObjects } from '@dosvit/stored-objects/schema'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import { describe, expect, it } from 'vitest'

import { createDrizzlePetitionsRepository } from './drizzle-repository'
import type { PetitionRecord } from './model'
import {
  petitionCategories,
  petitionFiles,
  petitionHelp,
  petitionLifecycleEvents,
  petitionNotificationDeliveries,
  petitionOutboxIntents,
  petitionReceptionContacts,
  petitionReceptionPoints,
  petitionReceptionSchedules,
  petitionSettings,
  petitionSettingsDocuments,
  petitionSettingsNews,
  petitionState,
  petitions,
  petitionVotes,
} from './schema'
import { createPetitionsTestFixture } from './test-fixture'

const municipalityId = '00000000-0000-4000-8000-000000000101'

const petitionRow = (petition: PetitionRecord) => ({
  id: petition.id,
  number: petition.number,
  source: petition.source,
  lifecycle: petition.lifecycle,
  categoryId: petition.categoryId,
  title: petition.title,
  authorActorId: petition.author.actorId,
  authorDisplayName: petition.author.displayName,
  authorEmail: petition.author.email,
  authorPhone: petition.author.phone,
  submittedByActorId: petition.submittedBy.actorId,
  submittedByDisplayName: petition.submittedBy.displayName,
  submittedByEmail: petition.submittedBy.email,
  submittedByPhone: petition.submittedBy.phone,
  body: petition.body,
  bodyHtml: petition.bodyHtml,
  bodyText: petition.bodyText,
  response: petition.response,
  responseHtml: petition.responseHtml,
  responseText: petition.responseText,
  responsibleKind: petition.responsible?.kind ?? null,
  responsibleReferenceId: petition.responsible?.referenceId ?? null,
  responsibleCommunityUnitId:
    petition.responsible?.kind === 'community-structure-unit' &&
    !petition.responsible.isHistorical
      ? petition.responsible.referenceId
      : null,
  responsibleEnterpriseId:
    petition.responsible?.kind === 'enterprise' &&
    !petition.responsible.isHistorical
      ? petition.responsible.referenceId
      : null,
  responsibleTitle: petition.responsible?.title ?? null,
  responsiblePublicPath: petition.responsible?.publicPath ?? null,
  responsibleIsHistorical: petition.responsible?.isHistorical ?? null,
  requiredSignatureCount: petition.requiredSignatureCount,
  signatureDurationDays: petition.signatureDurationDays,
  publishedAt: petition.publishedAt ? new Date(petition.publishedAt) : null,
  signatureDeadlineAt: petition.signatureDeadlineAt
    ? new Date(petition.signatureDeadlineAt)
    : null,
  answeredAt: petition.answeredAt ? new Date(petition.answeredAt) : null,
  revision: petition.revision,
  createdAt: new Date(petition.createdAt),
  updatedAt: new Date(petition.updatedAt),
})

describe('Petitions Drizzle repository', () => {
  it('serializes a boundary-window signature and atomically writes audit plus the unique vote', async () => {
    const fixture = createPetitionsTestFixture(municipalityId)
    const target = fixture.petitions.find(
      ({ id }) => id === fixture.ids.beforeDeadlinePetition,
    )
    const signer = fixture.members.find(
      ({ actor }) => actor.actorId === fixture.ids.signer,
    )
    if (!target || !signer) throw new Error('Fixture is incomplete.')

    const news = fixture.news[0]
    const document = fixture.documents[0]
    const unit = fixture.communityStructureUnits[0]
    const enterprise = fixture.enterprises[0]
    if (!news || !document || !unit || !enterprise) {
      throw new Error('Fixture references are incomplete.')
    }

    const rows = new Map<unknown, readonly unknown[]>([
      [
        petitionSettings,
        [
          {
            singleton: true,
            requiredSignatureCount: fixture.settings.requiredSignatureCount,
            signatureDurationDays: fixture.settings.signatureDurationDays,
            profileRequirements: fixture.settings.profileRequirements,
            consentContent: fixture.settings.consent.content,
            consentContentHtml: fixture.settings.consent.contentHtml,
            consentVersion: fixture.settings.consent.version,
            consentEffectiveAt: new Date(fixture.settings.consent.effectiveAt),
            moderationReminderHours: fixture.settings.moderationReminderHours,
            responseReminderHours: fixture.settings.responseReminderHours,
            revision: fixture.settings.revision,
            createdAt: new Date(fixture.settings.createdAt),
            updatedAt: new Date(fixture.settings.updatedAt),
          },
        ],
      ],
      [
        petitionState,
        [{ singleton: true, numberSequence: fixture.numberSequence }],
      ],
      [
        petitionHelp,
        [
          {
            singleton: true,
            content: fixture.help.content,
            contentHtml: fixture.help.contentHtml,
            version: fixture.help.version,
            effectiveAt: new Date(fixture.help.effectiveAt),
            revision: fixture.help.revision,
            createdAt: new Date(fixture.help.createdAt),
            updatedAt: new Date(fixture.help.updatedAt),
          },
        ],
      ],
      [
        petitionCategories,
        fixture.categories.map((category) => ({
          ...category,
          createdAt: new Date(category.createdAt),
          updatedAt: new Date(category.updatedAt),
        })),
      ],
      [petitionReceptionPoints, []],
      [petitionReceptionSchedules, []],
      [petitionReceptionContacts, []],
      [petitions, fixture.petitions.map(petitionRow)],
      [
        petitionFiles,
        fixture.petitions.flatMap((petition) =>
          petition.files.map((file) => ({
            id: file.relationId,
            petitionId: petition.id,
            objectId: file.objectId,
            role: file.role,
            title: file.title,
            position: file.position,
            originalName: file.originalName,
            mediaType: file.mediaType,
            byteSize: file.byteSize,
          })),
        ),
      ],
      [
        petitionVotes,
        fixture.petitions.flatMap((petition) =>
          petition.votes.map((vote) => ({
            petitionId: petition.id,
            actorId: vote.actor.actorId,
            actorSnapshot: vote.actor,
            signedAt: new Date(vote.signedAt),
            consentVersion: vote.consentVersion,
            imported: vote.imported,
          })),
        ),
      ],
      [
        petitionLifecycleEvents,
        fixture.petitions.flatMap((petition) =>
          petition.history.map((event, position) => ({
            id: event.id,
            petitionId: petition.id,
            position,
            fromLifecycle: event.from,
            toLifecycle: event.to,
            actor: event.actor,
            reason: event.reason,
            imported: event.imported,
            createdAt: new Date(event.createdAt),
          })),
        ),
      ],
      [
        petitionSettingsNews,
        fixture.settings.relatedNewsIds.map((newsArticleId, position) => ({
          settingsSingleton: true,
          newsArticleId,
          position,
        })),
      ],
      [
        petitionSettingsDocuments,
        fixture.settings.relatedDocumentIds.map((documentId, position) => ({
          settingsSingleton: true,
          documentId,
          position,
        })),
      ],
      [
        petitionNotificationDeliveries,
        fixture.notifications.map((notification) => ({
          ...notification,
          nextAttemptAt: notification.nextAttemptAt
            ? new Date(notification.nextAttemptAt)
            : null,
          deliveredAt: notification.deliveredAt
            ? new Date(notification.deliveredAt)
            : null,
          createdAt: new Date(notification.createdAt),
          updatedAt: new Date(notification.updatedAt),
        })),
      ],
      [
        petitionOutboxIntents,
        (fixture.outboxIntents ?? []).map((intent) => ({
          ...intent,
          availableAt: new Date(intent.availableAt),
          processedAt: intent.processedAt ? new Date(intent.processedAt) : null,
          createdAt: new Date(intent.createdAt),
        })),
      ],
      [
        storedObjects,
        fixture.storedObjects
          .filter(({ ownerFeature }) => ownerFeature === 'petitions')
          .map((object) => ({
            id: object.id,
            municipalityId: object.municipalityId,
            ownerFeature: object.ownerFeature,
            objectKey: object.objectKey,
            originalName: object.originalName,
            mediaType: object.mediaType,
            sizeBytes: object.byteSize,
            state: object.state,
          })),
      ],
      [
        communityStructureUnits,
        [
          {
            id: unit.id,
            slug: unit.slug,
            kind: unit.kind,
            title: unit.kind === 'department' ? unit.label : null,
            familyName: unit.kind === 'person' ? unit.label : null,
            givenName: null,
            patronymic: null,
            position: unit.position,
          },
        ],
      ],
      [enterprises, [enterprise]],
      [
        documents,
        [
          {
            id: document.id,
            number: document.number,
            title: document.title,
            publicationDate: document.publicationDate,
            typeId: document.type.id,
            typeTitle: document.type.title,
            typeColor: document.type.color,
            typeSortOrder: document.type.sortOrder,
            typeIsActive: document.type.isActive,
          },
        ],
      ],
      [documentTypes, []],
      [newsCategories, [news.category]],
      [newsTags, news.tags],
      [
        newsArticles,
        [
          {
            id: news.id,
            slug: news.slug,
            title: news.title,
            teaser: news.teaser,
            categoryId: news.category.id,
            state: 'published',
            publishedAt: new Date(news.publishedAt),
            isPinned: news.isPinned,
            isHighlighted: news.isHighlighted,
            updatedAt: new Date(news.updatedAt),
          },
        ],
      ],
      [
        newsArticleTags,
        news.tags.map((tag) => ({ articleId: news.id, tagId: tag.id })),
      ],
    ])

    const transactionOptions: unknown[] = []
    const sequence: string[] = []
    const inserts: Array<{
      readonly table: unknown
      readonly values: unknown
    }> = []
    const executor = {
      select() {
        let table: unknown
        const builder = {
          from(nextTable: unknown) {
            table = nextTable
            return builder
          },
          where() {
            return builder
          },
          innerJoin() {
            return builder
          },
          orderBy() {
            return Promise.resolve(rows.get(table) ?? [])
          },
        }
        return builder
      },
      execute() {
        sequence.push('lock')
        return Promise.resolve({ rows: [] })
      },
      update(table: unknown) {
        return {
          set(values: unknown) {
            return {
              where() {
                sequence.push(
                  table === petitionState ? 'state-touch' : 'update-petition',
                )
                return Promise.resolve(values)
              },
            }
          },
        }
      },
      insert(table: unknown) {
        return {
          values(values: unknown) {
            sequence.push(table === petitionVotes ? 'insert-vote' : 'insert')
            inserts.push({ table, values })
            return Promise.resolve()
          },
        }
      },
    }
    const database = {
      transaction(
        operation: (transaction: typeof executor) => Promise<unknown>,
        options: unknown,
      ) {
        transactionOptions.push(options)
        return operation(executor)
      },
    } as unknown as NodePgDatabase<Record<string, never>>

    const repository = createDrizzlePetitionsRepository(database, {
      municipalityId,
      memberProfiles: fixture.members,
      createAuditWriter: () => ({
        append: async () => {
          sequence.push('audit')
        },
      }),
      objectDownloadUrl: (_objectId, objectKey) =>
        `https://objects.example.test/${objectKey}`,
      generateId: () => '85100000-0000-4000-8000-000000009999',
    })

    const result = await repository.sign(
      target.id,
      fixture.settings.consent.version,
      {
        actor: {
          actorId: signer.actor.actorId,
          displayName: signer.actor.displayName,
          email: signer.actor.email,
          phone: signer.actor.phone,
          municipalityId,
          subject: 'test-subject',
          organizationId: 'test-organization',
        },
        requestId: 'test-request',
        occurredAt: fixture.clock,
      },
    )

    expect(result).toMatchObject({
      kind: 'ok',
      value: {
        petitionId: target.id,
        signatureCount: 1,
        state: { canSign: false, reason: 'already-signed' },
      },
    })
    expect(transactionOptions).toEqual([{ isolationLevel: 'serializable' }])
    expect(sequence).toEqual([
      'lock',
      'state-touch',
      'audit',
      'update-petition',
      'insert-vote',
    ])
    expect(inserts).toContainEqual({
      table: petitionVotes,
      values: [
        expect.objectContaining({
          petitionId: target.id,
          actorId: signer.actor.actorId,
          consentVersion: fixture.settings.consent.version,
          signedAt: fixture.clock,
        }),
      ],
    })
  })
})
