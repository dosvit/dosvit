import { communityStructureUnits } from '@dosvit/community-structure/server/schema'
import type { CommunityStructureUnitReference } from '@dosvit/contracts/community-structure'
import type { DocumentReference } from '@dosvit/contracts/documents'
import type { EnterpriseReference } from '@dosvit/contracts/enterprises-registry'
import type {
  PublicDiscussionActAdminDetail,
  PublicDiscussionComment,
  PublicDiscussionConsultationAdminDetail,
  PublicDiscussionReaction,
  PublicDiscussionReactionTarget,
  PublicDiscussionReference,
} from '@dosvit/contracts/public-discussions'
import { documents, documentTypes } from '@dosvit/documents/server/schema'
import { enterprises } from '@dosvit/enterprises-registry/server/schema'
import {
  collectManagedImageObjectOccurrences,
  sanitizeManagedRichText,
} from '@dosvit/rich-text'
import { storedObjects } from '@dosvit/stored-objects/schema'
import { and, asc, eq, notInArray, sql } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'

import { createInMemoryPublicDiscussionsRepository } from './in-memory-repository'
import { publicDiscussionsReplyNotificationSourceKey } from './notification-materialization'
import type {
  InMemoryPublicDiscussionsRepository,
  PublicDiscussionActMutationResult,
  PublicDiscussionAuditWriter,
  PublicDiscussionCommentMutationResult,
  PublicDiscussionConsultationMutationResult,
  PublicDiscussionDictionary,
  PublicDiscussionDictionaryKind,
  PublicDiscussionDictionaryMutationResult,
  PublicDiscussionMutation,
  PublicDiscussionReactionMutationResult,
  PublicDiscussionSettingsMutationResult,
  PublicDiscussionsRepository,
  PublicDiscussionsRepositorySeed,
} from './repository'
import {
  publicDiscussionActDocuments,
  publicDiscussionActLifecycleIntents,
  publicDiscussionActReactions,
  publicDiscussionActs,
  publicDiscussionActTags,
  publicDiscussionCategories,
  publicDiscussionCommentReactions,
  publicDiscussionComments,
  publicDiscussionConsultationActs,
  publicDiscussionConsultationLifecycleIntents,
  publicDiscussionConsultations,
  publicDiscussionContentObjects,
  publicDiscussionNotificationIntents,
  publicDiscussionSectionReactions,
  publicDiscussionSections,
  publicDiscussionsSettings,
  publicDiscussionTags,
  publicDiscussionTypes,
} from './schema'

export type DrizzlePublicDiscussionsRepositoryOptions<Transaction> = {
  readonly municipalityId: string
  readonly objectImageUrl: (
    objectId: string,
    objectKey: string,
    mediaType: string,
  ) => string | null
  readonly createAuditWriter: (
    transaction: Transaction,
  ) => PublicDiscussionAuditWriter
  readonly generateId?: () => string
}

type SettingsRow = typeof publicDiscussionsSettings.$inferSelect
type DictionaryRow = typeof publicDiscussionCategories.$inferSelect
type ActRow = typeof publicDiscussionActs.$inferSelect
type ActTagRow = typeof publicDiscussionActTags.$inferSelect
type ActDocumentRow = typeof publicDiscussionActDocuments.$inferSelect
type SectionRow = typeof publicDiscussionSections.$inferSelect
type CommentRow = typeof publicDiscussionComments.$inferSelect
type ActReactionRow = typeof publicDiscussionActReactions.$inferSelect
type SectionReactionRow = typeof publicDiscussionSectionReactions.$inferSelect
type CommentReactionRow = typeof publicDiscussionCommentReactions.$inferSelect
type ConsultationRow = typeof publicDiscussionConsultations.$inferSelect
type ConsultationActRow = typeof publicDiscussionConsultationActs.$inferSelect
type ContentObjectRow = typeof publicDiscussionContentObjects.$inferSelect
type StoredObjectRow = typeof storedObjects.$inferSelect

const dictionaryFromRow = (row: DictionaryRow): PublicDiscussionDictionary => ({
  id: row.id,
  name: row.name,
  color: row.color,
  isActive: row.isActive,
  revision: row.revision,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
})

const groupBy = <Row, Key extends string>(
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

const referenceWriteFromColumns = (
  kind: 'community-structure-unit' | 'enterprise',
  communityUnitId: string | null,
  enterpriseId: string | null,
  owner: string,
) => {
  if (
    kind === 'community-structure-unit' &&
    communityUnitId !== null &&
    enterpriseId === null
  ) {
    return { kind, id: communityUnitId } as const
  }
  if (
    kind === 'enterprise' &&
    communityUnitId === null &&
    enterpriseId !== null
  ) {
    return { kind, id: enterpriseId } as const
  }
  throw new Error(`Public Discussions ${owner} has an invalid reference.`)
}

const nullableReferenceWriteFromColumns = (
  kind: 'community-structure-unit' | 'enterprise' | null,
  communityUnitId: string | null,
  enterpriseId: string | null,
  owner: string,
) => {
  if (kind === null && communityUnitId === null && enterpriseId === null) {
    return null
  }
  if (kind === null) {
    throw new Error(`Public Discussions ${owner} has an invalid reference.`)
  }
  return referenceWriteFromColumns(kind, communityUnitId, enterpriseId, owner)
}

const commentTargetFromRow = (row: CommentRow) => {
  if (row.actId !== null && row.sectionId === null) {
    return { kind: 'act', id: row.actId } as const
  }
  if (row.actId === null && row.sectionId !== null) {
    return { kind: 'section', id: row.sectionId } as const
  }
  throw new Error(`Public Discussions comment ${row.id} has an invalid target.`)
}

const referenceColumns = (reference: PublicDiscussionReference) =>
  reference.kind === 'community-structure-unit'
    ? {
        kind: reference.kind,
        communityUnitId: reference.unit.id,
        enterpriseId: null,
      }
    : {
        kind: reference.kind,
        communityUnitId: null,
        enterpriseId: reference.enterprise.id,
      }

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
          .filter((value): value is string => value !== null)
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

/**
 * PostgreSQL owns persistence and audit atomicity. Domain rules remain in the
 * in-memory aggregate and are evaluated from one transaction snapshot.
 */
export const createDrizzlePublicDiscussionsRepository = <
  Schema extends Record<string, unknown>,
>(
  database: NodePgDatabase<Schema>,
  options: DrizzlePublicDiscussionsRepositoryOptions<
    Parameters<Parameters<typeof database.transaction>[0]>[0]
  >,
): PublicDiscussionsRepository => {
  type Transaction = Parameters<Parameters<typeof database.transaction>[0]>[0]
  type Executor = typeof database | Transaction
  const generateId = options.generateId ?? (() => crypto.randomUUID())

  const loadSeed = async (
    executor: Executor,
  ): Promise<PublicDiscussionsRepositorySeed> => {
    const settingsRows = await executor
      .select()
      .from(publicDiscussionsSettings)
      .orderBy(asc(publicDiscussionsSettings.key))
    const categoryRows = await executor
      .select()
      .from(publicDiscussionCategories)
      .orderBy(asc(publicDiscussionCategories.id))
    const typeRows = await executor
      .select()
      .from(publicDiscussionTypes)
      .orderBy(asc(publicDiscussionTypes.id))
    const tagRows = await executor
      .select()
      .from(publicDiscussionTags)
      .orderBy(asc(publicDiscussionTags.id))
    const actRows = await executor
      .select()
      .from(publicDiscussionActs)
      .orderBy(asc(publicDiscussionActs.id))
    const actTagRows = await executor
      .select()
      .from(publicDiscussionActTags)
      .orderBy(
        asc(publicDiscussionActTags.actId),
        asc(publicDiscussionActTags.tagId),
      )
    const actDocumentRows = await executor
      .select()
      .from(publicDiscussionActDocuments)
      .orderBy(
        asc(publicDiscussionActDocuments.actId),
        asc(publicDiscussionActDocuments.position),
      )
    const sectionRows = await executor
      .select()
      .from(publicDiscussionSections)
      .orderBy(
        asc(publicDiscussionSections.actId),
        asc(publicDiscussionSections.position),
        asc(publicDiscussionSections.id),
      )
    const commentRows = await executor
      .select()
      .from(publicDiscussionComments)
      .orderBy(
        asc(publicDiscussionComments.createdAt),
        asc(publicDiscussionComments.id),
      )
    const actReactionRows = await executor
      .select()
      .from(publicDiscussionActReactions)
      .orderBy(
        asc(publicDiscussionActReactions.actId),
        asc(publicDiscussionActReactions.actorId),
      )
    const sectionReactionRows = await executor
      .select()
      .from(publicDiscussionSectionReactions)
      .orderBy(
        asc(publicDiscussionSectionReactions.sectionId),
        asc(publicDiscussionSectionReactions.actorId),
      )
    const commentReactionRows = await executor
      .select()
      .from(publicDiscussionCommentReactions)
      .orderBy(
        asc(publicDiscussionCommentReactions.commentId),
        asc(publicDiscussionCommentReactions.actorId),
      )
    const consultationRows = await executor
      .select()
      .from(publicDiscussionConsultations)
      .orderBy(asc(publicDiscussionConsultations.id))
    const consultationActRows = await executor
      .select()
      .from(publicDiscussionConsultationActs)
      .orderBy(
        asc(publicDiscussionConsultationActs.consultationId),
        asc(publicDiscussionConsultationActs.position),
      )
    const contentObjectRows = await executor
      .select()
      .from(publicDiscussionContentObjects)
      .orderBy(
        asc(publicDiscussionContentObjects.ownerKind),
        asc(publicDiscussionContentObjects.ownerId),
        asc(publicDiscussionContentObjects.position),
      )
    const storedObjectRows = await executor
      .select()
      .from(storedObjects)
      .orderBy(asc(storedObjects.id))

    // References are loaded through their owning schemas in the same snapshot.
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

    const tagsByAct = groupBy(actTagRows, (row: ActTagRow) => row.actId)
    const documentsByAct = groupBy(
      actDocumentRows,
      (row: ActDocumentRow) => row.actId,
    )
    const sectionsByAct = groupBy(sectionRows, (row: SectionRow) => row.actId)
    const actsByConsultation = groupBy(
      consultationActRows,
      (row: ConsultationActRow) => row.consultationId,
    )

    const storedObjectSeeds = (storedObjectRows as StoredObjectRow[]).map(
      (row) => ({
        id: row.id,
        municipalityId: row.municipalityId,
        ownerFeature: row.ownerFeature,
        state: row.state,
        mediaType: row.mediaType,
        imageUrl:
          row.state === 'ready' && row.mediaType.startsWith('image/')
            ? options.objectImageUrl(row.id, row.objectKey, row.mediaType)
            : null,
      }),
    )
    const storedObjectById = new Map(
      storedObjectSeeds.map((object) => [object.id, object]),
    )
    const contentOwnerKey = (
      ownerKind: ContentObjectRow['ownerKind'],
      ownerId: string,
    ): string => `${ownerKind}:${ownerId}`
    const contentObjectsByOwner = groupBy(
      contentObjectRows as ContentObjectRow[],
      (row) => contentOwnerKey(row.ownerKind, row.ownerId),
    )
    const consumedContentOwners = new Set<string>()
    const resolveContent = (
      ownerKind: ContentObjectRow['ownerKind'],
      ownerId: string,
      document:
        | SettingsRow['about']
        | ActRow['intro']
        | SectionRow['content']
        | ConsultationRow['description'],
    ) => {
      const ownerKey = contentOwnerKey(ownerKind, ownerId)
      const relations = contentObjectsByOwner.get(ownerKey) ?? []
      consumedContentOwners.add(ownerKey)
      const objectIds = collectManagedImageObjectOccurrences(document)
      if (
        relations.length !== objectIds.length ||
        relations.some(
          (relation, index) =>
            relation.position !== index ||
            relation.objectId !== objectIds[index],
        )
      ) {
        throw new Error(
          `Public Discussions ${ownerKind} ${ownerId} stored-object relations do not match its document.`,
        )
      }

      for (const objectId of objectIds) {
        const object = storedObjectById.get(objectId)
        if (
          !object ||
          object.municipalityId !== options.municipalityId ||
          object.ownerFeature !== 'public-discussions' ||
          object.state !== 'ready' ||
          !object.mediaType.startsWith('image/') ||
          object.imageUrl === null
        ) {
          throw new Error(
            `Public Discussions ${ownerKind} ${ownerId} references unavailable image ${objectId}.`,
          )
        }
      }

      return sanitizeManagedRichText(document, {
        resolveManagedImageUrl: (objectId) =>
          storedObjectById.get(objectId)?.imageUrl ?? null,
      })
    }

    const settings = settingsRows[0]
      ? (() => {
          const row = settingsRows[0]
          const about = resolveContent('about', row.key, row.about)
          return {
            about: about.document,
            aboutHtml: about.html,
            revision: row.revision,
            createdAt: row.createdAt.toISOString(),
            updatedAt: row.updatedAt.toISOString(),
          }
        })()
      : undefined
    const acts = actRows.map((row: ActRow) => {
      const intro = resolveContent('act-intro', row.id, row.intro)
      return {
        id: row.id,
        legacyId: row.legacyId,
        title: row.title,
        lifecycle: row.lifecycle,
        visibility: row.visibility,
        intro: intro.document,
        introHtml: intro.html,
        categoryId: row.categoryId,
        typeId: row.typeId,
        tagIds: (tagsByAct.get(row.id) ?? []).map((link) => link.tagId),
        author: referenceWriteFromColumns(
          row.authorKind,
          row.authorCommunityUnitId,
          row.authorEnterpriseId,
          `act ${row.id} author`,
        ),
        initiator: referenceWriteFromColumns(
          row.initiatorKind,
          row.initiatorCommunityUnitId,
          row.initiatorEnterpriseId,
          `act ${row.id} initiator`,
        ),
        opensAt: row.opensAt.toISOString(),
        closesAt: row.closesAt.toISOString(),
        sections: (sectionsByAct.get(row.id) ?? []).map((section) => {
          const content = resolveContent('section', section.id, section.content)
          return {
            id: section.id,
            anchorKey: section.anchorKey,
            title: section.title,
            content: content.document,
            contentHtml: content.html,
            position: section.position,
          }
        }),
        relatedDocumentIds: (documentsByAct.get(row.id) ?? []).map(
          (link) => link.documentId,
        ),
        revision: row.revision,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
        archivedAt: row.archivedAt?.toISOString() ?? null,
        closedAt: row.closedAt?.toISOString() ?? null,
        closeReason: row.closeReason,
      }
    })
    const consultations = consultationRows.map((row: ConsultationRow) => {
      const description = resolveContent(
        'consultation',
        row.id,
        row.description,
      )
      return {
        id: row.id,
        legacyId: row.legacyId,
        title: row.title,
        description: description.document,
        descriptionHtml: description.html,
        startsAt: row.startsAt.toISOString(),
        visibility: row.visibility,
        initiator: nullableReferenceWriteFromColumns(
          row.initiatorKind,
          row.initiatorCommunityUnitId,
          row.initiatorEnterpriseId,
          `consultation ${row.id} initiator`,
        ),
        address: structuredClone(row.address),
        addressNote: row.addressNote,
        actIds: (actsByConsultation.get(row.id) ?? []).map(
          (link) => link.actId,
        ),
        revision: row.revision,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
        archivedAt: row.archivedAt?.toISOString() ?? null,
      }
    })
    const orphanedContentOwner = [...contentObjectsByOwner.keys()].find(
      (ownerKey) => !consumedContentOwners.has(ownerKey),
    )
    if (orphanedContentOwner) {
      throw new Error(
        `Public Discussions has orphaned stored-object relations for ${orphanedContentOwner}.`,
      )
    }

    return {
      municipalityId: options.municipalityId,
      ...(settings ? { settings } : {}),
      categories: categoryRows.map(dictionaryFromRow),
      types: typeRows.map(dictionaryFromRow),
      tags: tagRows.map(dictionaryFromRow),
      acts,
      consultations,
      comments: commentRows.map((row: CommentRow) => ({
        id: row.id,
        target: commentTargetFromRow(row),
        parentId: row.parentId,
        actor: { id: row.actorId, displayName: row.actorDisplayName },
        message: row.message,
        moderation: row.moderation,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      })),
      reactions: [
        ...actReactionRows.map((row: ActReactionRow) => ({
          target: { kind: 'act' as const, id: row.actId },
          actorId: row.actorId,
          reaction: row.reaction,
        })),
        ...sectionReactionRows.map((row: SectionReactionRow) => ({
          target: { kind: 'section' as const, id: row.sectionId },
          actorId: row.actorId,
          reaction: row.reaction,
        })),
        ...commentReactionRows.map((row: CommentReactionRow) => ({
          target: { kind: 'comment' as const, id: row.commentId },
          actorId: row.actorId,
          reaction: row.reaction,
        })),
      ],
      storedObjects: storedObjectSeeds,
      communityStructureUnits: unitRows.map(unitReferenceFromRow),
      enterprises: enterpriseRows.map(
        (row): EnterpriseReference => ({
          ...row,
          publicPath: `/enterprises-registry/${row.slug}`,
        }),
      ),
      documents: documentRows.map(
        (row): DocumentReference => ({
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
        }),
      ),
    }
  }

  const readRepository =
    async (): Promise<InMemoryPublicDiscussionsRepository> =>
      createInMemoryPublicDiscussionsRepository(
        await database.transaction((transaction) => loadSeed(transaction), {
          isolationLevel: 'repeatable read',
          accessMode: 'read only',
        }),
        options.generateId ? { generateId: options.generateId } : {},
      )

  const lockedRepository = async (
    transaction: Transaction,
  ): Promise<InMemoryPublicDiscussionsRepository> => {
    await transaction.execute(
      sql`select pg_advisory_xact_lock(hashtext('dosvit:public-discussions-write'))`,
    )
    return createInMemoryPublicDiscussionsRepository(
      await loadSeed(transaction),
      {
        appendAuditEvent: options.createAuditWriter(transaction).append,
        ...(options.generateId ? { generateId: options.generateId } : {}),
      },
    )
  }

  const replaceContentObjects = async (
    transaction: Transaction,
    ownerKind: ContentObjectRow['ownerKind'],
    ownerId: string,
    document:
      | SettingsRow['about']
      | ActRow['intro']
      | SectionRow['content']
      | ConsultationRow['description'],
  ): Promise<void> => {
    await transaction
      .delete(publicDiscussionContentObjects)
      .where(
        and(
          eq(publicDiscussionContentObjects.ownerKind, ownerKind),
          eq(publicDiscussionContentObjects.ownerId, ownerId),
        ),
      )
    const objectIds = collectManagedImageObjectOccurrences(document)
    if (objectIds.length > 0) {
      await transaction.insert(publicDiscussionContentObjects).values(
        objectIds.map((objectId, position) => ({
          ownerKind,
          ownerId,
          objectId,
          position,
        })),
      )
    }
  }

  const persistSettings = async (
    transaction: Transaction,
    settings: Extract<
      PublicDiscussionSettingsMutationResult,
      { kind: 'saved' }
    >['settings'],
  ): Promise<void> => {
    const values = {
      key: 'default',
      about: structuredClone(settings.about),
      aboutHtml: settings.aboutHtml,
      sourceHtmlSha256: null,
      revision: settings.revision,
      createdAt: new Date(settings.createdAt),
      updatedAt: new Date(settings.updatedAt),
    }
    await transaction
      .insert(publicDiscussionsSettings)
      .values(values)
      .onConflictDoUpdate({
        target: publicDiscussionsSettings.key,
        set: {
          about: values.about,
          aboutHtml: values.aboutHtml,
          sourceHtmlSha256: values.sourceHtmlSha256,
          revision: values.revision,
          updatedAt: values.updatedAt,
        },
      })
    await replaceContentObjects(
      transaction,
      'about',
      values.key,
      settings.about,
    )
  }

  const persistDictionary = async (
    transaction: Transaction,
    kind: PublicDiscussionDictionaryKind,
    dictionary: PublicDiscussionDictionary,
  ): Promise<void> => {
    const table =
      kind === 'category'
        ? publicDiscussionCategories
        : kind === 'type'
          ? publicDiscussionTypes
          : publicDiscussionTags
    const values = {
      id: dictionary.id,
      name: dictionary.name,
      color: dictionary.color,
      isActive: dictionary.isActive,
      revision: dictionary.revision,
      createdAt: new Date(dictionary.createdAt),
      updatedAt: new Date(dictionary.updatedAt),
    }
    await transaction
      .insert(table)
      .values(values)
      .onConflictDoUpdate({
        target: table.id,
        set: {
          name: values.name,
          color: values.color,
          isActive: values.isActive,
          revision: values.revision,
          updatedAt: values.updatedAt,
        },
      })
  }

  const temporarySectionPositions = (
    rows: readonly SectionRow[],
    sections: PublicDiscussionActAdminDetail['sections'],
  ): readonly number[] => {
    if (rows.length === 0) {
      return []
    }
    const occupied = new Set([
      ...rows.map((row) => row.position),
      ...sections.map((section) => section.position),
    ])
    const positions: number[] = []
    for (let candidate = 1_000_000; candidate >= 0; candidate -= 1) {
      if (!occupied.has(candidate)) {
        positions.push(candidate)
      }
      if (positions.length === rows.length) {
        return positions
      }
    }
    throw new Error('Public Discussions cannot allocate section positions.')
  }

  const temporarySectionAnchors = (
    rows: readonly SectionRow[],
    sections: PublicDiscussionActAdminDetail['sections'],
  ): readonly string[] => {
    const occupied = new Set([
      ...rows.map((row) => row.anchorKey),
      ...sections.map((section) => section.anchorKey),
    ])
    return rows.map((row, index) => {
      for (let attempt = 0; attempt < 1_000; attempt += 1) {
        const suffix = attempt === 0 ? '' : `-${attempt}`
        const candidate = `temporary-${index}${suffix}-${row.id}`
        if (!occupied.has(candidate)) {
          occupied.add(candidate)
          return candidate
        }
      }
      throw new Error('Public Discussions cannot allocate section anchors.')
    })
  }

  const persistActSections = async (
    transaction: Transaction,
    act: PublicDiscussionActAdminDetail,
  ): Promise<void> => {
    const existing = await transaction
      .select()
      .from(publicDiscussionSections)
      .where(eq(publicDiscussionSections.actId, act.id))
      .orderBy(asc(publicDiscussionSections.id))
    const temporaryPositions = temporarySectionPositions(existing, act.sections)
    const temporaryAnchors = temporarySectionAnchors(existing, act.sections)

    for (const section of existing) {
      await transaction
        .delete(publicDiscussionContentObjects)
        .where(
          and(
            eq(publicDiscussionContentObjects.ownerKind, 'section'),
            eq(publicDiscussionContentObjects.ownerId, section.id),
          ),
        )
    }

    // Move existing rows out of both unique-key spaces before applying swaps.
    for (const [index, section] of existing.entries()) {
      await transaction
        .update(publicDiscussionSections)
        .set({
          position: temporaryPositions[index],
          anchorKey: temporaryAnchors[index],
        })
        .where(eq(publicDiscussionSections.id, section.id))
    }

    for (const section of act.sections) {
      const values = {
        id: section.id,
        actId: act.id,
        anchorKey: section.anchorKey,
        title: section.title,
        content: structuredClone(section.content),
        contentHtml: section.contentHtml,
        sourceHtmlSha256: null,
        position: section.position,
      }
      await transaction
        .insert(publicDiscussionSections)
        .values(values)
        .onConflictDoUpdate({
          target: publicDiscussionSections.id,
          set: {
            anchorKey: values.anchorKey,
            title: values.title,
            content: values.content,
            contentHtml: values.contentHtml,
            sourceHtmlSha256: values.sourceHtmlSha256,
            position: values.position,
          },
        })
      await replaceContentObjects(
        transaction,
        'section',
        section.id,
        section.content,
      )
    }

    const retainedIds = act.sections.map((section) => section.id)
    await transaction
      .delete(publicDiscussionSections)
      .where(
        retainedIds.length === 0
          ? eq(publicDiscussionSections.actId, act.id)
          : and(
              eq(publicDiscussionSections.actId, act.id),
              notInArray(publicDiscussionSections.id, retainedIds),
            ),
      )
  }

  const persistDraftAct = async (
    transaction: Transaction,
    act: PublicDiscussionActAdminDetail,
  ): Promise<void> => {
    const author = referenceColumns(act.author)
    const initiator = referenceColumns(act.initiator)
    const values = {
      id: act.id,
      legacyId: act.legacyId,
      title: act.title,
      lifecycle: 'draft' as const,
      visibility: act.visibility,
      intro: structuredClone(act.intro),
      introHtml: act.introHtml,
      sourceHtmlSha256: null,
      categoryId: act.category.id,
      typeId: act.type.id,
      authorKind: author.kind,
      authorCommunityUnitId: author.communityUnitId,
      authorEnterpriseId: author.enterpriseId,
      initiatorKind: initiator.kind,
      initiatorCommunityUnitId: initiator.communityUnitId,
      initiatorEnterpriseId: initiator.enterpriseId,
      opensAt: new Date(act.opensAt),
      closesAt: new Date(act.closesAt),
      revision: act.revision,
      createdAt: new Date(act.createdAt),
      updatedAt: new Date(act.updatedAt),
      archivedAt: null,
      closedAt: null,
      closeReason: null,
    }
    await transaction
      .insert(publicDiscussionActs)
      .values(values)
      .onConflictDoUpdate({
        target: publicDiscussionActs.id,
        set: {
          title: values.title,
          intro: values.intro,
          introHtml: values.introHtml,
          sourceHtmlSha256: values.sourceHtmlSha256,
          categoryId: values.categoryId,
          typeId: values.typeId,
          authorKind: values.authorKind,
          authorCommunityUnitId: values.authorCommunityUnitId,
          authorEnterpriseId: values.authorEnterpriseId,
          initiatorKind: values.initiatorKind,
          initiatorCommunityUnitId: values.initiatorCommunityUnitId,
          initiatorEnterpriseId: values.initiatorEnterpriseId,
          opensAt: values.opensAt,
          closesAt: values.closesAt,
          revision: values.revision,
          updatedAt: values.updatedAt,
        },
      })
    await replaceContentObjects(transaction, 'act-intro', act.id, act.intro)

    await transaction
      .delete(publicDiscussionActTags)
      .where(eq(publicDiscussionActTags.actId, act.id))
    if (act.tags.length > 0) {
      await transaction
        .insert(publicDiscussionActTags)
        .values(act.tags.map((tag) => ({ actId: act.id, tagId: tag.id })))
    }

    await transaction
      .delete(publicDiscussionActDocuments)
      .where(eq(publicDiscussionActDocuments.actId, act.id))
    if (act.relatedDocuments.length > 0) {
      await transaction.insert(publicDiscussionActDocuments).values(
        act.relatedDocuments.map((document, position) => ({
          actId: act.id,
          documentId: document.id,
          position,
        })),
      )
    }
    await persistActSections(transaction, act)
  }

  const persistActLifecycleIntent = async (
    transaction: Transaction,
    actId: string,
    boundary: 'open' | 'close',
    dueAt: Date,
    changedAt: Date,
  ): Promise<void> => {
    await transaction
      .insert(publicDiscussionActLifecycleIntents)
      .values({
        actId,
        boundary,
        dueAt,
        processedAt: null,
        revision: 0,
        createdAt: changedAt,
        updatedAt: changedAt,
      })
      .onConflictDoUpdate({
        target: [
          publicDiscussionActLifecycleIntents.actId,
          publicDiscussionActLifecycleIntents.boundary,
        ],
        set: {
          dueAt,
          processedAt: null,
          revision: sql`${publicDiscussionActLifecycleIntents.revision} + 1`,
          updatedAt: changedAt,
        },
      })
  }

  const persistScheduledActLifecycleIntents = async (
    transaction: Transaction,
    act: PublicDiscussionActAdminDetail,
  ): Promise<void> => {
    const changedAt = new Date(act.updatedAt)
    await persistActLifecycleIntent(
      transaction,
      act.id,
      'open',
      new Date(act.opensAt),
      changedAt,
    )
    await persistActLifecycleIntent(
      transaction,
      act.id,
      'close',
      new Date(act.closesAt),
      changedAt,
    )
  }

  const persistActState = async (
    transaction: Transaction,
    act: PublicDiscussionActAdminDetail,
    state:
      | { readonly kind: 'scheduled' }
      | {
          readonly kind: 'closed'
          readonly reason: string | null
          readonly at: Date
        }
      | { readonly kind: 'visibility' }
      | { readonly kind: 'archived' },
  ): Promise<void> => {
    const common = {
      revision: act.revision,
      updatedAt: new Date(act.updatedAt),
    }
    if (state.kind === 'scheduled') {
      await transaction
        .update(publicDiscussionActs)
        .set({ ...common, lifecycle: 'scheduled' })
        .where(eq(publicDiscussionActs.id, act.id))
      await persistScheduledActLifecycleIntents(transaction, act)
      return
    }
    if (state.kind === 'closed') {
      await transaction
        .update(publicDiscussionActs)
        .set({
          ...common,
          lifecycle: 'closed',
          closedAt: state.at,
          closeReason: state.reason,
        })
        .where(eq(publicDiscussionActs.id, act.id))
      await transaction
        .delete(publicDiscussionActLifecycleIntents)
        .where(
          and(
            eq(publicDiscussionActLifecycleIntents.actId, act.id),
            eq(publicDiscussionActLifecycleIntents.boundary, 'open'),
          ),
        )
      await persistActLifecycleIntent(
        transaction,
        act.id,
        'close',
        state.at,
        new Date(act.updatedAt),
      )
      return
    }
    if (state.kind === 'visibility') {
      await transaction
        .update(publicDiscussionActs)
        .set({ ...common, visibility: act.visibility })
        .where(eq(publicDiscussionActs.id, act.id))
      return
    }
    await transaction
      .update(publicDiscussionActs)
      .set({
        ...common,
        lifecycle: 'archived',
        visibility: 'hidden',
        archivedAt: act.archivedAt ? new Date(act.archivedAt) : null,
      })
      .where(eq(publicDiscussionActs.id, act.id))
    await transaction
      .delete(publicDiscussionActLifecycleIntents)
      .where(eq(publicDiscussionActLifecycleIntents.actId, act.id))
  }

  const persistConsultation = async (
    transaction: Transaction,
    consultation: PublicDiscussionConsultationAdminDetail,
  ): Promise<void> => {
    const initiator = consultation.initiator
      ? referenceColumns(consultation.initiator)
      : null
    const values = {
      id: consultation.id,
      legacyId: consultation.legacyId,
      title: consultation.title,
      description: structuredClone(consultation.description),
      descriptionHtml: consultation.descriptionHtml,
      sourceHtmlSha256: null,
      startsAt: new Date(consultation.startsAt),
      visibility: consultation.visibility,
      initiatorKind: initiator?.kind ?? null,
      initiatorCommunityUnitId: initiator?.communityUnitId ?? null,
      initiatorEnterpriseId: initiator?.enterpriseId ?? null,
      address: structuredClone(consultation.address),
      addressNote: consultation.addressNote,
      revision: consultation.revision,
      createdAt: new Date(consultation.createdAt),
      updatedAt: new Date(consultation.updatedAt),
      archivedAt: consultation.archivedAt
        ? new Date(consultation.archivedAt)
        : null,
    }
    await transaction
      .insert(publicDiscussionConsultations)
      .values(values)
      .onConflictDoUpdate({
        target: publicDiscussionConsultations.id,
        set: {
          title: values.title,
          description: values.description,
          descriptionHtml: values.descriptionHtml,
          sourceHtmlSha256: values.sourceHtmlSha256,
          startsAt: values.startsAt,
          visibility: values.visibility,
          initiatorKind: values.initiatorKind,
          initiatorCommunityUnitId: values.initiatorCommunityUnitId,
          initiatorEnterpriseId: values.initiatorEnterpriseId,
          address: values.address,
          addressNote: values.addressNote,
          revision: values.revision,
          updatedAt: values.updatedAt,
          archivedAt: values.archivedAt,
        },
      })
    await replaceContentObjects(
      transaction,
      'consultation',
      consultation.id,
      consultation.description,
    )

    await transaction
      .delete(publicDiscussionConsultationActs)
      .where(
        eq(publicDiscussionConsultationActs.consultationId, consultation.id),
      )
    if (consultation.acts.length > 0) {
      await transaction.insert(publicDiscussionConsultationActs).values(
        consultation.acts.map((act, position) => ({
          consultationId: consultation.id,
          actId: act.id,
          position,
        })),
      )
    }
    const changedAt = new Date(consultation.updatedAt)
    await transaction
      .insert(publicDiscussionConsultationLifecycleIntents)
      .values({
        consultationId: consultation.id,
        dueAt: new Date(consultation.startsAt),
        processedAt: null,
        revision: 0,
        createdAt: changedAt,
        updatedAt: changedAt,
      })
      .onConflictDoUpdate({
        target: publicDiscussionConsultationLifecycleIntents.consultationId,
        set: {
          dueAt: new Date(consultation.startsAt),
          processedAt: null,
          revision: sql`${publicDiscussionConsultationLifecycleIntents.revision} + 1`,
          updatedAt: changedAt,
        },
      })
  }

  const persistConsultationArchive = async (
    transaction: Transaction,
    consultation: PublicDiscussionConsultationAdminDetail,
  ): Promise<void> => {
    await transaction
      .update(publicDiscussionConsultations)
      .set({
        visibility: consultation.visibility,
        revision: consultation.revision,
        updatedAt: new Date(consultation.updatedAt),
        archivedAt: consultation.archivedAt
          ? new Date(consultation.archivedAt)
          : null,
      })
      .where(eq(publicDiscussionConsultations.id, consultation.id))
    await transaction
      .delete(publicDiscussionConsultationLifecycleIntents)
      .where(
        eq(
          publicDiscussionConsultationLifecycleIntents.consultationId,
          consultation.id,
        ),
      )
  }

  const persistCommentCreate = async (
    transaction: Transaction,
    comment: PublicDiscussionComment,
  ): Promise<void> => {
    await transaction.insert(publicDiscussionComments).values({
      id: comment.id,
      actId: comment.target.kind === 'act' ? comment.target.id : null,
      sectionId: comment.target.kind === 'section' ? comment.target.id : null,
      parentId: comment.parentId,
      actorId: comment.actor.id,
      actorDisplayName: comment.actor.displayName,
      message: comment.message,
      moderation: comment.moderation,
      createdAt: new Date(comment.createdAt),
      updatedAt: new Date(comment.updatedAt),
    })
  }

  const persistCommentModeration = async (
    transaction: Transaction,
    comment: PublicDiscussionComment,
  ): Promise<void> => {
    await transaction
      .update(publicDiscussionComments)
      .set({
        moderation: comment.moderation,
        updatedAt: new Date(comment.updatedAt),
      })
      .where(eq(publicDiscussionComments.id, comment.id))
  }

  const persistReaction = async (
    transaction: Transaction,
    target: PublicDiscussionReactionTarget,
    actorId: string,
    reaction: PublicDiscussionReaction,
    occurredAt: Date,
  ): Promise<void> => {
    // Separate branches keep Drizzle's composite-key types exact.
    if (target.kind === 'act') {
      if (reaction === 'none') {
        await transaction
          .delete(publicDiscussionActReactions)
          .where(
            and(
              eq(publicDiscussionActReactions.actId, target.id),
              eq(publicDiscussionActReactions.actorId, actorId),
            ),
          )
        return
      }
      await transaction
        .insert(publicDiscussionActReactions)
        .values({
          actId: target.id,
          actorId,
          reaction,
          createdAt: occurredAt,
          updatedAt: occurredAt,
        })
        .onConflictDoUpdate({
          target: [
            publicDiscussionActReactions.actId,
            publicDiscussionActReactions.actorId,
          ],
          set: { reaction, updatedAt: occurredAt },
        })
      return
    }
    if (target.kind === 'section') {
      if (reaction === 'none') {
        await transaction
          .delete(publicDiscussionSectionReactions)
          .where(
            and(
              eq(publicDiscussionSectionReactions.sectionId, target.id),
              eq(publicDiscussionSectionReactions.actorId, actorId),
            ),
          )
        return
      }
      await transaction
        .insert(publicDiscussionSectionReactions)
        .values({
          sectionId: target.id,
          actorId,
          reaction,
          createdAt: occurredAt,
          updatedAt: occurredAt,
        })
        .onConflictDoUpdate({
          target: [
            publicDiscussionSectionReactions.sectionId,
            publicDiscussionSectionReactions.actorId,
          ],
          set: { reaction, updatedAt: occurredAt },
        })
      return
    }
    if (reaction === 'none') {
      await transaction
        .delete(publicDiscussionCommentReactions)
        .where(
          and(
            eq(publicDiscussionCommentReactions.commentId, target.id),
            eq(publicDiscussionCommentReactions.actorId, actorId),
          ),
        )
      return
    }
    await transaction
      .insert(publicDiscussionCommentReactions)
      .values({
        commentId: target.id,
        actorId,
        reaction,
        createdAt: occurredAt,
        updatedAt: occurredAt,
      })
      .onConflictDoUpdate({
        target: [
          publicDiscussionCommentReactions.commentId,
          publicDiscussionCommentReactions.actorId,
        ],
        set: { reaction, updatedAt: occurredAt },
      })
  }

  const mutate = async <Result>(
    operation: (
      repository: InMemoryPublicDiscussionsRepository,
      transaction: Transaction,
    ) => Promise<Result>,
  ): Promise<Result> =>
    database.transaction(
      async (transaction) =>
        operation(await lockedRepository(transaction), transaction),
      { isolationLevel: 'serializable' },
    )

  const mutateAct = async (
    operation: (
      repository: InMemoryPublicDiscussionsRepository,
    ) => Promise<PublicDiscussionActMutationResult>,
    persist: (
      transaction: Transaction,
      act: PublicDiscussionActAdminDetail,
    ) => Promise<void>,
  ): Promise<PublicDiscussionActMutationResult> =>
    mutate(async (repository, transaction) => {
      const result = await operation(repository)
      if (result.kind === 'saved') {
        await persist(transaction, result.act)
      }
      return result
    })

  const mutateConsultation = async (
    operation: (
      repository: InMemoryPublicDiscussionsRepository,
    ) => Promise<PublicDiscussionConsultationMutationResult>,
    persist: (
      transaction: Transaction,
      consultation: PublicDiscussionConsultationAdminDetail,
    ) => Promise<void> = persistConsultation,
  ): Promise<PublicDiscussionConsultationMutationResult> =>
    mutate(async (repository, transaction) => {
      const result = await operation(repository)
      if (result.kind === 'saved') {
        await persist(transaction, result.consultation)
      }
      return result
    })

  const mutateComment = async (
    operation: (
      repository: InMemoryPublicDiscussionsRepository,
    ) => Promise<PublicDiscussionCommentMutationResult>,
    persist: (
      transaction: Transaction,
      comment: PublicDiscussionComment,
    ) => Promise<void>,
  ): Promise<PublicDiscussionCommentMutationResult> =>
    mutate(async (repository, transaction) => {
      const result = await operation(repository)
      if (result.kind === 'saved') {
        await persist(transaction, result.comment)
      }
      return result
    })

  const mutateDictionary = async (
    kind: PublicDiscussionDictionaryKind,
    operation: (
      repository: InMemoryPublicDiscussionsRepository,
    ) => Promise<PublicDiscussionDictionaryMutationResult>,
  ): Promise<PublicDiscussionDictionaryMutationResult> =>
    mutate(async (repository, transaction) => {
      const result = await operation(repository)
      if (result.kind === 'saved') {
        await persistDictionary(transaction, kind, result.dictionary)
      }
      return result
    })

  const mutateReaction = async (
    target: PublicDiscussionReactionTarget,
    mutation: PublicDiscussionMutation,
    operation: (
      repository: InMemoryPublicDiscussionsRepository,
    ) => Promise<PublicDiscussionReactionMutationResult>,
  ): Promise<PublicDiscussionReactionMutationResult> =>
    mutate(async (repository, transaction) => {
      const result = await operation(repository)
      if (result.kind === 'saved') {
        await persistReaction(
          transaction,
          target,
          mutation.actor.id,
          result.result.reaction,
          mutation.occurredAt,
        )
      }
      return result
    })

  return {
    async overview(now) {
      return (await readRepository()).overview(now)
    },
    async listPublicActs(query, now) {
      return (await readRepository()).listPublicActs(query, now)
    },
    async findPublicAct(id, now, actorId) {
      return (await readRepository()).findPublicAct(id, now, actorId)
    },
    async listPublicConsultations(query, now) {
      return (await readRepository()).listPublicConsultations(query, now)
    },
    async findPublicConsultation(id, now) {
      return (await readRepository()).findPublicConsultation(id, now)
    },
    async listComments(query, now, actorId) {
      return (await readRepository()).listComments(query, now, actorId)
    },
    async createComment(input, mutation, now) {
      return mutateComment(
        (repository) => repository.createComment(input, mutation, now),
        async (transaction, comment) => {
          await persistCommentCreate(transaction, comment)
          if (!comment.parentId) return

          const [parent] = await transaction
            .select({ actorId: publicDiscussionComments.actorId })
            .from(publicDiscussionComments)
            .where(eq(publicDiscussionComments.id, comment.parentId))
            .limit(1)
          if (!parent || parent.actorId === comment.actor.id) return

          let actId: string
          if (comment.target.kind === 'act') {
            actId = comment.target.id
          } else {
            const [section] = await transaction
              .select({ actId: publicDiscussionSections.actId })
              .from(publicDiscussionSections)
              .where(eq(publicDiscussionSections.id, comment.target.id))
              .limit(1)
            if (!section) {
              throw new Error(
                `Public Discussions reply ${comment.id} has no owning Act.`,
              )
            }
            actId = section.actId
          }

          const occurredAt = new Date(comment.createdAt)
          await transaction
            .insert(publicDiscussionNotificationIntents)
            .values({
              id: generateId(),
              sourceKey: publicDiscussionsReplyNotificationSourceKey({
                actId,
                commentId: comment.id,
                recipientActorId: parent.actorId,
              }),
              kind: 'comment-reply',
              actId,
              commentId: comment.id,
              recipientActorId: parent.actorId,
              revision: 0,
              availableAt: occurredAt,
              processedAt: null,
              createdAt: occurredAt,
              updatedAt: occurredAt,
            })
            .onConflictDoNothing({
              target: publicDiscussionNotificationIntents.sourceKey,
            })
        },
      )
    },
    async setReaction(target, reaction, mutation, now) {
      return mutateReaction(target, mutation, (repository) =>
        repository.setReaction(target, reaction, mutation, now),
      )
    },
    async removeReaction(target, mutation, now) {
      return mutateReaction(target, mutation, (repository) =>
        repository.removeReaction(target, mutation, now),
      )
    },
    async getSettings() {
      return (await readRepository()).getSettings()
    },
    async updateSettings(expectedRevision, input, mutation) {
      return mutate(async (repository, transaction) => {
        const result = await repository.updateSettings(
          expectedRevision,
          input,
          mutation,
        )
        if (result.kind === 'saved') {
          await persistSettings(transaction, result.settings)
        }
        return result
      })
    },
    async adminReferences() {
      return (await readRepository()).adminReferences()
    },
    async listAdminActs(query, now) {
      return (await readRepository()).listAdminActs(query, now)
    },
    async findAdminAct(id, now, actorId) {
      return (await readRepository()).findAdminAct(id, now, actorId)
    },
    async createAct(input, mutation, now) {
      return mutateAct(
        (repository) => repository.createAct(input, mutation, now),
        persistDraftAct,
      )
    },
    async updateAct(id, expectedRevision, input, mutation, now) {
      return mutateAct(
        (repository) =>
          repository.updateAct(id, expectedRevision, input, mutation, now),
        persistDraftAct,
      )
    },
    async scheduleAct(id, expectedRevision, mutation, now) {
      return mutateAct(
        (repository) =>
          repository.scheduleAct(id, expectedRevision, mutation, now),
        (transaction, act) =>
          persistActState(transaction, act, { kind: 'scheduled' }),
      )
    },
    async closeAct(id, expectedRevision, reason, mutation, now) {
      return mutateAct(
        (repository) =>
          repository.closeAct(id, expectedRevision, reason, mutation, now),
        (transaction, act) =>
          persistActState(transaction, act, {
            kind: 'closed',
            reason,
            at: mutation.occurredAt,
          }),
      )
    },
    async changeActVisibility(id, expectedRevision, visibility, mutation, now) {
      return mutateAct(
        (repository) =>
          repository.changeActVisibility(
            id,
            expectedRevision,
            visibility,
            mutation,
            now,
          ),
        (transaction, act) =>
          persistActState(transaction, act, { kind: 'visibility' }),
      )
    },
    async archiveAct(id, expectedRevision, mutation, now) {
      return mutateAct(
        (repository) =>
          repository.archiveAct(id, expectedRevision, mutation, now),
        (transaction, act) =>
          persistActState(transaction, act, { kind: 'archived' }),
      )
    },
    async listAdminConsultations(query, now) {
      return (await readRepository()).listAdminConsultations(query, now)
    },
    async listAdminComments(query) {
      return (await readRepository()).listAdminComments(query)
    },
    async findAdminConsultation(id, now) {
      return (await readRepository()).findAdminConsultation(id, now)
    },
    async createConsultation(input, mutation, now) {
      return mutateConsultation((repository) =>
        repository.createConsultation(input, mutation, now),
      )
    },
    async updateConsultation(id, expectedRevision, input, mutation, now) {
      return mutateConsultation((repository) =>
        repository.updateConsultation(
          id,
          expectedRevision,
          input,
          mutation,
          now,
        ),
      )
    },
    async archiveConsultation(id, expectedRevision, mutation, now) {
      return mutateConsultation(
        (repository) =>
          repository.archiveConsultation(id, expectedRevision, mutation, now),
        persistConsultationArchive,
      )
    },
    async moderateComment(commentId, expectedUpdatedAt, moderation, mutation) {
      return mutateComment(
        (repository) =>
          repository.moderateComment(
            commentId,
            expectedUpdatedAt,
            moderation,
            mutation,
          ),
        persistCommentModeration,
      )
    },
    async listDictionaries(kind, includeInactive) {
      return (await readRepository()).listDictionaries(kind, includeInactive)
    },
    async createDictionary(kind, input, mutation) {
      return mutateDictionary(kind, (repository) =>
        repository.createDictionary(kind, input, mutation),
      )
    },
    async updateDictionary(kind, id, expectedRevision, input, mutation) {
      return mutateDictionary(kind, (repository) =>
        repository.updateDictionary(
          kind,
          id,
          expectedRevision,
          input,
          mutation,
        ),
      )
    },
    async changeDictionaryState(
      kind,
      id,
      expectedRevision,
      isActive,
      mutation,
    ) {
      return mutateDictionary(kind, (repository) =>
        repository.changeDictionaryState(
          kind,
          id,
          expectedRevision,
          isActive,
          mutation,
        ),
      )
    },
  }
}
