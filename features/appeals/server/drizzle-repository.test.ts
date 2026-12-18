import { communityStructureUnits } from '@dosvit/community-structure/server/schema'
import { documents } from '@dosvit/documents/server/schema'
import { enterprises } from '@dosvit/enterprises-registry/server/schema'
import { storedObjects } from '@dosvit/stored-objects/schema'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import { describe, expect, it } from 'vitest'

import { createDrizzleAppealsRepository } from './drizzle-repository'
import type {
  AppealMemberProfile,
  AppealRecord,
  AppealsRepositorySeed,
} from './model'
import {
  appealFiles,
  appealNotificationDeliveries,
  appealSettings,
  appealSettingsDocuments,
  appealState,
  appealStatusEvents,
  appealStatuses,
  appealStatusTransitions,
  appeals,
  appealTopics,
} from './schema'
import {
  type AppealsTestFixture,
  createAppealsTestFixture,
} from './test-fixture'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const occurredAt = new Date('2026-08-15T12:00:00.000Z')
const fixture = createAppealsTestFixture(
  municipalityId,
  'Вигадана тестова громада',
  new Date('2026-01-15T10:00:00.000Z'),
)

const required = <Value>(value: Value | undefined, label: string): Value => {
  if (value === undefined) {
    throw new Error(`Missing test ${label}.`)
  }
  return value
}

const responsibleColumns = (appeal: AppealRecord) => {
  const responsible = appeal.responsible
  if (!responsible) {
    return {
      responsibleKind: null,
      responsibleReferenceId: null,
      responsibleCommunityUnitId: null,
      responsibleEnterpriseId: null,
      responsibleTitle: null,
      responsiblePublicPath: null,
      responsibleIsHistorical: null,
    }
  }
  return {
    responsibleKind: responsible.kind,
    responsibleReferenceId: responsible.referenceId,
    responsibleCommunityUnitId:
      responsible.kind === 'community-structure-unit' &&
      !responsible.isHistorical
        ? responsible.referenceId
        : null,
    responsibleEnterpriseId:
      responsible.kind === 'enterprise' && !responsible.isHistorical
        ? responsible.referenceId
        : null,
    responsibleTitle: responsible.title,
    responsiblePublicPath: responsible.publicPath,
    responsibleIsHistorical: responsible.isHistorical,
  }
}

const rowsFromFixture = (
  source: AppealsTestFixture,
): Map<unknown, readonly unknown[]> => {
  const settings = source.settings
  const rows = new Map<unknown, readonly unknown[]>([
    [
      appealSettings,
      [
        {
          singleton: true,
          profileRequirements: structuredClone(settings.profileRequirements),
          rulesContent: structuredClone(settings.rules.content),
          rulesContentHtml: settings.rules.contentHtml,
          rulesVersion: settings.rules.version,
          rulesEffectiveAt: new Date(settings.rules.effectiveAt),
          termsContent: structuredClone(settings.terms.content),
          termsContentHtml: settings.terms.contentHtml,
          termsVersion: settings.terms.version,
          termsEffectiveAt: new Date(settings.terms.effectiveAt),
          reminderAfterHours: settings.reminderAfterHours,
          revision: settings.revision,
          createdAt: new Date(settings.createdAt),
          updatedAt: new Date(settings.updatedAt),
        },
      ],
    ],
    [
      appealState,
      [
        {
          singleton: true,
          numberSequence: source.numberSequence,
          workflowRevision: source.workflowRevision,
        },
      ],
    ],
    [
      appealTopics,
      source.topics.map((topic) => ({
        ...topic,
        createdAt: new Date(topic.createdAt),
        updatedAt: new Date(topic.updatedAt),
      })),
    ],
    [
      appealStatuses,
      source.statuses.map((status) => ({
        ...status,
        createdAt: new Date(status.createdAt),
        updatedAt: new Date(status.updatedAt),
      })),
    ],
    [appealStatusTransitions, source.transitionRules],
    [
      appeals,
      source.appeals.map((appeal) => ({
        id: appeal.id,
        number: appeal.number,
        source: appeal.source,
        type: appeal.type,
        isPublic: appeal.isPublic,
        topicId: appeal.topicId,
        statusId: appeal.statusId,
        authorActorId: appeal.author.actorId,
        authorDisplayName: appeal.author.displayName,
        authorEmail: appeal.author.email,
        authorPhone: appeal.author.phone,
        submittedByActorId: appeal.submittedBy.actorId,
        submittedByDisplayName: appeal.submittedBy.displayName,
        submittedByEmail: appeal.submittedBy.email,
        submittedByPhone: appeal.submittedBy.phone,
        body: structuredClone(appeal.body),
        bodyHtml: appeal.bodyHtml,
        bodyText: appeal.bodyText,
        response: structuredClone(appeal.response),
        responseHtml: appeal.responseHtml,
        responseText: appeal.responseText,
        address: structuredClone(appeal.address),
        ...responsibleColumns(appeal),
        revision: appeal.revision,
        createdAt: new Date(appeal.createdAt),
        updatedAt: new Date(appeal.updatedAt),
      })),
    ],
    [
      appealFiles,
      source.appeals.flatMap((appeal) =>
        appeal.files.map((file) => ({
          id: file.relationId,
          appealId: appeal.id,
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
      appealStatusEvents,
      source.appeals.flatMap((appeal) =>
        appeal.history.map((event, position) => ({
          id: event.id,
          appealId: appeal.id,
          position,
          fromStatus: structuredClone(event.fromStatus),
          toStatus: structuredClone(event.toStatus),
          actor: structuredClone(event.actor),
          reason: event.reason,
          createdAt: new Date(event.createdAt),
          imported: event.imported,
        })),
      ),
    ],
    [
      appealSettingsDocuments,
      settings.relatedDocumentIds.map((documentId, position) => ({
        settingsSingleton: true,
        documentId,
        position,
      })),
    ],
    [
      appealNotificationDeliveries,
      source.notifications.map((notification) => ({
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
      storedObjects,
      source.storedObjects
        .filter(
          (object) =>
            object.municipalityId === source.municipalityId &&
            object.ownerFeature === 'appeals',
        )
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
      source.communityStructureUnits.map((unit) => ({
        id: unit.id,
        slug: unit.slug,
        kind: unit.kind,
        title: unit.kind === 'department' ? unit.label : null,
        familyName: unit.kind === 'person' ? unit.label : null,
        givenName: null,
        patronymic: null,
        position: unit.position,
      })),
    ],
    [
      enterprises,
      source.enterprises.map((enterprise) => ({
        id: enterprise.id,
        slug: enterprise.slug,
        title: enterprise.title,
        status: enterprise.status,
      })),
    ],
    [
      documents,
      source.documents.map((document) => ({
        id: document.id,
        number: document.number,
        title: document.title,
        publicationDate: document.publicationDate,
        typeId: document.type.id,
        typeTitle: document.type.title,
        typeColor: document.type.color,
        typeSortOrder: document.type.sortOrder,
        typeIsActive: document.type.isActive,
      })),
    ],
  ])
  return rows
}

type WriteRecord = {
  readonly table: unknown
  readonly values: unknown
  conflict?: unknown
}

const createDatabaseDouble = (
  rows: ReadonlyMap<unknown, readonly unknown[]>,
  retryCodes: readonly string[] = [],
) => {
  const transactionOptions: unknown[] = []
  const selectedTables: unknown[] = []
  const inserts: WriteRecord[] = []
  const updates: WriteRecord[] = []
  const deletes: unknown[] = []
  const sequence: string[] = []
  let serializableAttempt = 0

  const executor = {
    select() {
      let table: unknown
      const resolve = () => Promise.resolve(rows.get(table) ?? [])
      const builder = {
        from(nextTable: unknown) {
          table = nextTable
          selectedTables.push(nextTable)
          return builder
        },
        innerJoin() {
          return builder
        },
        where() {
          return builder
        },
        orderBy() {
          return resolve()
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
          const write: WriteRecord = { table, values }
          inserts.push(write)
          const completion = Promise.resolve()
          return Object.assign(completion, {
            onConflictDoUpdate(conflict: unknown) {
              sequence.push('upsert')
              write.conflict = conflict
              return Promise.resolve()
            },
          })
        },
      }
    },
    update(table: unknown) {
      return {
        set(values: unknown) {
          sequence.push('update')
          updates.push({ table, values })
          return {
            where() {
              return Promise.resolve()
            },
          }
        },
      }
    },
    delete(table: unknown) {
      sequence.push('delete')
      deletes.push(table)
      return Object.assign(Promise.resolve(), {
        where() {
          return Promise.resolve()
        },
      })
    },
  }

  const database = {
    transaction(
      operation: (transaction: typeof executor) => Promise<unknown>,
      options: { readonly isolationLevel?: string },
    ) {
      transactionOptions.push(options)
      if (options.isolationLevel === 'serializable') {
        const code = retryCodes[serializableAttempt]
        serializableAttempt += 1
        if (code) {
          return Promise.reject(Object.assign(new Error(code), { code }))
        }
      }
      return operation(executor)
    },
  } as unknown as NodePgDatabase<Record<string, never>>

  return {
    database,
    transactionOptions,
    selectedTables,
    inserts,
    updates,
    deletes,
    sequence,
  }
}

const member = (
  source: AppealsRepositorySeed,
  actorId: string,
): AppealMemberProfile =>
  required(
    source.members.find((profile) => profile.actor.actorId === actorId),
    `member ${actorId}`,
  )

const mutationFor = (
  profile: AppealMemberProfile,
  actorMunicipalityId = municipalityId,
) => ({
  actor: {
    ...profile.actor,
    municipalityId: actorMunicipalityId,
    subject: `subject_${profile.actor.actorId}`,
    organizationId: 'org_test_hromada',
  },
  requestId: 'request_appeals_drizzle_test',
  occurredAt,
})

describe('Appeals Drizzle repository', () => {
  it('hydrates a repeatable snapshot with live references and signed objects', async () => {
    const double = createDatabaseDouble(rowsFromFixture(fixture))
    const signed: unknown[] = []
    const repository = createDrizzleAppealsRepository(double.database, {
      municipalityId,
      memberProfiles: fixture.members,
      hotline: fixture.hotline,
      createAuditWriter: () => ({ append: async () => undefined }),
      objectDownloadUrl: (objectId, objectKey, expiresAt) => {
        signed.push({ objectId, objectKey, expiresAt })
        return `https://signed.example.test/${objectId}`
      },
    })

    const detail = await repository.findAdmin(fixture.ids.resolvedAppeal)
    const enterpriseDetail = await repository.findAdmin(
      fixture.ids.staffCreatedAppeal,
    )
    const settings = await repository.getSettings()
    const download = await repository.downloadAdmin(
      fixture.ids.coverRelation,
      occurredAt,
    )

    expect(detail?.responsible).toMatchObject({
      kind: 'community-structure-unit',
      unit: { id: fixture.communityStructureUnits[0]?.id },
      isHistorical: false,
    })
    expect(enterpriseDetail?.responsible).toMatchObject({
      kind: 'enterprise',
      enterprise: { id: fixture.enterprises[0]?.id },
      isHistorical: false,
    })
    expect(settings.relatedDocuments.map(({ id }) => id)).toEqual(
      fixture.settings.relatedDocumentIds,
    )
    expect(download?.url).toBe(
      `https://signed.example.test/${fixture.ids.readyImageObject}`,
    )
    expect(signed).toHaveLength(1)
    expect(double.transactionOptions).toHaveLength(4)
    expect(double.transactionOptions).toEqual(
      expect.arrayContaining([
        { isolationLevel: 'repeatable read', accessMode: 'read only' },
      ]),
    )
    expect(double.selectedTables).toEqual(
      expect.arrayContaining([
        communityStructureUnits,
        enterprises,
        documents,
        storedObjects,
        appeals,
        appealStatusEvents,
      ]),
    )
  })

  it('serializes, audits, and persists an appeal with an owned cover', async () => {
    const double = createDatabaseDouble(rowsFromFixture(fixture))
    const auditEvents: unknown[] = []
    let generated = 800
    const repository = createDrizzleAppealsRepository(double.database, {
      municipalityId,
      memberProfiles: fixture.members,
      hotline: fixture.hotline,
      createAuditWriter: () => ({
        append: async (event) => {
          double.sequence.push('audit')
          auditEvents.push(event)
        },
      }),
      objectDownloadUrl: (objectId) =>
        `https://signed.example.test/${objectId}`,
      generateId: () =>
        `99000000-0000-4000-8000-${String(generated++).padStart(12, '0')}`,
    })
    const owner = member(fixture, fixture.ids.owner)
    const sourceAppeal = required(fixture.appeals[0], 'source appeal')

    const result = await repository.createMine(
      owner.actor.actorId,
      {
        type: 'proposal',
        topicId: fixture.ids.primaryTopic,
        isPublic: true,
        body: structuredClone(sourceAppeal.body),
        bodyHtml: sourceAppeal.bodyHtml,
        bodyText: 'Нове вигадане звернення з обкладинкою.',
        address: { kind: 'none' },
        coverObjectId: fixture.ids.readyImageObject,
        gallery: [],
        videos: [],
        documents: [],
      },
      mutationFor(owner),
    )

    expect(result).toMatchObject({
      kind: 'ok',
      value: {
        number: 'ЗВ-000005',
        media: { cover: { originalName: 'fictional-cover.jpg' } },
      },
    })
    expect(auditEvents).toHaveLength(1)
    expect(auditEvents[0]).toMatchObject({ action: 'appeals.created' })
    expect(double.transactionOptions).toEqual([
      { isolationLevel: 'serializable' },
    ])
    expect(double.inserts.map(({ table }) => table)).toEqual(
      expect.arrayContaining([
        appeals,
        appealFiles,
        appealStatusEvents,
        appealNotificationDeliveries,
      ]),
    )
    expect(double.updates).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          table: appealState,
          values: expect.objectContaining({ numberSequence: 5 }),
        }),
      ]),
    )
    expect(double.sequence.indexOf('audit')).toBeLessThan(
      double.sequence.indexOf('insert'),
    )
  })

  it('retries a serialization conflict and persists one notification retry', async () => {
    const sparse = createAppealsTestFixture(
      '00000000-0000-4000-8000-000000000101',
      'Вигадана громада Веселка',
      new Date('2026-01-15T10:00:00.000Z'),
    )
    const double = createDatabaseDouble(rowsFromFixture(sparse), ['40001'])
    const auditEvents: unknown[] = []
    const repository = createDrizzleAppealsRepository(double.database, {
      municipalityId: sparse.municipalityId,
      memberProfiles: sparse.members,
      hotline: sparse.hotline,
      createAuditWriter: () => ({
        append: async (event) => {
          auditEvents.push(event)
        },
      }),
      objectDownloadUrl: (objectId) =>
        `https://signed.example.test/${objectId}`,
    })

    const result = await repository.retryNotification(
      sparse.ids.failedNotification,
      mutationFor(member(sparse, sparse.ids.owner), sparse.municipalityId),
    )

    expect(result).toMatchObject({
      kind: 'ok',
      value: {
        id: sparse.ids.failedNotification,
        state: 'pending',
        nextAttemptAt: occurredAt.toISOString(),
        lastErrorCode: null,
      },
    })
    expect(double.transactionOptions).toEqual([
      { isolationLevel: 'serializable' },
      { isolationLevel: 'serializable' },
    ])
    expect(auditEvents).toHaveLength(1)
    expect(double.updates).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          table: appealNotificationDeliveries,
          values: expect.objectContaining({ state: 'pending' }),
        }),
      ]),
    )
  })

  it('rejects non-Appeals stored objects without audit or feature writes', async () => {
    const double = createDatabaseDouble(rowsFromFixture(fixture))
    const auditEvents: unknown[] = []
    const repository = createDrizzleAppealsRepository(double.database, {
      municipalityId,
      memberProfiles: fixture.members,
      createAuditWriter: () => ({
        append: async (event) => {
          auditEvents.push(event)
        },
      }),
      objectDownloadUrl: (objectId) =>
        `https://signed.example.test/${objectId}`,
    })
    const owner = member(fixture, fixture.ids.owner)
    const sourceAppeal = required(fixture.appeals[0], 'source appeal')

    const result = await repository.createMine(
      owner.actor.actorId,
      {
        type: 'proposal',
        topicId: fixture.ids.primaryTopic,
        isPublic: true,
        body: structuredClone(sourceAppeal.body),
        bodyHtml: sourceAppeal.bodyHtml,
        bodyText: 'Спроба використати файл іншої функції.',
        address: { kind: 'none' },
        coverObjectId: fixture.ids.wrongFeatureObject,
        gallery: [],
        videos: [],
        documents: [],
      },
      mutationFor(owner),
    )

    expect(result).toEqual({ kind: 'file-invalid' })
    expect(auditEvents).toHaveLength(0)
    expect(double.inserts).toHaveLength(0)
  })

  it('bounds retryable transaction failures at three attempts', async () => {
    const double = createDatabaseDouble(rowsFromFixture(fixture), [
      '40001',
      '40P01',
      '23505',
    ])
    const repository = createDrizzleAppealsRepository(double.database, {
      municipalityId,
      memberProfiles: fixture.members,
      createAuditWriter: () => ({ append: async () => undefined }),
      objectDownloadUrl: (objectId) =>
        `https://signed.example.test/${objectId}`,
    })

    await expect(
      repository.retryNotification(
        fixture.ids.failedNotification,
        mutationFor(member(fixture, fixture.ids.owner)),
      ),
    ).rejects.toMatchObject({ code: '23505' })
    expect(double.transactionOptions).toHaveLength(3)
  })
})
