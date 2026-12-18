import { communityStructureUnits } from '@dosvit/community-structure/server/schema'
import type { AppealStatus, AppealTopic } from '@dosvit/contracts/appeals'
import type { CommunityStructureUnitReference } from '@dosvit/contracts/community-structure'
import type { DocumentReference } from '@dosvit/contracts/documents'
import type { EnterpriseReference } from '@dosvit/contracts/enterprises-registry'
import { documents, documentTypes } from '@dosvit/documents/server/schema'
import { enterprises } from '@dosvit/enterprises-registry/server/schema'
import type { PrivateExportWriter } from '@dosvit/private-exports'
import { storedObjects } from '@dosvit/stored-objects/schema'
import { and, asc, eq, sql } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'

import { createInMemoryAppealsRepository } from './in-memory-repository'
import type {
  AppealActorSnapshot,
  AppealFileLinkRecord,
  AppealMemberProfile,
  AppealNotificationDelivery,
  AppealRecord,
  AppealResponsibleRecord,
  AppealSettingsRecord,
  AppealsRepositorySeed,
  AppealTransitionRule,
} from './model'
import type {
  AppealsAuditWriter,
  AppealsRepository,
  AppealsResult,
  InMemoryAppealsRepository,
} from './repository'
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

export type DrizzleAppealsRepositoryOptions<Transaction> = {
  readonly municipalityId: string
  /** Identity/profile data is an upstream request snapshot, not Appeals data. */
  readonly memberProfiles?: readonly AppealMemberProfile[]
  /** Municipality contact data is an upstream request snapshot. */
  readonly hotline?: AppealsRepositorySeed['hotline']
  readonly createAuditWriter: (transaction: Transaction) => AppealsAuditWriter
  readonly objectDownloadUrl: (
    objectId: string,
    objectKey: string,
    expiresAt: Date,
  ) => string
  readonly generateId?: () => string
  readonly privateExportWriter?: PrivateExportWriter
}

type SettingsRow = typeof appealSettings.$inferSelect
type TopicRow = typeof appealTopics.$inferSelect
type StatusRow = typeof appealStatuses.$inferSelect
type TransitionRow = typeof appealStatusTransitions.$inferSelect
type AppealRow = typeof appeals.$inferSelect
type FileRow = typeof appealFiles.$inferSelect
type StatusEventRow = typeof appealStatusEvents.$inferSelect
type NotificationRow = typeof appealNotificationDeliveries.$inferSelect
type StoredObjectRow = typeof storedObjects.$inferSelect

// Snapshot mapping ----------------------------------------------------------

const retryablePostgresCodes = new Set(['23505', '40001', '40P01'])

const postgresErrorCode = (error: unknown): string | null => {
  if (typeof error !== 'object' || error === null || !('code' in error)) {
    return null
  }
  return typeof error.code === 'string' ? error.code : null
}

const missingReference = (owner: string, reference: string): never => {
  throw new Error(`Appeals ${owner} references missing ${reference}.`)
}

const groupRows = <Row, Key extends string>(
  rows: readonly Row[],
  key: (row: Row) => Key,
): ReadonlyMap<Key, readonly Row[]> => {
  const grouped = new Map<Key, Row[]>()
  for (const row of rows) {
    const rowKey = key(row)
    const values = grouped.get(rowKey) ?? []
    values.push(row)
    grouped.set(rowKey, values)
  }
  return grouped
}

const settingsFromRow = (
  row: SettingsRow,
  relatedDocumentIds: readonly string[],
): AppealSettingsRecord => ({
  profileRequirements: structuredClone(row.profileRequirements),
  rules: {
    content: structuredClone(row.rulesContent),
    contentHtml: row.rulesContentHtml,
    version: row.rulesVersion,
    effectiveAt: row.rulesEffectiveAt.toISOString(),
  },
  terms: {
    content: structuredClone(row.termsContent),
    contentHtml: row.termsContentHtml,
    version: row.termsVersion,
    effectiveAt: row.termsEffectiveAt.toISOString(),
  },
  relatedDocumentIds: [...relatedDocumentIds],
  reminderAfterHours: row.reminderAfterHours,
  revision: row.revision,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
})

const topicFromRow = (row: TopicRow): AppealTopic => ({
  id: row.id,
  code: row.code,
  label: row.label,
  color: row.color,
  isActive: row.isActive,
  position: row.position,
  revision: row.revision,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
})

const statusFromRow = (row: StatusRow): AppealStatus => ({
  id: row.id,
  code: row.code,
  label: row.label,
  color: row.color,
  behavior: row.behavior,
  isPublic: row.isPublic,
  isInitial: row.isInitial,
  isTerminal: row.isTerminal,
  isActive: row.isActive,
  position: row.position,
  revision: row.revision,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
})

const transitionFromRow = (row: TransitionRow): AppealTransitionRule => ({
  id: row.id,
  fromStatusId: row.fromStatusId,
  toStatusId: row.toStatusId,
  requiresResponse: row.requiresResponse,
  requiresResponsible: row.requiresResponsible,
  isActive: row.isActive,
  revision: row.revision,
})

const actorFromColumns = (
  actorId: string,
  displayName: string,
  email: string | null,
  phone: string | null,
): AppealActorSnapshot => ({ actorId, displayName, email, phone })

const responsibleFromRow = (row: AppealRow): AppealResponsibleRecord | null => {
  if (row.responsibleKind === null) {
    return null
  }
  if (
    row.responsibleReferenceId === null ||
    row.responsibleTitle === null ||
    row.responsibleIsHistorical === null
  ) {
    return missingReference(row.id, 'complete responsible snapshot')
  }
  return {
    kind: row.responsibleKind,
    referenceId: row.responsibleReferenceId,
    title: row.responsibleTitle,
    publicPath: row.responsiblePublicPath,
    isHistorical: row.responsibleIsHistorical,
  }
}

const fileFromRow = (row: FileRow): AppealFileLinkRecord => ({
  relationId: row.id,
  objectId: row.objectId,
  role: row.role,
  title: row.title,
  position: row.position,
  originalName: row.originalName,
  mediaType: row.mediaType,
  byteSize: row.byteSize,
})

const historyFromRows = (
  appeal: AppealRow,
  rows: readonly StatusEventRow[],
): AppealRecord['history'] => {
  if (rows.length === 0) {
    return missingReference(appeal.id, 'initial status event')
  }
  for (const [position, row] of rows.entries()) {
    if (row.position !== position) {
      return missingReference(appeal.id, 'contiguous status event positions')
    }
  }
  const history = rows.map((row) => ({
    id: row.id,
    fromStatus: structuredClone(row.fromStatus),
    toStatus: structuredClone(row.toStatus),
    actor: structuredClone(row.actor),
    reason: row.reason,
    createdAt: row.createdAt.toISOString(),
    imported: row.imported,
  }))
  if (history[0]?.fromStatus !== null) {
    return missingReference(appeal.id, 'initial status event shape')
  }
  for (let position = 1; position < history.length; position += 1) {
    const previous = history[position - 1]
    const current = history[position]
    if (
      !previous ||
      !current ||
      current.fromStatus?.id !== previous.toStatus.id ||
      current.createdAt < previous.createdAt
    ) {
      return missingReference(appeal.id, 'continuous chronological history')
    }
  }
  if (history.at(-1)?.toStatus.id !== appeal.statusId) {
    return missingReference(appeal.id, 'current status matching its history')
  }
  return history
}

const appealFromRows = (
  row: AppealRow,
  files: readonly FileRow[],
  history: readonly StatusEventRow[],
): AppealRecord => ({
  id: row.id,
  number: row.number,
  source: row.source,
  type: row.type,
  isPublic: row.isPublic,
  topicId: row.topicId,
  statusId: row.statusId,
  author: actorFromColumns(
    row.authorActorId,
    row.authorDisplayName,
    row.authorEmail,
    row.authorPhone,
  ),
  submittedBy: actorFromColumns(
    row.submittedByActorId,
    row.submittedByDisplayName,
    row.submittedByEmail,
    row.submittedByPhone,
  ),
  body: structuredClone(row.body),
  bodyHtml: row.bodyHtml,
  bodyText: row.bodyText,
  response: structuredClone(row.response),
  responseHtml: row.responseHtml,
  responseText: row.responseText,
  address: structuredClone(row.address),
  responsible: responsibleFromRow(row),
  files: files.map(fileFromRow),
  history: historyFromRows(row, history),
  revision: row.revision,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
})

const notificationFromRow = (
  row: NotificationRow,
): AppealNotificationDelivery => ({
  id: row.id,
  appealId: row.appealId,
  templateKey: row.templateKey,
  state: row.state,
  attemptCount: row.attemptCount,
  nextAttemptAt: row.nextAttemptAt?.toISOString() ?? null,
  deliveredAt: row.deliveredAt?.toISOString() ?? null,
  lastErrorCode: row.lastErrorCode,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
})

const unitReferenceFromRow = (row: {
  readonly id: string
  readonly slug: string
  readonly kind: 'person' | 'department'
  readonly title: string | null
  readonly familyName: string | null
  readonly givenName: string | null
  readonly patronymic: string | null
  readonly position: string | null
}): CommunityStructureUnitReference => {
  const label =
    row.kind === 'department'
      ? row.title
      : [row.familyName, row.givenName, row.patronymic]
          .filter((part): part is string => part !== null)
          .join(' ')
  if (!label) {
    throw new Error(`Community Structure unit ${row.id} has no display label.`)
  }
  return {
    id: row.id,
    slug: row.slug,
    kind: row.kind,
    label,
    position: row.kind === 'person' ? row.position : null,
  }
}

const documentReferenceFromRow = (row: {
  readonly id: string
  readonly number: string | null
  readonly title: string
  readonly publicationDate: string
  readonly typeId: string
  readonly typeTitle: string
  readonly typeColor: string | null
  readonly typeSortOrder: number
  readonly typeIsActive: boolean
}): DocumentReference => ({
  id: row.id,
  number: row.number,
  title: row.title,
  type: {
    id: row.typeId,
    title: row.typeTitle,
    color: row.typeColor,
    sortOrder: row.typeSortOrder,
    isActive: row.typeIsActive,
  },
  publicationDate: row.publicationDate,
  publicPath: `/documents/${row.id}`,
})

// Persistence mapping -------------------------------------------------------

const responsibleColumns = (responsible: AppealResponsibleRecord | null) => {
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

const topicValues = (topic: AppealTopic) => ({
  id: topic.id,
  code: topic.code,
  label: topic.label,
  color: topic.color,
  isActive: topic.isActive,
  position: topic.position,
  revision: topic.revision,
  createdAt: new Date(topic.createdAt),
  updatedAt: new Date(topic.updatedAt),
})

const statusValues = (status: AppealStatus) => ({
  id: status.id,
  code: status.code,
  label: status.label,
  color: status.color,
  behavior: status.behavior,
  isPublic: status.isPublic,
  isInitial: status.isInitial,
  isTerminal: status.isTerminal,
  isActive: status.isActive,
  position: status.position,
  revision: status.revision,
  createdAt: new Date(status.createdAt),
  updatedAt: new Date(status.updatedAt),
})

const notificationValues = (notification: AppealNotificationDelivery) => ({
  id: notification.id,
  appealId: notification.appealId,
  templateKey: notification.templateKey,
  state: notification.state,
  attemptCount: notification.attemptCount,
  nextAttemptAt: notification.nextAttemptAt
    ? new Date(notification.nextAttemptAt)
    : null,
  deliveredAt: notification.deliveredAt
    ? new Date(notification.deliveredAt)
    : null,
  lastErrorCode: notification.lastErrorCode,
  createdAt: new Date(notification.createdAt),
  updatedAt: new Date(notification.updatedAt),
})

/**
 * PostgreSQL owns durability, concurrency, and audit atomicity. The tested
 * in-memory aggregate owns Appeals rules and is rebuilt from one transaction
 * snapshot for every operation.
 */
export const createDrizzleAppealsRepository = <
  Schema extends Record<string, unknown>,
>(
  database: NodePgDatabase<Schema>,
  options: DrizzleAppealsRepositoryOptions<
    Parameters<Parameters<typeof database.transaction>[0]>[0]
  >,
): AppealsRepository => {
  type Transaction = Parameters<Parameters<typeof database.transaction>[0]>[0]
  type Executor = typeof database | Transaction

  const inMemoryOptions = {
    objectDownloadUrl: options.objectDownloadUrl,
    ...(options.privateExportWriter
      ? { privateExportWriter: options.privateExportWriter }
      : {}),
    ...(options.generateId ? { generateId: options.generateId } : {}),
  }

  const loadSeed = async (
    executor: Executor,
  ): Promise<AppealsRepositorySeed> => {
    // node-postgres transactions own one client, so reads stay sequential.
    const settingsRows = await executor
      .select()
      .from(appealSettings)
      .orderBy(asc(appealSettings.singleton))
    const stateRows = await executor
      .select()
      .from(appealState)
      .orderBy(asc(appealState.singleton))
    const topicRows = await executor
      .select()
      .from(appealTopics)
      .orderBy(asc(appealTopics.position), asc(appealTopics.id))
    const statusRows = await executor
      .select()
      .from(appealStatuses)
      .orderBy(asc(appealStatuses.position), asc(appealStatuses.id))
    const transitionRows = await executor
      .select()
      .from(appealStatusTransitions)
      .orderBy(
        asc(appealStatusTransitions.fromStatusId),
        asc(appealStatusTransitions.toStatusId),
        asc(appealStatusTransitions.id),
      )
    const appealRows = await executor
      .select()
      .from(appeals)
      .orderBy(asc(appeals.id))
    const fileRows = await executor
      .select()
      .from(appealFiles)
      .orderBy(
        asc(appealFiles.appealId),
        asc(appealFiles.role),
        asc(appealFiles.position),
        asc(appealFiles.id),
      )
    const eventRows = await executor
      .select()
      .from(appealStatusEvents)
      .orderBy(
        asc(appealStatusEvents.appealId),
        asc(appealStatusEvents.position),
        asc(appealStatusEvents.id),
      )
    const settingsDocumentRows = await executor
      .select()
      .from(appealSettingsDocuments)
      .orderBy(
        asc(appealSettingsDocuments.position),
        asc(appealSettingsDocuments.documentId),
      )
    const notificationRows = await executor
      .select()
      .from(appealNotificationDeliveries)
      .orderBy(
        asc(appealNotificationDeliveries.createdAt),
        asc(appealNotificationDeliveries.id),
      )
    const objectRows = await executor
      .select()
      .from(storedObjects)
      .where(
        and(
          eq(storedObjects.municipalityId, options.municipalityId),
          eq(storedObjects.ownerFeature, 'appeals'),
        ),
      )
      .orderBy(asc(storedObjects.id))
    const unitRows = await executor
      .select({
        id: communityStructureUnits.id,
        slug: communityStructureUnits.slug,
        kind: communityStructureUnits.kind,
        title: communityStructureUnits.title,
        familyName: communityStructureUnits.familyName,
        givenName: communityStructureUnits.givenName,
        patronymic: communityStructureUnits.patronymic,
        position: communityStructureUnits.position,
      })
      .from(communityStructureUnits)
      .orderBy(asc(communityStructureUnits.id))
    const enterpriseRows = await executor
      .select({
        id: enterprises.id,
        slug: enterprises.slug,
        title: enterprises.title,
        status: enterprises.status,
      })
      .from(enterprises)
      .orderBy(asc(enterprises.id))
    const documentRows = await executor
      .select({
        id: documents.id,
        number: documents.number,
        title: documents.title,
        publicationDate: documents.publicationDate,
        typeId: documentTypes.id,
        typeTitle: documentTypes.title,
        typeColor: documentTypes.color,
        typeSortOrder: documentTypes.sortOrder,
        typeIsActive: documentTypes.isActive,
      })
      .from(documents)
      .innerJoin(documentTypes, eq(documents.typeId, documentTypes.id))
      .orderBy(asc(documents.id))

    const settings = settingsRows[0]
    if (!settings || settingsRows.length !== 1) {
      throw new Error('Appeals requires exactly one settings row.')
    }
    const state = stateRows[0]
    if (!state || stateRows.length !== 1) {
      throw new Error('Appeals requires exactly one state row.')
    }
    const filesByAppeal = groupRows(fileRows, (row) => row.appealId)
    const eventsByAppeal = groupRows(eventRows, (row) => row.appealId)
    const ownedObjectIds = new Set(objectRows.map((row) => row.id))
    for (const file of fileRows) {
      if (!ownedObjectIds.has(file.objectId)) {
        missingReference(
          file.id,
          `Appeals-owned Stored Object ${file.objectId}`,
        )
      }
    }
    const documentIds = new Set(documentRows.map((row) => row.id))
    for (const link of settingsDocumentRows) {
      if (!documentIds.has(link.documentId)) {
        missingReference(
          'settings',
          `live Document projection ${link.documentId}`,
        )
      }
    }

    return {
      municipalityId: options.municipalityId,
      numberSequence: state.numberSequence,
      workflowRevision: state.workflowRevision,
      settings: settingsFromRow(
        settings,
        settingsDocumentRows.map((row) => row.documentId),
      ),
      topics: topicRows.map(topicFromRow),
      statuses: statusRows.map(statusFromRow),
      transitionRules: transitionRows.map(transitionFromRow),
      appeals: appealRows.map((row) =>
        appealFromRows(
          row,
          filesByAppeal.get(row.id) ?? [],
          eventsByAppeal.get(row.id) ?? [],
        ),
      ),
      members: (options.memberProfiles ?? []).map((member) =>
        structuredClone(member),
      ),
      storedObjects: objectRows.map((row: StoredObjectRow) => ({
        id: row.id,
        municipalityId: row.municipalityId,
        ownerFeature: row.ownerFeature,
        objectKey: row.objectKey,
        originalName: row.originalName,
        mediaType: row.mediaType,
        byteSize: row.sizeBytes,
        state: row.state,
      })),
      communityStructureUnits: unitRows.map(unitReferenceFromRow),
      enterprises: enterpriseRows.map(
        (row): EnterpriseReference => ({
          id: row.id,
          slug: row.slug,
          title: row.title,
          status: row.status,
          publicPath: `/enterprises-registry/${row.slug}`,
        }),
      ),
      documents: documentRows.map(documentReferenceFromRow),
      notifications: notificationRows.map(notificationFromRow),
      hotline: structuredClone(options.hotline ?? null),
    }
  }

  const createAggregate = (seed: AppealsRepositorySeed) =>
    createInMemoryAppealsRepository(seed, inMemoryOptions)

  // Transaction boundaries -------------------------------------------------

  const readRepository = async (): Promise<InMemoryAppealsRepository> =>
    createAggregate(
      await database.transaction((transaction) => loadSeed(transaction), {
        isolationLevel: 'repeatable read',
        accessMode: 'read only',
      }),
    )

  const lockedRepository = async (
    transaction: Transaction,
  ): Promise<{
    readonly before: AppealsRepositorySeed
    readonly repository: InMemoryAppealsRepository
  }> => {
    await transaction.execute(
      sql`select pg_advisory_xact_lock(hashtext('dosvit:appeals-write'))`,
    )
    // A writer that waited for the advisory lock may hold an older snapshot.
    // Touching the singleton row turns that race into a retryable conflict.
    await transaction
      .update(appealState)
      .set({ numberSequence: sql`${appealState.numberSequence}` })
      .where(eq(appealState.singleton, true))
    const before = await loadSeed(transaction)
    return { before, repository: createAggregate(before) }
  }

  const appendAudit = async (
    transaction: Transaction,
    repository: InMemoryAppealsRepository,
  ): Promise<void> => {
    const events = repository.listAuditEvents()
    const event = events[0]
    if (!event || events.length !== 1) {
      throw new Error(
        'A successful Appeals mutation must emit exactly one audit event.',
      )
    }
    await options.createAuditWriter(transaction).append(event)
  }

  const serializableWrite = async <Result>(
    operation: (transaction: Transaction) => Promise<Result>,
  ): Promise<Result> => {
    const maximumAttempts = 3
    for (let attempt = 1; attempt <= maximumAttempts; attempt += 1) {
      try {
        return await database.transaction(operation, {
          isolationLevel: 'serializable',
        })
      } catch (error) {
        const code = postgresErrorCode(error)
        if (
          attempt === maximumAttempts ||
          !code ||
          !retryablePostgresCodes.has(code)
        ) {
          throw error
        }
      }
    }
    throw new Error('Appeals transaction retry loop exited unexpectedly.')
  }

  const mutate = async <Value>(
    operation: (
      repository: InMemoryAppealsRepository,
    ) => Promise<AppealsResult<Value>>,
    persist: (input: {
      readonly transaction: Transaction
      readonly before: AppealsRepositorySeed
      readonly after: AppealsRepositorySeed
      readonly value: Value
    }) => Promise<void>,
  ): Promise<AppealsResult<Value>> =>
    serializableWrite(async (transaction) => {
      const { before, repository } = await lockedRepository(transaction)
      const result = await operation(repository)
      if (result.kind !== 'ok') {
        return result
      }
      await appendAudit(transaction, repository)
      await persist({
        transaction,
        before,
        after: repository.snapshot(),
        value: result.value,
      })
      return result
    })

  const requireAppeal = (
    snapshot: AppealsRepositorySeed,
    id: string,
  ): AppealRecord =>
    snapshot.appeals.find((appeal) => appeal.id === id) ??
    missingReference(id, 'persisted Appeal snapshot')

  const requireNotification = (
    snapshot: AppealsRepositorySeed,
    id: string,
  ): AppealNotificationDelivery =>
    snapshot.notifications.find((notification) => notification.id === id) ??
    missingReference(id, 'persisted Notification snapshot')

  const newRows = <Row extends { readonly id: string }>(
    before: readonly Row[],
    after: readonly Row[],
  ): readonly Row[] => {
    const existingIds = new Set(before.map((row) => row.id))
    return after.filter((row) => !existingIds.has(row.id))
  }

  const onlyNewRow = <Row extends { readonly id: string }>(
    owner: string,
    before: readonly Row[],
    after: readonly Row[],
  ): Row => {
    const rows = newRows(before, after)
    if (rows.length !== 1 || !rows[0]) {
      return missingReference(owner, 'exactly one newly persisted row')
    }
    return rows[0]
  }

  // Mutation persistence ----------------------------------------------------

  const insertAppealRoot = async (
    transaction: Transaction,
    appeal: AppealRecord,
  ): Promise<void> => {
    const responsible = responsibleColumns(appeal.responsible)
    await transaction.insert(appeals).values({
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
      ...responsible,
      revision: appeal.revision,
      createdAt: new Date(appeal.createdAt),
      updatedAt: new Date(appeal.updatedAt),
    })
  }

  const updateAppealContent = async (
    transaction: Transaction,
    appeal: AppealRecord,
  ): Promise<void> => {
    await transaction
      .update(appeals)
      .set({
        type: appeal.type,
        isPublic: appeal.isPublic,
        topicId: appeal.topicId,
        body: structuredClone(appeal.body),
        bodyHtml: appeal.bodyHtml,
        bodyText: appeal.bodyText,
        address: structuredClone(appeal.address),
        revision: appeal.revision,
        updatedAt: new Date(appeal.updatedAt),
      })
      .where(eq(appeals.id, appeal.id))
  }

  const updateAppealTransition = async (
    transaction: Transaction,
    appeal: AppealRecord,
  ): Promise<void> => {
    await transaction
      .update(appeals)
      .set({
        statusId: appeal.statusId,
        response: structuredClone(appeal.response),
        responseHtml: appeal.responseHtml,
        responseText: appeal.responseText,
        ...responsibleColumns(appeal.responsible),
        revision: appeal.revision,
        updatedAt: new Date(appeal.updatedAt),
      })
      .where(eq(appeals.id, appeal.id))
  }

  const insertFiles = async (
    transaction: Transaction,
    appeal: AppealRecord,
  ): Promise<void> => {
    if (appeal.files.length === 0) {
      return
    }
    await transaction.insert(appealFiles).values(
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
    )
  }

  const replaceFiles = async (
    transaction: Transaction,
    appeal: AppealRecord,
  ): Promise<void> => {
    await transaction
      .delete(appealFiles)
      .where(eq(appealFiles.appealId, appeal.id))
    await insertFiles(transaction, appeal)
  }

  const insertStatusEvents = async (
    transaction: Transaction,
    appealId: string,
    events: AppealRecord['history'],
    initialPosition: number,
  ): Promise<void> => {
    if (events.length === 0) {
      return
    }
    await transaction.insert(appealStatusEvents).values(
      events.map((event, index) => ({
        id: event.id,
        appealId,
        position: initialPosition + index,
        fromStatus: structuredClone(event.fromStatus),
        toStatus: structuredClone(event.toStatus),
        actor: structuredClone(event.actor),
        reason: event.reason,
        createdAt: new Date(event.createdAt),
        imported: event.imported,
      })),
    )
  }

  const persistState = async (
    transaction: Transaction,
    snapshot: AppealsRepositorySeed,
  ): Promise<void> => {
    await transaction
      .update(appealState)
      .set({
        numberSequence: snapshot.numberSequence,
        workflowRevision: snapshot.workflowRevision,
      })
      .where(eq(appealState.singleton, true))
  }

  const insertNotification = async (
    transaction: Transaction,
    notification: AppealNotificationDelivery,
  ): Promise<void> => {
    await transaction
      .insert(appealNotificationDeliveries)
      .values(notificationValues(notification))
  }

  const persistNewAppeal = async (input: {
    readonly transaction: Transaction
    readonly before: AppealsRepositorySeed
    readonly after: AppealsRepositorySeed
    readonly appealId: string
  }): Promise<void> => {
    const appeal = requireAppeal(input.after, input.appealId)
    const notification = onlyNewRow(
      appeal.id,
      input.before.notifications,
      input.after.notifications,
    )
    await insertAppealRoot(input.transaction, appeal)
    await insertFiles(input.transaction, appeal)
    await insertStatusEvents(input.transaction, appeal.id, appeal.history, 0)
    await insertNotification(input.transaction, notification)
    await persistState(input.transaction, input.after)
  }

  const persistTopic = async (
    transaction: Transaction,
    topic: AppealTopic,
    exists: boolean,
  ): Promise<void> => {
    const values = topicValues(topic)
    if (!exists) {
      await transaction.insert(appealTopics).values(values)
      return
    }
    await transaction
      .update(appealTopics)
      .set({
        label: values.label,
        color: values.color,
        isActive: values.isActive,
        position: values.position,
        revision: values.revision,
        updatedAt: values.updatedAt,
      })
      .where(eq(appealTopics.id, topic.id))
  }

  const persistChangedStatuses = async (
    transaction: Transaction,
    before: AppealsRepositorySeed,
    after: AppealsRepositorySeed,
  ): Promise<void> => {
    const previousRevision = new Map(
      before.statuses.map((status) => [status.id, status.revision]),
    )
    const changed = after.statuses
      .filter((status) => previousRevision.get(status.id) !== status.revision)
      .sort((left, right) => Number(left.isInitial) - Number(right.isInitial))
    for (const status of changed) {
      const values = statusValues(status)
      if (!previousRevision.has(status.id)) {
        await transaction.insert(appealStatuses).values(values)
        continue
      }
      await transaction
        .update(appealStatuses)
        .set({
          label: values.label,
          color: values.color,
          behavior: values.behavior,
          isPublic: values.isPublic,
          isInitial: values.isInitial,
          isTerminal: values.isTerminal,
          isActive: values.isActive,
          position: values.position,
          revision: values.revision,
          updatedAt: values.updatedAt,
        })
        .where(eq(appealStatuses.id, status.id))
    }
  }

  const persistWorkflow = async (
    transaction: Transaction,
    snapshot: AppealsRepositorySeed,
  ): Promise<void> => {
    await transaction.delete(appealStatusTransitions)
    if (snapshot.transitionRules.length > 0) {
      await transaction.insert(appealStatusTransitions).values(
        snapshot.transitionRules.map((transition) => ({
          id: transition.id,
          fromStatusId: transition.fromStatusId,
          toStatusId: transition.toStatusId,
          requiresResponse: transition.requiresResponse,
          requiresResponsible: transition.requiresResponsible,
          isActive: transition.isActive,
          revision: transition.revision,
        })),
      )
    }
    await persistState(transaction, snapshot)
  }

  const persistSettings = async (
    transaction: Transaction,
    snapshot: AppealsRepositorySeed,
  ): Promise<void> => {
    const settings = snapshot.settings
    const values = {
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
    }
    await transaction
      .update(appealSettings)
      .set({
        profileRequirements: values.profileRequirements,
        rulesContent: values.rulesContent,
        rulesContentHtml: values.rulesContentHtml,
        rulesVersion: values.rulesVersion,
        rulesEffectiveAt: values.rulesEffectiveAt,
        termsContent: values.termsContent,
        termsContentHtml: values.termsContentHtml,
        termsVersion: values.termsVersion,
        termsEffectiveAt: values.termsEffectiveAt,
        reminderAfterHours: values.reminderAfterHours,
        revision: values.revision,
        updatedAt: values.updatedAt,
      })
      .where(eq(appealSettings.singleton, true))
    await transaction.delete(appealSettingsDocuments)
    if (settings.relatedDocumentIds.length > 0) {
      await transaction.insert(appealSettingsDocuments).values(
        settings.relatedDocumentIds.map((documentId, position) => ({
          settingsSingleton: true,
          documentId,
          position,
        })),
      )
    }
  }

  const persistNotification = async (
    transaction: Transaction,
    notification: AppealNotificationDelivery,
  ): Promise<void> => {
    const values = notificationValues(notification)
    await transaction
      .update(appealNotificationDeliveries)
      .set({
        state: values.state,
        attemptCount: values.attemptCount,
        nextAttemptAt: values.nextAttemptAt,
        deliveredAt: values.deliveredAt,
        lastErrorCode: values.lastErrorCode,
        updatedAt: values.updatedAt,
      })
      .where(eq(appealNotificationDeliveries.id, notification.id))
  }

  // Repository interface ----------------------------------------------------

  return {
    async overview() {
      return (await readRepository()).overview()
    },
    async listPublic(input) {
      return (await readRepository()).listPublic(input)
    },
    async findPublic(id) {
      return (await readRepository()).findPublic(id)
    },
    async listMine(actorId, input) {
      return (await readRepository()).listMine(actorId, input)
    },
    async findMine(actorId, id) {
      return (await readRepository()).findMine(actorId, id)
    },
    async createMine(authorActorId, input, mutation) {
      return mutate(
        (repository) => repository.createMine(authorActorId, input, mutation),
        ({ transaction, before, after, value }) =>
          persistNewAppeal({
            transaction,
            before,
            after,
            appealId: value.id,
          }),
      )
    },
    async createForMember(memberProfileId, input, mutation) {
      return mutate(
        (repository) =>
          repository.createForMember(memberProfileId, input, mutation),
        ({ transaction, before, after, value }) =>
          persistNewAppeal({
            transaction,
            before,
            after,
            appealId: value.id,
          }),
      )
    },
    async adminReferences() {
      return (await readRepository()).adminReferences()
    },
    async listAdmin(input) {
      return (await readRepository()).listAdmin(input)
    },
    async findAdmin(id) {
      return (await readRepository()).findAdmin(id)
    },
    async updateContent(input, mutation) {
      return mutate(
        (repository) => repository.updateContent(input, mutation),
        async ({ transaction, after, value }) => {
          const appeal = requireAppeal(after, value.id)
          await updateAppealContent(transaction, appeal)
          await replaceFiles(transaction, appeal)
        },
      )
    },
    async transition(input, mutation) {
      return mutate(
        (repository) => repository.transition(input, mutation),
        async ({ transaction, before, after, value }) => {
          const previous = requireAppeal(before, value.id)
          const appeal = requireAppeal(after, value.id)
          const newEvents = newRows(previous.history, appeal.history)
          if (newEvents.length !== 1) {
            missingReference(appeal.id, 'exactly one new status event')
          }
          const notification = onlyNewRow(
            appeal.id,
            before.notifications,
            after.notifications,
          )
          await updateAppealTransition(transaction, appeal)
          await insertStatusEvents(
            transaction,
            appeal.id,
            newEvents,
            previous.history.length,
          )
          await insertNotification(transaction, notification)
        },
      )
    },
    async downloadPublic(relationId, now) {
      return (await readRepository()).downloadPublic(relationId, now)
    },
    async downloadMine(actorId, relationId, now) {
      return (await readRepository()).downloadMine(actorId, relationId, now)
    },
    async downloadAdmin(relationId, now) {
      return (await readRepository()).downloadAdmin(relationId, now)
    },
    async listDictionary(kind, includeInactive) {
      return (await readRepository()).listDictionary(kind, includeInactive)
    },
    async createDictionary(kind, input, mutation) {
      return mutate(
        (repository) => repository.createDictionary(kind, input, mutation),
        async ({ transaction, before, after, value }) => {
          if (kind === 'topic') {
            const topic = after.topics.find(
              (candidate) => candidate.id === value.id,
            )
            await persistTopic(
              transaction,
              topic ?? missingReference(value.id, 'persisted Topic snapshot'),
              before.topics.some((candidate) => candidate.id === value.id),
            )
            return
          }
          await persistChangedStatuses(transaction, before, after)
        },
      )
    },
    async updateDictionary(kind, input, mutation) {
      return mutate(
        (repository) => repository.updateDictionary(kind, input, mutation),
        async ({ transaction, before, after, value }) => {
          if (kind === 'topic') {
            const topic = after.topics.find(
              (candidate) => candidate.id === value.id,
            )
            await persistTopic(
              transaction,
              topic ?? missingReference(value.id, 'persisted Topic snapshot'),
              true,
            )
            return
          }
          await persistChangedStatuses(transaction, before, after)
        },
      )
    },
    async setDictionaryActive(kind, id, expectedRevision, active, mutation) {
      return mutate(
        (repository) =>
          repository.setDictionaryActive(
            kind,
            id,
            expectedRevision,
            active,
            mutation,
          ),
        async ({ transaction, before, after, value }) => {
          if (kind === 'topic') {
            const topic = after.topics.find(
              (candidate) => candidate.id === value.id,
            )
            await persistTopic(
              transaction,
              topic ?? missingReference(value.id, 'persisted Topic snapshot'),
              true,
            )
            return
          }
          await persistChangedStatuses(transaction, before, after)
        },
      )
    },
    async replaceWorkflow(expectedRevision, transitions, mutation) {
      return mutate(
        (repository) =>
          repository.replaceWorkflow(expectedRevision, transitions, mutation),
        ({ transaction, after }) => persistWorkflow(transaction, after),
      )
    },
    async getSettings() {
      return (await readRepository()).getSettings()
    },
    async updateSettings(expectedRevision, data, mutation) {
      return mutate(
        (repository) =>
          repository.updateSettings(expectedRevision, data, mutation),
        ({ transaction, after }) => persistSettings(transaction, after),
      )
    },
    async statistics(input) {
      return (await readRepository()).statistics(input)
    },
    async exportRows(input, mutation) {
      return serializableWrite(async (transaction) => {
        const { repository } = await lockedRepository(transaction)
        const result = await repository.exportRows(input, mutation)
        if (result.kind === 'ok') {
          await appendAudit(transaction, repository)
        }
        return result
      })
    },
    async listNotifications(input) {
      return (await readRepository()).listNotifications(input)
    },
    async retryNotification(deliveryId, mutation) {
      return mutate(
        (repository) => repository.retryNotification(deliveryId, mutation),
        ({ transaction, after, value }) =>
          persistNotification(
            transaction,
            requireNotification(after, value.id),
          ),
      )
    },
  }
}
