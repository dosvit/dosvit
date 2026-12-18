import { communityStructureUnits } from '@dosvit/community-structure/server/schema'
import { documents } from '@dosvit/documents/server/schema'
import { enterprises } from '@dosvit/enterprises-registry/server/schema'
import { storedObjects } from '@dosvit/stored-objects/schema'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import { describe, expect, it } from 'vitest'

import { createDrizzlePublicDiscussionsRepository } from './drizzle-repository'
import {
  publicDiscussionActDocuments,
  publicDiscussionActReactions,
  publicDiscussionActs,
  publicDiscussionActTags,
  publicDiscussionCategories,
  publicDiscussionCommentReactions,
  publicDiscussionComments,
  publicDiscussionConsultationActs,
  publicDiscussionConsultations,
  publicDiscussionContentObjects,
  publicDiscussionSectionReactions,
  publicDiscussionSections,
  publicDiscussionsSettings,
  publicDiscussionTags,
  publicDiscussionTypes,
} from './schema'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const actorId = '10000000-0000-4000-8000-000000000001'
const unitId = '20000000-0000-4000-8000-000000000001'
const categoryId = '30000000-0000-4000-8000-000000000001'
const typeId = '40000000-0000-4000-8000-000000000001'
const actId = '50000000-0000-4000-8000-000000000001'
const sectionId = '60000000-0000-4000-8000-000000000001'
const commentId = '61000000-0000-4000-8000-000000000001'
const consultationId = '70000000-0000-4000-8000-000000000001'
const imageObjectId = '80000000-0000-4000-8000-000000000001'

const occurredAt = new Date('2026-01-15T12:00:00.000Z')
const createdAt = new Date('2026-01-01T00:00:00.000Z')

describe('Public Discussions Drizzle repository', () => {
  it('serializes and atomically audits a unique reaction upsert', async () => {
    const selectedTables: unknown[] = []
    const transactionOptions: unknown[] = []
    const sequence: string[] = []
    const inserts: Array<{
      readonly table: unknown
      readonly values: unknown
      conflict?: unknown
    }> = []
    const rows = new Map<unknown, readonly unknown[]>([
      [publicDiscussionsSettings, []],
      [
        publicDiscussionCategories,
        [
          {
            id: categoryId,
            name: 'Категорія',
            color: null,
            isActive: true,
            revision: 0,
            createdAt,
            updatedAt: createdAt,
          },
        ],
      ],
      [
        publicDiscussionTypes,
        [
          {
            id: typeId,
            name: 'Тип',
            color: null,
            isActive: true,
            revision: 0,
            createdAt,
            updatedAt: createdAt,
          },
        ],
      ],
      [publicDiscussionTags, []],
      [
        publicDiscussionActs,
        [
          {
            id: actId,
            legacyId: 'legacy-open-act',
            title: 'Відкрите обговорення',
            lifecycle: 'scheduled',
            visibility: 'public',
            intro: {
              type: 'doc',
              content: [
                {
                  type: 'managedImage',
                  attrs: {
                    objectId: imageObjectId,
                    alt: 'Тестова схема обговорення',
                  },
                },
                {
                  type: 'managedImage',
                  attrs: {
                    objectId: imageObjectId,
                    alt: 'Повторне використання тестової схеми',
                  },
                },
              ],
            },
            introHtml: '<p>stale stored projection</p>',
            categoryId,
            typeId,
            authorKind: 'community-structure-unit',
            authorCommunityUnitId: unitId,
            authorEnterpriseId: null,
            initiatorKind: 'community-structure-unit',
            initiatorCommunityUnitId: unitId,
            initiatorEnterpriseId: null,
            opensAt: new Date('2026-01-10T00:00:00.000Z'),
            closesAt: new Date('2026-01-20T00:00:00.000Z'),
            revision: 0,
            createdAt,
            updatedAt: createdAt,
            archivedAt: null,
            closedAt: null,
            closeReason: null,
          },
        ],
      ],
      [publicDiscussionActTags, []],
      [publicDiscussionActDocuments, []],
      [
        publicDiscussionSections,
        [
          {
            id: sectionId,
            actId,
            anchorKey: 'main',
            title: null,
            content: { type: 'doc', content: [] },
            contentHtml: '<p></p>',
            position: 0,
          },
        ],
      ],
      [
        publicDiscussionComments,
        [
          {
            id: commentId,
            targetKind: 'section',
            actId: null,
            sectionId,
            parentId: null,
            actorId,
            actorDisplayName: 'Вигаданий учасник',
            message: 'Перевірка черги модерації.',
            moderation: 'visible',
            createdAt,
            updatedAt: createdAt,
          },
        ],
      ],
      [publicDiscussionActReactions, []],
      [publicDiscussionSectionReactions, []],
      [publicDiscussionCommentReactions, []],
      [
        publicDiscussionConsultations,
        [
          {
            id: consultationId,
            legacyId: 'legacy-public-consultation',
            title: 'Відкрита консультація',
            description: { type: 'doc', content: [] },
            descriptionHtml: '<p></p>',
            startsAt: new Date('2026-01-18T12:00:00.000Z'),
            visibility: 'public',
            initiatorKind: null,
            initiatorCommunityUnitId: null,
            initiatorEnterpriseId: null,
            address: {
              displayLabel: 'Тестова площа, 1',
              country: 'Україна',
              countryCode: 'UA',
              region: 'Тестова область',
              district: null,
              locality: 'Тестове',
              street: 'Тестова площа',
              building: '1',
              apartment: null,
              postcode: '00001',
              provider: 'manual',
              providerPlaceId: null,
              latitude: null,
              longitude: null,
            },
            addressNote: null,
            revision: 0,
            createdAt,
            updatedAt: createdAt,
            archivedAt: null,
          },
        ],
      ],
      [publicDiscussionConsultationActs, []],
      [
        publicDiscussionContentObjects,
        [
          {
            ownerKind: 'act-intro',
            ownerId: actId,
            objectId: imageObjectId,
            position: 0,
          },
          {
            ownerKind: 'act-intro',
            ownerId: actId,
            objectId: imageObjectId,
            position: 1,
          },
        ],
      ],
      [
        storedObjects,
        [
          {
            id: imageObjectId,
            municipalityId,
            ownerFeature: 'public-discussions',
            objectKey: `originals/${municipalityId}/public-discussions/${imageObjectId}.png`,
            mediaType: 'image/png',
            state: 'ready',
          },
        ],
      ],
      [
        communityStructureUnits,
        [
          {
            id: unitId,
            slug: 'test-unit',
            kind: 'department',
            title: 'Тестовий підрозділ',
            familyName: null,
            givenName: null,
            patronymic: null,
            position: null,
          },
        ],
      ],
      [enterprises, []],
      [documents, []],
    ])

    const executor = {
      select() {
        let table: unknown
        const builder = {
          from(nextTable: unknown) {
            table = nextTable
            selectedTables.push(nextTable)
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
      insert(table: unknown) {
        return {
          values(values: unknown) {
            sequence.push('insert')
            const insertion: (typeof inserts)[number] = { table, values }
            inserts.push(insertion)
            return {
              onConflictDoUpdate(conflict: unknown) {
                sequence.push('upsert')
                insertion.conflict = conflict
                return Promise.resolve()
              },
            }
          },
        }
      },
    }
    const fakeDatabase = {
      transaction(
        operation: (transaction: typeof executor) => Promise<unknown>,
        options: unknown,
      ) {
        transactionOptions.push(options)
        return operation(executor)
      },
    } as unknown as NodePgDatabase<Record<string, never>>

    const repository = createDrizzlePublicDiscussionsRepository(fakeDatabase, {
      municipalityId,
      objectImageUrl: (objectId) => `/media/${objectId}.webp`,
      createAuditWriter: () => ({
        append: async () => {
          sequence.push('audit')
        },
      }),
    })

    const result = await repository.setReaction(
      { kind: 'act', id: actId },
      'like',
      {
        actor: {
          id: actorId,
          municipalityId,
          subject: 'test-subject',
          organizationId: 'test-organization',
          displayName: 'Тестовий учасник',
        },
        requestId: 'test-request',
        occurredAt,
      },
      occurredAt,
    )
    const overview = await repository.overview(occurredAt)
    const actByLegacyId = await repository.findPublicAct(
      'legacy-open-act',
      occurredAt,
      null,
    )
    const consultationByLegacyId = await repository.findPublicConsultation(
      'legacy-public-consultation',
      occurredAt,
    )
    const moderationQueue = await repository.listAdminComments({
      query: 'черги',
      moderation: ['visible'],
      targetKinds: ['section'],
      page: 1,
      pageSize: 50,
    })

    expect(result).toMatchObject({
      kind: 'saved',
      result: { reaction: 'like', likesCount: 1, dislikesCount: 0 },
    })
    expect(overview.statistics).toMatchObject({ publicActs: 1, openActs: 1 })
    expect(actByLegacyId).toMatchObject({
      id: actId,
      publicPath: `/public-discussions/show/${actId}`,
    })
    expect(actByLegacyId?.introHtml).toContain(
      `src="/media/${imageObjectId}.webp"`,
    )
    expect(
      actByLegacyId?.introHtml.match(
        new RegExp(`src="/media/${imageObjectId}\\.webp"`, 'gu'),
      ),
    ).toHaveLength(2)
    expect(actByLegacyId?.introHtml).not.toContain('stale stored projection')
    expect(consultationByLegacyId).toMatchObject({ id: consultationId })
    expect(moderationQueue).toMatchObject({
      total: 1,
      items: [
        {
          id: commentId,
          actId,
          target: { kind: 'section', id: sectionId },
          targetLabel: 'Відкрите обговорення · main',
          actor: { id: actorId, displayName: 'Вигаданий учасник' },
        },
      ],
    })
    expect(transactionOptions).toEqual([
      { isolationLevel: 'serializable' },
      { isolationLevel: 'repeatable read', accessMode: 'read only' },
      { isolationLevel: 'repeatable read', accessMode: 'read only' },
      { isolationLevel: 'repeatable read', accessMode: 'read only' },
      { isolationLevel: 'repeatable read', accessMode: 'read only' },
    ])
    expect(sequence).toEqual(['lock', 'audit', 'insert', 'upsert'])
    expect(inserts).toHaveLength(1)
    expect(inserts[0]).toMatchObject({
      table: publicDiscussionActReactions,
      values: {
        actId,
        actorId,
        reaction: 'like',
        createdAt: occurredAt,
        updatedAt: occurredAt,
      },
    })
    expect(inserts[0]?.conflict).toBeDefined()
    expect(selectedTables).toEqual(
      expect.arrayContaining([
        communityStructureUnits,
        enterprises,
        documents,
        publicDiscussionActs,
        publicDiscussionActReactions,
        publicDiscussionContentObjects,
        storedObjects,
      ]),
    )
  })
})
