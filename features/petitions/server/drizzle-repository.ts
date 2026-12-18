import { communityStructureUnits } from '@dosvit/community-structure/server/schema'
import type { CommunityStructureUnitReference } from '@dosvit/contracts/community-structure'
import type { DocumentReference } from '@dosvit/contracts/documents'
import type { EnterpriseReference } from '@dosvit/contracts/enterprises-registry'
import type {
  NewsArticleCard,
  NewsCategory,
  NewsTag,
} from '@dosvit/contracts/news'
import type {
  PetitionCategory,
  PetitionReceptionPoint,
} from '@dosvit/contracts/petitions'
import { documents, documentTypes } from '@dosvit/documents/server/schema'
import { enterprises } from '@dosvit/enterprises-registry/server/schema'
import {
  newsArticles,
  newsArticleTags,
  newsCategories,
  newsTags,
} from '@dosvit/news/server/schema'
import type { PrivateExportWriter } from '@dosvit/private-exports'
import { storedObjects } from '@dosvit/stored-objects/schema'
import { and, asc, eq, sql } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'

import { createInMemoryPetitionsRepository } from './in-memory-repository'
import type {
  PetitionActorSnapshot,
  PetitionFileLinkRecord,
  PetitionHelp,
  PetitionLifecycleEvent,
  PetitionMemberProfile,
  PetitionNotificationDelivery,
  PetitionOutboxIntent,
  PetitionRecord,
  PetitionResponsibleRecord,
  PetitionSettingsRecord,
  PetitionsRepositorySeed,
  PetitionVoteRecord,
} from './model'
import type {
  InMemoryPetitionsRepository,
  PetitionsAuditWriter,
  PetitionsRepository,
  PetitionsResult,
} from './repository'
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

export type DrizzlePetitionsRepositoryOptions<Transaction> = {
  readonly municipalityId: string
  /** Identity/profile data belongs to the authenticated municipality context. */
  readonly memberProfiles?: readonly PetitionMemberProfile[]
  readonly createAuditWriter: (transaction: Transaction) => PetitionsAuditWriter
  readonly objectDownloadUrl: (
    objectId: string,
    objectKey: string,
    expiresAt: Date,
  ) => string
  readonly generateId?: () => string
  readonly privateExportWriter?: PrivateExportWriter
}

type SettingsRow = typeof petitionSettings.$inferSelect
type HelpRow = typeof petitionHelp.$inferSelect
type CategoryRow = typeof petitionCategories.$inferSelect
type ReceptionPointRow = typeof petitionReceptionPoints.$inferSelect
type ReceptionScheduleRow = typeof petitionReceptionSchedules.$inferSelect
type ReceptionContactRow = typeof petitionReceptionContacts.$inferSelect
type PetitionRow = typeof petitions.$inferSelect
type FileRow = typeof petitionFiles.$inferSelect
type VoteRow = typeof petitionVotes.$inferSelect
type LifecycleEventRow = typeof petitionLifecycleEvents.$inferSelect
type NotificationRow = typeof petitionNotificationDeliveries.$inferSelect
type OutboxRow = typeof petitionOutboxIntents.$inferSelect

const retryablePostgresCodes = new Set(['23505', '40001', '40P01'])

const postgresErrorCode = (error: unknown): string | null => {
  if (typeof error !== 'object' || error === null || !('code' in error)) {
    return null
  }
  return typeof error.code === 'string' ? error.code : null
}

const missingReference = (owner: string, reference: string): never => {
  throw new Error(`Petitions ${owner} references missing ${reference}.`)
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

const same = (left: unknown, right: unknown): boolean =>
  JSON.stringify(left) === JSON.stringify(right)

const actorFromColumns = (
  actorId: string,
  displayName: string,
  email: string | null,
  phone: string | null,
): PetitionActorSnapshot => ({ actorId, displayName, email, phone })

const settingsFromRow = (
  row: SettingsRow,
  relatedNewsIds: readonly string[],
  relatedDocumentIds: readonly string[],
): PetitionSettingsRecord => ({
  requiredSignatureCount: row.requiredSignatureCount,
  signatureDurationDays: row.signatureDurationDays,
  profileRequirements: structuredClone(row.profileRequirements),
  consent: {
    content: structuredClone(row.consentContent),
    contentHtml: row.consentContentHtml,
    version: row.consentVersion,
    effectiveAt: row.consentEffectiveAt.toISOString(),
  },
  relatedNewsIds: [...relatedNewsIds],
  relatedDocumentIds: [...relatedDocumentIds],
  moderationReminderHours: row.moderationReminderHours,
  responseReminderHours: row.responseReminderHours,
  revision: row.revision,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
})

const helpFromRow = (row: HelpRow): PetitionHelp => ({
  content: structuredClone(row.content),
  contentHtml: row.contentHtml,
  version: row.version,
  effectiveAt: row.effectiveAt.toISOString(),
  revision: row.revision,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
})

const categoryFromRow = (row: CategoryRow): PetitionCategory => ({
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

const receptionPointFromRows = (
  row: ReceptionPointRow,
  schedules: readonly ReceptionScheduleRow[],
  contacts: readonly ReceptionContactRow[],
): PetitionReceptionPoint => ({
  id: row.id,
  name: row.name,
  address: structuredClone(row.address),
  schedules: schedules.map((schedule) => ({
    id: schedule.id,
    displayDays: schedule.displayDays,
    displayTime: schedule.displayTime,
    normalizedDay: schedule.normalizedDay,
    startsAt: schedule.startsAt,
    endsAt: schedule.endsAt,
    position: schedule.position,
  })),
  contacts: contacts.map((contact) => ({
    id: contact.id,
    kind: contact.kind,
    value: contact.value,
    position: contact.position,
  })),
  isActive: row.isActive,
  position: row.position,
  revision: row.revision,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
})

const responsibleFromRow = (
  row: PetitionRow,
): PetitionResponsibleRecord | null => {
  if (row.responsibleKind === null) return null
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

const fileFromRow = (row: FileRow): PetitionFileLinkRecord => ({
  relationId: row.id,
  objectId: row.objectId,
  role: row.role,
  title: row.title,
  position: row.position,
  originalName: row.originalName,
  mediaType: row.mediaType,
  byteSize: row.byteSize,
})

const voteFromRow = (row: VoteRow): PetitionVoteRecord => {
  if (row.actorSnapshot.actorId !== row.actorId) {
    return missingReference(row.petitionId, 'vote actor snapshot identity')
  }
  return {
    actor: structuredClone(row.actorSnapshot),
    signedAt: row.signedAt.toISOString(),
    consentVersion: row.consentVersion,
    imported: row.imported,
  }
}

const historyFromRows = (
  petition: PetitionRow,
  rows: readonly LifecycleEventRow[],
): readonly PetitionLifecycleEvent[] => {
  if (rows.length === 0) {
    return missingReference(petition.id, 'initial lifecycle event')
  }
  for (const [position, row] of rows.entries()) {
    if (row.position !== position) {
      return missingReference(
        petition.id,
        'contiguous lifecycle event positions',
      )
    }
  }
  const history = rows.map((row) => ({
    id: row.id,
    from: row.fromLifecycle,
    to: row.toLifecycle,
    actor: structuredClone(row.actor),
    reason: row.reason,
    imported: row.imported,
    createdAt: row.createdAt.toISOString(),
  }))
  if (history.at(-1)?.to !== petition.lifecycle) {
    return missingReference(
      petition.id,
      'current lifecycle matching its history',
    )
  }
  return history
}

const petitionFromRows = (
  row: PetitionRow,
  files: readonly FileRow[],
  votes: readonly VoteRow[],
  history: readonly LifecycleEventRow[],
): PetitionRecord => ({
  id: row.id,
  number: row.number,
  source: row.source,
  lifecycle: row.lifecycle,
  categoryId: row.categoryId,
  title: row.title,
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
  responsible: responsibleFromRow(row),
  files: files.map(fileFromRow),
  votes: votes.map(voteFromRow),
  history: historyFromRows(row, history),
  requiredSignatureCount: row.requiredSignatureCount,
  signatureDurationDays: row.signatureDurationDays,
  publishedAt: row.publishedAt?.toISOString() ?? null,
  signatureDeadlineAt: row.signatureDeadlineAt?.toISOString() ?? null,
  answeredAt: row.answeredAt?.toISOString() ?? null,
  revision: row.revision,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
})

const notificationFromRow = (
  row: NotificationRow,
): PetitionNotificationDelivery => ({
  id: row.id,
  petitionId: row.petitionId,
  templateKey: row.templateKey,
  state: row.state,
  attemptCount: row.attemptCount,
  nextAttemptAt: row.nextAttemptAt?.toISOString() ?? null,
  deliveredAt: row.deliveredAt?.toISOString() ?? null,
  lastErrorCode: row.lastErrorCode,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
})

const outboxFromRow = (row: OutboxRow): PetitionOutboxIntent => ({
  id: row.id,
  petitionId: row.petitionId,
  kind: row.kind,
  templateKey: row.templateKey,
  recipientActorId: row.recipientActorId,
  lifecycleEventId: row.lifecycleEventId,
  availableAt: row.availableAt.toISOString(),
  processedAt: row.processedAt?.toISOString() ?? null,
  createdAt: row.createdAt.toISOString(),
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

const responsibleColumns = (responsible: PetitionResponsibleRecord | null) => {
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

const categoryValues = (category: PetitionCategory) => ({
  id: category.id,
  code: category.code,
  label: category.label,
  color: category.color,
  isActive: category.isActive,
  position: category.position,
  revision: category.revision,
  createdAt: new Date(category.createdAt),
  updatedAt: new Date(category.updatedAt),
})

const notificationValues = (notification: PetitionNotificationDelivery) => ({
  id: notification.id,
  petitionId: notification.petitionId,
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

const outboxValues = (intent: PetitionOutboxIntent) => ({
  id: intent.id,
  petitionId: intent.petitionId,
  kind: intent.kind,
  templateKey: intent.templateKey,
  recipientActorId: intent.recipientActorId,
  lifecycleEventId: intent.lifecycleEventId,
  availableAt: new Date(intent.availableAt),
  processedAt: intent.processedAt ? new Date(intent.processedAt) : null,
  createdAt: new Date(intent.createdAt),
})

/**
 * PostgreSQL owns durability and concurrency. The tested in-memory aggregate
 * owns Petition rules and is rebuilt from one transaction snapshot per call.
 */
export const createDrizzlePetitionsRepository = <
  Schema extends Record<string, unknown>,
>(
  database: NodePgDatabase<Schema>,
  options: DrizzlePetitionsRepositoryOptions<
    Parameters<Parameters<typeof database.transaction>[0]>[0]
  >,
): PetitionsRepository => {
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
  ): Promise<PetitionsRepositorySeed> => {
    // node-postgres transactions own one client, so reads stay sequential.
    const settingsRows = await executor
      .select()
      .from(petitionSettings)
      .orderBy(asc(petitionSettings.singleton))
    const stateRows = await executor
      .select()
      .from(petitionState)
      .orderBy(asc(petitionState.singleton))
    const helpRows = await executor
      .select()
      .from(petitionHelp)
      .orderBy(asc(petitionHelp.singleton))
    const categoryRows = await executor
      .select()
      .from(petitionCategories)
      .orderBy(asc(petitionCategories.position), asc(petitionCategories.id))
    const receptionPointRows = await executor
      .select()
      .from(petitionReceptionPoints)
      .orderBy(
        asc(petitionReceptionPoints.position),
        asc(petitionReceptionPoints.id),
      )
    const receptionScheduleRows = await executor
      .select()
      .from(petitionReceptionSchedules)
      .orderBy(
        asc(petitionReceptionSchedules.receptionPointId),
        asc(petitionReceptionSchedules.position),
        asc(petitionReceptionSchedules.id),
      )
    const receptionContactRows = await executor
      .select()
      .from(petitionReceptionContacts)
      .orderBy(
        asc(petitionReceptionContacts.receptionPointId),
        asc(petitionReceptionContacts.position),
        asc(petitionReceptionContacts.id),
      )
    const petitionRows = await executor
      .select()
      .from(petitions)
      .orderBy(asc(petitions.id))
    const fileRows = await executor
      .select()
      .from(petitionFiles)
      .orderBy(
        asc(petitionFiles.petitionId),
        asc(petitionFiles.role),
        asc(petitionFiles.position),
        asc(petitionFiles.id),
      )
    const voteRows = await executor
      .select()
      .from(petitionVotes)
      .orderBy(
        asc(petitionVotes.petitionId),
        asc(petitionVotes.signedAt),
        asc(petitionVotes.actorId),
      )
    const lifecycleRows = await executor
      .select()
      .from(petitionLifecycleEvents)
      .orderBy(
        asc(petitionLifecycleEvents.petitionId),
        asc(petitionLifecycleEvents.position),
        asc(petitionLifecycleEvents.id),
      )
    const settingsNewsRows = await executor
      .select()
      .from(petitionSettingsNews)
      .orderBy(
        asc(petitionSettingsNews.position),
        asc(petitionSettingsNews.newsArticleId),
      )
    const settingsDocumentRows = await executor
      .select()
      .from(petitionSettingsDocuments)
      .orderBy(
        asc(petitionSettingsDocuments.position),
        asc(petitionSettingsDocuments.documentId),
      )
    const notificationRows = await executor
      .select()
      .from(petitionNotificationDeliveries)
      .orderBy(
        asc(petitionNotificationDeliveries.createdAt),
        asc(petitionNotificationDeliveries.id),
      )
    const outboxRows = await executor
      .select()
      .from(petitionOutboxIntents)
      .orderBy(
        asc(petitionOutboxIntents.createdAt),
        asc(petitionOutboxIntents.id),
      )
    const objectRows = await executor
      .select()
      .from(storedObjects)
      .where(
        and(
          eq(storedObjects.municipalityId, options.municipalityId),
          eq(storedObjects.ownerFeature, 'petitions'),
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
    const newsCategoryRows = await executor
      .select()
      .from(newsCategories)
      .orderBy(asc(newsCategories.id))
    const newsTagRows = await executor
      .select()
      .from(newsTags)
      .orderBy(asc(newsTags.id))
    const newsArticleRows = await executor
      .select()
      .from(newsArticles)
      .orderBy(asc(newsArticles.id))
    const newsArticleTagRows = await executor
      .select()
      .from(newsArticleTags)
      .orderBy(asc(newsArticleTags.articleId), asc(newsArticleTags.tagId))

    const settings = settingsRows[0]
    if (!settings || settingsRows.length !== 1) {
      throw new Error('Petitions requires exactly one settings row.')
    }
    const state = stateRows[0]
    if (!state || stateRows.length !== 1) {
      throw new Error('Petitions requires exactly one state row.')
    }
    const help = helpRows[0]
    if (!help || helpRows.length !== 1) {
      throw new Error('Petitions requires exactly one help row.')
    }

    const schedulesByPoint = groupRows(
      receptionScheduleRows,
      (row) => row.receptionPointId,
    )
    const contactsByPoint = groupRows(
      receptionContactRows,
      (row) => row.receptionPointId,
    )
    const filesByPetition = groupRows(fileRows, (row) => row.petitionId)
    const votesByPetition = groupRows(voteRows, (row) => row.petitionId)
    const historyByPetition = groupRows(lifecycleRows, (row) => row.petitionId)

    const projectedNewsCategories: readonly NewsCategory[] =
      newsCategoryRows.map((row) => ({
        id: row.id,
        slug: row.slug,
        label: row.label,
        description: row.description,
        color: row.color,
        isActive: row.isActive,
      }))
    const projectedNewsTags: readonly NewsTag[] = newsTagRows.map((row) => ({
      id: row.id,
      slug: row.slug,
      label: row.label,
      color: row.color,
    }))
    const newsCategoryById = new Map(
      projectedNewsCategories.map((value) => [value.id, value]),
    )
    const newsTagById = new Map(
      projectedNewsTags.map((value) => [value.id, value]),
    )
    const newsTagIdsByArticle = new Map<string, string[]>()
    for (const relation of newsArticleTagRows) {
      const ids = newsTagIdsByArticle.get(relation.articleId) ?? []
      ids.push(relation.tagId)
      newsTagIdsByArticle.set(relation.articleId, ids)
    }
    const projectedNews: NewsArticleCard[] = []
    for (const row of newsArticleRows) {
      if (row.state !== 'published' || !row.publishedAt) continue
      const category =
        newsCategoryById.get(row.categoryId) ??
        missingReference(row.id, `News category ${row.categoryId}`)
      const tags = (newsTagIdsByArticle.get(row.id) ?? []).map((tagId) => {
        const tag = newsTagById.get(tagId)
        return tag ?? missingReference(row.id, `News tag ${tagId}`)
      })
      projectedNews.push({
        id: row.id,
        slug: row.slug,
        title: row.title,
        teaser: row.teaser,
        publishedAt: row.publishedAt.toISOString(),
        category: structuredClone(category),
        tags: tags.map((tag) => structuredClone(tag)),
        cover: null,
        isPinned: row.isPinned,
        isHighlighted: row.isHighlighted,
        updatedAt: row.updatedAt.toISOString(),
      })
    }

    return {
      municipalityId: options.municipalityId,
      numberSequence: state.numberSequence,
      settings: settingsFromRow(
        settings,
        settingsNewsRows.map((row) => row.newsArticleId),
        settingsDocumentRows.map((row) => row.documentId),
      ),
      help: helpFromRow(help),
      categories: categoryRows.map(categoryFromRow),
      receptionPoints: receptionPointRows.map((row) =>
        receptionPointFromRows(
          row,
          schedulesByPoint.get(row.id) ?? [],
          contactsByPoint.get(row.id) ?? [],
        ),
      ),
      petitions: petitionRows.map((row) =>
        petitionFromRows(
          row,
          filesByPetition.get(row.id) ?? [],
          votesByPetition.get(row.id) ?? [],
          historyByPetition.get(row.id) ?? [],
        ),
      ),
      members: (options.memberProfiles ?? []).map((member) =>
        structuredClone(member),
      ),
      storedObjects: objectRows.map((row) => ({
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
      news: projectedNews,
      documents: documentRows.map(documentReferenceFromRow),
      notifications: notificationRows.map(notificationFromRow),
      outboxIntents: outboxRows.map(outboxFromRow),
    }
  }

  const createAggregate = (seed: PetitionsRepositorySeed) =>
    createInMemoryPetitionsRepository(seed, inMemoryOptions)

  const readRepository = async (): Promise<InMemoryPetitionsRepository> =>
    createAggregate(
      await database.transaction((transaction) => loadSeed(transaction), {
        isolationLevel: 'repeatable read',
        accessMode: 'read only',
      }),
    )

  const lockedRepository = async (
    transaction: Transaction,
  ): Promise<{
    readonly before: PetitionsRepositorySeed
    readonly repository: InMemoryPetitionsRepository
  }> => {
    await transaction.execute(
      sql`select pg_advisory_xact_lock(hashtext('dosvit:petitions-write'))`,
    )
    // Turn a wait on the advisory lock into a serialization conflict if this
    // transaction started from an older snapshot.
    await transaction
      .update(petitionState)
      .set({ numberSequence: sql`${petitionState.numberSequence}` })
      .where(eq(petitionState.singleton, true))
    const before = await loadSeed(transaction)
    return { before, repository: createAggregate(before) }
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
    throw new Error('Petitions transaction retry loop exited unexpectedly.')
  }

  const petitionValues = (petition: PetitionRecord) => ({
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
    body: structuredClone(petition.body),
    bodyHtml: petition.bodyHtml,
    bodyText: petition.bodyText,
    response: structuredClone(petition.response),
    responseHtml: petition.responseHtml,
    responseText: petition.responseText,
    ...responsibleColumns(petition.responsible),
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

  const insertFiles = async (
    transaction: Transaction,
    petition: PetitionRecord,
  ): Promise<void> => {
    if (petition.files.length === 0) return
    await transaction.insert(petitionFiles).values(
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
    )
  }

  const insertVotes = async (
    transaction: Transaction,
    petitionId: string,
    votes: readonly PetitionVoteRecord[],
  ): Promise<void> => {
    if (votes.length === 0) return
    await transaction.insert(petitionVotes).values(
      votes.map((vote) => ({
        petitionId,
        actorId: vote.actor.actorId,
        actorSnapshot: structuredClone(vote.actor),
        signedAt: new Date(vote.signedAt),
        consentVersion: vote.consentVersion,
        imported: vote.imported,
      })),
    )
  }

  const insertLifecycleEvents = async (
    transaction: Transaction,
    petitionId: string,
    events: readonly PetitionLifecycleEvent[],
    initialPosition: number,
  ): Promise<void> => {
    if (events.length === 0) return
    await transaction.insert(petitionLifecycleEvents).values(
      events.map((event, index) => ({
        id: event.id,
        petitionId,
        position: initialPosition + index,
        fromLifecycle: event.from,
        toLifecycle: event.to,
        actor: structuredClone(event.actor),
        reason: event.reason,
        imported: event.imported,
        createdAt: new Date(event.createdAt),
      })),
    )
  }

  const persistSettings = async (
    transaction: Transaction,
    settings: PetitionSettingsRecord,
  ): Promise<void> => {
    await transaction
      .update(petitionSettings)
      .set({
        requiredSignatureCount: settings.requiredSignatureCount,
        signatureDurationDays: settings.signatureDurationDays,
        profileRequirements: structuredClone(settings.profileRequirements),
        consentContent: structuredClone(settings.consent.content),
        consentContentHtml: settings.consent.contentHtml,
        consentVersion: settings.consent.version,
        consentEffectiveAt: new Date(settings.consent.effectiveAt),
        moderationReminderHours: settings.moderationReminderHours,
        responseReminderHours: settings.responseReminderHours,
        revision: settings.revision,
        updatedAt: new Date(settings.updatedAt),
      })
      .where(eq(petitionSettings.singleton, true))
    await transaction.delete(petitionSettingsNews)
    if (settings.relatedNewsIds.length > 0) {
      await transaction.insert(petitionSettingsNews).values(
        settings.relatedNewsIds.map((newsArticleId, position) => ({
          settingsSingleton: true,
          newsArticleId,
          position,
        })),
      )
    }
    await transaction.delete(petitionSettingsDocuments)
    if (settings.relatedDocumentIds.length > 0) {
      await transaction.insert(petitionSettingsDocuments).values(
        settings.relatedDocumentIds.map((documentId, position) => ({
          settingsSingleton: true,
          documentId,
          position,
        })),
      )
    }
  }

  const persistHelp = async (
    transaction: Transaction,
    help: PetitionHelp,
  ): Promise<void> => {
    await transaction
      .update(petitionHelp)
      .set({
        content: structuredClone(help.content),
        contentHtml: help.contentHtml,
        version: help.version,
        effectiveAt: new Date(help.effectiveAt),
        revision: help.revision,
        updatedAt: new Date(help.updatedAt),
      })
      .where(eq(petitionHelp.singleton, true))
  }

  const persistCategory = async (
    transaction: Transaction,
    category: PetitionCategory,
  ): Promise<void> => {
    const values = categoryValues(category)
    await transaction
      .insert(petitionCategories)
      .values(values)
      .onConflictDoUpdate({
        target: petitionCategories.id,
        set: {
          code: values.code,
          label: values.label,
          color: values.color,
          isActive: values.isActive,
          position: values.position,
          revision: values.revision,
          updatedAt: values.updatedAt,
        },
      })
  }

  const persistReceptionPoint = async (
    transaction: Transaction,
    point: PetitionReceptionPoint,
  ): Promise<void> => {
    await transaction
      .insert(petitionReceptionPoints)
      .values({
        id: point.id,
        name: point.name,
        address: structuredClone(point.address),
        isActive: point.isActive,
        position: point.position,
        revision: point.revision,
        createdAt: new Date(point.createdAt),
        updatedAt: new Date(point.updatedAt),
      })
      .onConflictDoUpdate({
        target: petitionReceptionPoints.id,
        set: {
          name: point.name,
          address: structuredClone(point.address),
          isActive: point.isActive,
          position: point.position,
          revision: point.revision,
          updatedAt: new Date(point.updatedAt),
        },
      })
    await transaction
      .delete(petitionReceptionSchedules)
      .where(eq(petitionReceptionSchedules.receptionPointId, point.id))
    if (point.schedules.length > 0) {
      await transaction.insert(petitionReceptionSchedules).values(
        point.schedules.map((schedule) => ({
          id: schedule.id,
          receptionPointId: point.id,
          displayDays: schedule.displayDays,
          displayTime: schedule.displayTime,
          normalizedDay: schedule.normalizedDay,
          startsAt: schedule.startsAt,
          endsAt: schedule.endsAt,
          position: schedule.position,
        })),
      )
    }
    await transaction
      .delete(petitionReceptionContacts)
      .where(eq(petitionReceptionContacts.receptionPointId, point.id))
    if (point.contacts.length > 0) {
      await transaction.insert(petitionReceptionContacts).values(
        point.contacts.map((contact) => ({
          id: contact.id,
          receptionPointId: point.id,
          kind: contact.kind,
          value: contact.value,
          position: contact.position,
        })),
      )
    }
  }

  const persistNewPetition = async (
    transaction: Transaction,
    petition: PetitionRecord,
  ): Promise<void> => {
    await transaction.insert(petitions).values(petitionValues(petition))
    await insertFiles(transaction, petition)
    await insertVotes(transaction, petition.id, petition.votes)
    await insertLifecycleEvents(transaction, petition.id, petition.history, 0)
  }

  const persistChangedPetition = async (
    transaction: Transaction,
    before: PetitionRecord,
    after: PetitionRecord,
  ): Promise<void> => {
    const values = petitionValues(after)
    await transaction
      .update(petitions)
      .set({
        lifecycle: values.lifecycle,
        categoryId: values.categoryId,
        title: values.title,
        body: values.body,
        bodyHtml: values.bodyHtml,
        bodyText: values.bodyText,
        response: values.response,
        responseHtml: values.responseHtml,
        responseText: values.responseText,
        responsibleKind: values.responsibleKind,
        responsibleReferenceId: values.responsibleReferenceId,
        responsibleCommunityUnitId: values.responsibleCommunityUnitId,
        responsibleEnterpriseId: values.responsibleEnterpriseId,
        responsibleTitle: values.responsibleTitle,
        responsiblePublicPath: values.responsiblePublicPath,
        responsibleIsHistorical: values.responsibleIsHistorical,
        requiredSignatureCount: values.requiredSignatureCount,
        signatureDurationDays: values.signatureDurationDays,
        publishedAt: values.publishedAt,
        signatureDeadlineAt: values.signatureDeadlineAt,
        answeredAt: values.answeredAt,
        revision: values.revision,
        updatedAt: values.updatedAt,
      })
      .where(eq(petitions.id, after.id))

    if (!same(before.files, after.files)) {
      await transaction
        .delete(petitionFiles)
        .where(eq(petitionFiles.petitionId, after.id))
      await insertFiles(transaction, after)
    }

    const existingVoters = new Set(
      before.votes.map((vote) => vote.actor.actorId),
    )
    const addedVotes = after.votes.filter(
      (vote) => !existingVoters.has(vote.actor.actorId),
    )
    if (before.votes.length + addedVotes.length !== after.votes.length) {
      throw new Error(`Petitions ${after.id} attempted to rewrite votes.`)
    }
    await insertVotes(transaction, after.id, addedVotes)

    if (!same(before.history, after.history.slice(0, before.history.length))) {
      throw new Error(`Petitions ${after.id} attempted to rewrite history.`)
    }
    await insertLifecycleEvents(
      transaction,
      after.id,
      after.history.slice(before.history.length),
      before.history.length,
    )
  }

  const persistDifference = async (
    transaction: Transaction,
    before: PetitionsRepositorySeed,
    after: PetitionsRepositorySeed,
  ): Promise<void> => {
    if (before.numberSequence !== after.numberSequence) {
      await transaction
        .update(petitionState)
        .set({ numberSequence: after.numberSequence })
        .where(eq(petitionState.singleton, true))
    }
    if (!same(before.settings, after.settings)) {
      await persistSettings(transaction, after.settings)
    }
    if (!same(before.help, after.help)) {
      await persistHelp(transaction, after.help)
    }

    const categoriesBefore = new Map(
      before.categories.map((category) => [category.id, category]),
    )
    for (const category of after.categories) {
      if (!same(categoriesBefore.get(category.id), category)) {
        await persistCategory(transaction, category)
      }
    }
    if (
      after.categories.length < before.categories.length ||
      before.categories.some(
        (category) => !after.categories.some(({ id }) => id === category.id),
      )
    ) {
      throw new Error('Petitions attempted to delete a category.')
    }

    const receptionBefore = new Map(
      before.receptionPoints.map((point) => [point.id, point]),
    )
    for (const point of after.receptionPoints) {
      if (!same(receptionBefore.get(point.id), point)) {
        await persistReceptionPoint(transaction, point)
      }
    }
    if (
      after.receptionPoints.length < before.receptionPoints.length ||
      before.receptionPoints.some(
        (point) => !after.receptionPoints.some(({ id }) => id === point.id),
      )
    ) {
      throw new Error('Petitions attempted to delete a reception point.')
    }

    const petitionsBefore = new Map(
      before.petitions.map((petition) => [petition.id, petition]),
    )
    for (const petition of after.petitions) {
      const previous = petitionsBefore.get(petition.id)
      if (!previous) {
        await persistNewPetition(transaction, petition)
      } else if (!same(previous, petition)) {
        await persistChangedPetition(transaction, previous, petition)
      }
    }
    if (
      after.petitions.length < before.petitions.length ||
      before.petitions.some(
        (petition) => !after.petitions.some(({ id }) => id === petition.id),
      )
    ) {
      throw new Error('Petitions attempted to delete a Petition.')
    }

    const notificationsBefore = new Map(
      before.notifications.map((notification) => [
        notification.id,
        notification,
      ]),
    )
    for (const notification of after.notifications) {
      const previous = notificationsBefore.get(notification.id)
      const values = notificationValues(notification)
      if (!previous) {
        await transaction.insert(petitionNotificationDeliveries).values(values)
      } else if (!same(previous, notification)) {
        await transaction
          .update(petitionNotificationDeliveries)
          .set({
            state: values.state,
            attemptCount: values.attemptCount,
            nextAttemptAt: values.nextAttemptAt,
            deliveredAt: values.deliveredAt,
            lastErrorCode: values.lastErrorCode,
            updatedAt: values.updatedAt,
          })
          .where(eq(petitionNotificationDeliveries.id, notification.id))
      }
    }
    if (
      after.notifications.length < before.notifications.length ||
      before.notifications.some(
        (notification) =>
          !after.notifications.some(({ id }) => id === notification.id),
      )
    ) {
      throw new Error('Petitions attempted to delete notification history.')
    }

    const existingOutboxIds = new Set(
      (before.outboxIntents ?? []).map((intent) => intent.id),
    )
    const newOutbox = (after.outboxIntents ?? []).filter(
      (intent) => !existingOutboxIds.has(intent.id),
    )
    if (
      (before.outboxIntents?.length ?? 0) + newOutbox.length !==
      (after.outboxIntents?.length ?? 0)
    ) {
      throw new Error('Petitions attempted to rewrite outbox history.')
    }
    if (newOutbox.length > 0) {
      await transaction
        .insert(petitionOutboxIntents)
        .values(newOutbox.map(outboxValues))
    }
  }

  const mutate = async <Value>(
    operation: (
      repository: InMemoryPetitionsRepository,
    ) => Promise<PetitionsResult<Value>>,
  ): Promise<PetitionsResult<Value>> =>
    serializableWrite(async (transaction) => {
      const { before, repository } = await lockedRepository(transaction)
      const result = await operation(repository)
      if (result.kind !== 'ok') return result

      const auditEvents = repository.listAuditEvents()
      if (auditEvents.length > 1) {
        throw new Error(
          'A successful Petitions mutation emitted more than one audit event.',
        )
      }
      const after = repository.snapshot()
      const changed = !same(
        { ...before, auditEvents: undefined },
        { ...after, auditEvents: undefined },
      )
      const auditEvent = auditEvents[0]
      if (changed && !auditEvent) {
        throw new Error(
          'A state-changing Petitions mutation must emit one audit event.',
        )
      }
      if (auditEvent) {
        await options.createAuditWriter(transaction).append(auditEvent)
      }
      if (changed) {
        await persistDifference(transaction, before, after)
      }
      return result
    })

  return {
    municipalityId: options.municipalityId,

    async listActiveCategories() {
      return (await readRepository()).listActiveCategories()
    },

    async overview(now) {
      return (await readRepository()).overview(now)
    },
    async listPublic(input, now) {
      return (await readRepository()).listPublic(input, now)
    },
    async findPublic(id, now) {
      return (await readRepository()).findPublic(id, now)
    },
    async getPublicHelp() {
      return (await readRepository()).getPublicHelp()
    },
    async listMine(actorId, input) {
      return (await readRepository()).listMine(actorId, input)
    },
    async listSigned(actorId, input) {
      return (await readRepository()).listSigned(actorId, input)
    },
    async findMine(actorId, id) {
      return (await readRepository()).findMine(actorId, id)
    },
    async createMine(input, mutation) {
      return mutate((repository) => repository.createMine(input, mutation))
    },
    async createForMember(memberProfileId, input, mutation) {
      return mutate((repository) =>
        repository.createForMember(memberProfileId, input, mutation),
      )
    },
    async signatureState(petitionId, actorId, now) {
      return (await readRepository()).signatureState(petitionId, actorId, now)
    },
    async sign(petitionId, consentVersion, mutation) {
      return mutate((repository) =>
        repository.sign(petitionId, consentVersion, mutation),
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
    async updateContent(id, expectedRevision, input, mutation) {
      return mutate((repository) =>
        repository.updateContent(id, expectedRevision, input, mutation),
      )
    },
    async publish(id, expectedRevision, mutation) {
      return mutate((repository) =>
        repository.publish(id, expectedRevision, mutation),
      )
    },
    async reject(id, expectedRevision, reason, mutation) {
      return mutate((repository) =>
        repository.reject(id, expectedRevision, reason, mutation),
      )
    },
    async completeCollection(id, expectedRevision, mutation) {
      return mutate((repository) =>
        repository.completeCollection(id, expectedRevision, mutation),
      )
    },
    async answer(input, mutation) {
      return mutate((repository) => repository.answer(input, mutation))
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
    async listCategories(includeInactive) {
      return (await readRepository()).listCategories(includeInactive)
    },
    async createCategory(input, mutation) {
      return mutate((repository) => repository.createCategory(input, mutation))
    },
    async updateCategory(input, mutation) {
      return mutate((repository) => repository.updateCategory(input, mutation))
    },
    async setCategoryActive(id, expectedRevision, active, mutation) {
      return mutate((repository) =>
        repository.setCategoryActive(id, expectedRevision, active, mutation),
      )
    },
    async listReceptionPoints(includeInactive) {
      return (await readRepository()).listReceptionPoints(includeInactive)
    },
    async createReceptionPoint(input, mutation) {
      return mutate((repository) =>
        repository.createReceptionPoint(input, mutation),
      )
    },
    async updateReceptionPoint(input, mutation) {
      return mutate((repository) =>
        repository.updateReceptionPoint(input, mutation),
      )
    },
    async setReceptionPointActive(id, expectedRevision, active, mutation) {
      return mutate((repository) =>
        repository.setReceptionPointActive(
          id,
          expectedRevision,
          active,
          mutation,
        ),
      )
    },
    async getSettings() {
      return (await readRepository()).getSettings()
    },
    async updateSettings(expectedRevision, input, mutation) {
      return mutate((repository) =>
        repository.updateSettings(expectedRevision, input, mutation),
      )
    },
    async getHelp() {
      return (await readRepository()).getHelp()
    },
    async updateHelp(expectedRevision, input, mutation) {
      return mutate((repository) =>
        repository.updateHelp(expectedRevision, input, mutation),
      )
    },
    async listSigners(input) {
      return (await readRepository()).listSigners(input)
    },
    async exportSigners(petitionId, format, mutation) {
      return mutate((repository) =>
        repository.exportSigners(petitionId, format, mutation),
      )
    },
    async statistics(input) {
      return (await readRepository()).statistics(input)
    },
    async listNotifications(input) {
      return (await readRepository()).listNotifications(input)
    },
    async retryNotification(deliveryId, mutation) {
      return mutate((repository) =>
        repository.retryNotification(deliveryId, mutation),
      )
    },
  }
}
