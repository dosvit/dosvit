import type { DocumentReference } from '@dosvit/contracts/documents'
import type {
  SurveyAttachment,
  SurveyCategory,
  SurveyQuestion,
  SurveySubmission,
} from '@dosvit/contracts/survey'
import { documents, documentTypes } from '@dosvit/documents/server/schema'
import { storedObjects } from '@dosvit/stored-objects/schema'
import { and, asc, eq, sql } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'

import { createInMemorySurveyRepository } from './in-memory-repository'
import { surveyReplyNotificationSourceKey } from './notification-materialization'
import type {
  InMemorySurveyRepository,
  SurveyAboutSaveResult,
  SurveyAdminCommentSaveResult,
  SurveyAuditWriter,
  SurveyCategorySaveResult,
  SurveyCommentRecord,
  SurveyCommentSaveResult,
  SurveyReactionRecord,
  SurveyReactionSaveResult,
  SurveyRecord,
  SurveyRepository,
  SurveyRepositorySeed,
  SurveySaveResult,
  SurveySubmissionRecord,
  SurveySubmissionSaveResult,
} from './repository'
import {
  surveyAnswers,
  surveyAnswerVariants,
  surveyAttachments,
  surveyCategories,
  surveyCommentReactions,
  surveyComments,
  surveyDocuments,
  surveyLifecycleIntents,
  surveyNotificationIntents,
  surveyQuestions,
  surveySettings,
  surveySubmissions,
  surveys,
  surveyVariants,
} from './schema'

export type DrizzleSurveyRepositoryOptions<Transaction> = {
  readonly municipalityId: string
  readonly createAuditWriter: (transaction: Transaction) => SurveyAuditWriter
  readonly objectDownloadUrl: (objectId: string, objectKey: string) => string
  readonly generateId?: () => string
}

type SettingsRow = typeof surveySettings.$inferSelect
type CategoryRow = typeof surveyCategories.$inferSelect
type AttachmentRow = typeof surveyAttachments.$inferSelect
type QuestionRow = typeof surveyQuestions.$inferSelect
type VariantRow = typeof surveyVariants.$inferSelect
type SubmissionRow = typeof surveySubmissions.$inferSelect
type AnswerRow = typeof surveyAnswers.$inferSelect
type AnswerVariantRow = typeof surveyAnswerVariants.$inferSelect
type StoredObjectRow = typeof storedObjects.$inferSelect
type DocumentRow = typeof documents.$inferSelect
type DocumentTypeRow = typeof documentTypes.$inferSelect

const retryablePostgresCodes = new Set(['23505', '40001', '40P01'])

const postgresErrorCode = (error: unknown): string | null => {
  if (typeof error !== 'object' || error === null || !('code' in error)) {
    return null
  }
  return typeof error.code === 'string' ? error.code : null
}

const groupRows = <Row, Key extends string>(
  rows: readonly Row[],
  key: (row: Row) => Key,
): ReadonlyMap<Key, readonly Row[]> => {
  const grouped = new Map<Key, Row[]>()
  for (const row of rows) {
    const values = grouped.get(key(row)) ?? []
    values.push(row)
    grouped.set(key(row), values)
  }
  return grouped
}

const missingReference = (owner: string, reference: string): never => {
  throw new Error(`Survey ${owner} references missing ${reference}.`)
}

const settingsFromRow = (row: SettingsRow): SurveyRepositorySeed['about'] => ({
  content: structuredClone(row.about),
  contentHtml: row.aboutHtml,
  revision: row.revision,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
})

const categoryFromRow = (row: CategoryRow): SurveyCategory => ({
  id: row.id,
  slug: row.slug,
  name: row.name,
  color: row.color,
  isActive: row.isActive,
  revision: row.revision,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
  archivedAt: row.archivedAt?.toISOString() ?? null,
})

const documentFromRows = (
  row: DocumentRow,
  typeById: ReadonlyMap<string, DocumentTypeRow>,
): DocumentReference => {
  const type =
    typeById.get(row.typeId) ??
    missingReference(row.id, `Document Type ${row.typeId}`)
  return {
    id: row.id,
    number: row.number,
    title: row.title,
    type: {
      id: type.id,
      title: type.title,
      color: type.color,
      sortOrder: type.sortOrder,
      isActive: type.isActive,
    },
    publicationDate: row.publicationDate,
    publicPath: `/documents/${row.id}`,
  }
}

const questionFromRows = (
  row: QuestionRow,
  variants: readonly VariantRow[],
): SurveyQuestion => {
  const common = {
    id: row.id,
    surveyId: row.surveyId,
    title: row.title,
    position: row.position,
  }
  if (row.type === 'text') {
    if (row.maximumLength === null) {
      return missingReference(row.id, 'text maximum length')
    }
    return {
      ...common,
      type: 'text',
      maximumLength: row.maximumLength,
    }
  }
  const mappedVariants = variants.map((variant) => ({
    id: variant.id,
    questionId: variant.questionId,
    title: variant.title,
    position: variant.position,
  }))
  if (row.type === 'single') {
    return { ...common, type: 'single', variants: mappedVariants }
  }
  if (row.minimumSelections === null || row.maximumSelections === null) {
    return missingReference(row.id, 'multiple-choice selection bounds')
  }
  return {
    ...common,
    type: 'multiple',
    variants: mappedVariants,
    minimumSelections: row.minimumSelections,
    maximumSelections: row.maximumSelections,
  }
}

const attachmentFromRows = (
  row: AttachmentRow,
  objectById: ReadonlyMap<string, StoredObjectRow>,
  objectDownloadUrl: DrizzleSurveyRepositoryOptions<unknown>['objectDownloadUrl'],
): SurveyAttachment => {
  const object =
    objectById.get(row.objectId) ??
    missingReference(row.id, `Stored Object ${row.objectId}`)
  return {
    id: row.id,
    object: {
      id: object.id,
      originalName: object.originalName,
      mediaType: object.mediaType,
      sizeBytes: object.sizeBytes,
      downloadUrl: objectDownloadUrl(object.id, object.objectKey),
    },
    title: row.title,
    position: row.position,
  }
}

const answerFromRows = (
  row: AnswerRow,
  selections: readonly AnswerVariantRow[],
  questionById: ReadonlyMap<string, SurveyQuestion>,
  variantById: ReadonlyMap<
    string,
    Extract<SurveyQuestion, { type: 'single' | 'multiple' }>['variants'][number]
  >,
): SurveySubmission['answers'][number] => {
  const question =
    questionById.get(row.questionId) ??
    missingReference(row.submissionId, `Question ${row.questionId}`)
  if (row.type !== question.type) {
    return missingReference(row.id, 'matching Question type')
  }
  if (row.type === 'text') {
    if (row.text === null) {
      return missingReference(row.id, 'text answer content')
    }
    return {
      id: row.id,
      type: 'text',
      questionId: row.questionId,
      text: row.text,
    }
  }
  const selectedVariants = selections
    .map((selection) => {
      const variant =
        variantById.get(selection.variantId) ??
        missingReference(row.id, `Variant ${selection.variantId}`)
      if (variant.questionId !== row.questionId) {
        return missingReference(row.id, 'Variant owned by its Question')
      }
      return variant
    })
    .sort(
      (left, right) =>
        left.position - right.position || left.id.localeCompare(right.id),
    )
  if (row.type === 'single') {
    const variant = selectedVariants[0]
    if (!variant || selectedVariants.length !== 1) {
      return missingReference(row.id, 'exactly one selected Variant')
    }
    return {
      id: row.id,
      type: 'single',
      questionId: row.questionId,
      variant,
    }
  }
  if (selectedVariants.length === 0) {
    return missingReference(row.id, 'at least one selected Variant')
  }
  return {
    id: row.id,
    type: 'multiple',
    questionId: row.questionId,
    variants: selectedVariants,
  }
}

const submissionFromRows = (
  row: SubmissionRow,
  answers: readonly AnswerRow[],
  selectionsByAnswer: ReadonlyMap<string, readonly AnswerVariantRow[]>,
  questionById: ReadonlyMap<string, SurveyQuestion>,
  variantById: ReadonlyMap<
    string,
    Extract<SurveyQuestion, { type: 'single' | 'multiple' }>['variants'][number]
  >,
): SurveySubmissionRecord => {
  const demographics = (() => {
    if (
      row.ageBand === null &&
      row.gender === null &&
      row.consentVersion === null &&
      row.demographicsCapturedAt === null
    ) {
      return null
    }
    if (
      row.ageBand === null ||
      row.gender === null ||
      row.consentVersion === null ||
      row.demographicsCapturedAt === null
    ) {
      return missingReference(row.id, 'complete demographic snapshot')
    }
    return {
      ageBand: row.ageBand,
      gender: row.gender,
      consentVersion: row.consentVersion,
      capturedAt: row.demographicsCapturedAt.toISOString(),
    }
  })()
  const orderedAnswers = [...answers].sort((left, right) => {
    const leftQuestion =
      questionById.get(left.questionId) ??
      missingReference(row.id, `Question ${left.questionId}`)
    const rightQuestion =
      questionById.get(right.questionId) ??
      missingReference(row.id, `Question ${right.questionId}`)
    return (
      leftQuestion.position - rightQuestion.position ||
      left.id.localeCompare(right.id)
    )
  })
  return {
    actor: { id: row.actorId, displayName: row.actorDisplayName },
    submission: {
      id: row.id,
      surveyId: row.surveyId,
      submittedAt: row.submittedAt.toISOString(),
      demographics,
      answers: orderedAnswers.map((answer) =>
        answerFromRows(
          answer,
          selectionsByAnswer.get(answer.id) ?? [],
          questionById,
          variantById,
        ),
      ),
    },
  }
}

/**
 * PostgreSQL is the durability, concurrency, and audit boundary. Domain
 * decisions stay in the tested in-memory aggregate, instantiated from one
 * repeatable-read snapshot or inside one advisory-locked serializable write.
 */
export const createDrizzleSurveyRepository = <
  Schema extends Record<string, unknown>,
>(
  database: NodePgDatabase<Schema>,
  options: DrizzleSurveyRepositoryOptions<
    Parameters<Parameters<typeof database.transaction>[0]>[0]
  >,
): SurveyRepository => {
  type Transaction = Parameters<Parameters<typeof database.transaction>[0]>[0]
  type Executor = typeof database | Transaction
  const generateId = options.generateId ?? (() => crypto.randomUUID())

  const loadSeed = async (
    executor: Executor,
  ): Promise<SurveyRepositorySeed> => {
    // node-postgres transactions own one client, so their reads stay sequential.
    const settingsRows = await executor.select().from(surveySettings)
    const categoryRows = await executor
      .select()
      .from(surveyCategories)
      .orderBy(asc(surveyCategories.id))
    const surveyRows = await executor
      .select()
      .from(surveys)
      .orderBy(asc(surveys.id))
    const documentLinkRows = await executor
      .select()
      .from(surveyDocuments)
      .orderBy(asc(surveyDocuments.surveyId), asc(surveyDocuments.documentId))
    const attachmentRows = await executor
      .select()
      .from(surveyAttachments)
      .orderBy(
        asc(surveyAttachments.surveyId),
        asc(surveyAttachments.position),
        asc(surveyAttachments.id),
      )
    const questionRows = await executor
      .select()
      .from(surveyQuestions)
      .orderBy(
        asc(surveyQuestions.surveyId),
        asc(surveyQuestions.position),
        asc(surveyQuestions.id),
      )
    const variantRows = await executor
      .select()
      .from(surveyVariants)
      .orderBy(
        asc(surveyVariants.questionId),
        asc(surveyVariants.position),
        asc(surveyVariants.id),
      )
    const submissionRows = await executor
      .select()
      .from(surveySubmissions)
      .orderBy(
        asc(surveySubmissions.surveyId),
        asc(surveySubmissions.submittedAt),
        asc(surveySubmissions.id),
      )
    const answerRows = await executor
      .select()
      .from(surveyAnswers)
      .orderBy(
        asc(surveyAnswers.submissionId),
        asc(surveyAnswers.questionId),
        asc(surveyAnswers.id),
      )
    const answerVariantRows = await executor
      .select()
      .from(surveyAnswerVariants)
      .orderBy(
        asc(surveyAnswerVariants.answerId),
        asc(surveyAnswerVariants.variantId),
      )
    const commentRows = await executor
      .select()
      .from(surveyComments)
      .orderBy(
        asc(surveyComments.surveyId),
        asc(surveyComments.createdAt),
        asc(surveyComments.id),
      )
    const reactionRows = await executor
      .select()
      .from(surveyCommentReactions)
      .orderBy(
        asc(surveyCommentReactions.commentId),
        asc(surveyCommentReactions.actorId),
      )
    const objectRows = await executor
      .select()
      .from(storedObjects)
      .where(
        and(
          eq(storedObjects.municipalityId, options.municipalityId),
          eq(storedObjects.ownerFeature, 'survey'),
        ),
      )
      .orderBy(asc(storedObjects.id))
    const documentTypeRows = await executor
      .select()
      .from(documentTypes)
      .orderBy(asc(documentTypes.id))
    const documentRows = await executor
      .select()
      .from(documents)
      .orderBy(asc(documents.id))

    const settings = settingsRows[0]
    if (!settings || settingsRows.length !== 1) {
      throw new Error('Survey requires exactly one settings row.')
    }
    const typeById = new Map(documentTypeRows.map((row) => [row.id, row]))
    const objectById = new Map(objectRows.map((row) => [row.id, row]))
    const variantsByQuestion = groupRows(variantRows, (row) => row.questionId)
    const questionById = new Map(
      questionRows.map((row) => [
        row.id,
        questionFromRows(row, variantsByQuestion.get(row.id) ?? []),
      ]),
    )
    const variantById = new Map(
      [...questionById.values()].flatMap((question) =>
        question.type === 'text'
          ? []
          : question.variants.map((variant) => [variant.id, variant] as const),
      ),
    )
    const questionsBySurvey = groupRows(
      [...questionById.values()],
      (question) => question.surveyId,
    )
    const attachmentRowsBySurvey = groupRows(
      attachmentRows,
      (row) => row.surveyId,
    )
    const attachmentsBySurvey = new Map(
      [...attachmentRowsBySurvey].map(([surveyId, rows]) => [
        surveyId,
        rows.map((row) =>
          attachmentFromRows(row, objectById, options.objectDownloadUrl),
        ),
      ]),
    )
    const documentsBySurvey = groupRows(documentLinkRows, (row) => row.surveyId)
    const answersBySubmission = groupRows(answerRows, (row) => row.submissionId)
    const selectionsByAnswer = groupRows(
      answerVariantRows,
      (row) => row.answerId,
    )
    const commentById = new Map(commentRows.map((row) => [row.id, row]))

    const surveyRecords: SurveyRecord[] = surveyRows.map((row) => ({
      id: row.id,
      legacyId: row.legacyId,
      title: row.title,
      description: structuredClone(row.description),
      descriptionHtml: row.descriptionHtml,
      categoryId: row.categoryId,
      lifecycle: row.lifecycle,
      visibility: row.visibility,
      startsAt: row.startsAt?.toISOString() ?? null,
      endsAt: row.endsAt?.toISOString() ?? null,
      commentsEnabled: row.commentsEnabled,
      collectsDemographics: row.collectsDemographics,
      questions: questionsBySurvey.get(row.id) ?? [],
      attachments: attachmentsBySurvey.get(row.id) ?? [],
      relatedDocumentIds: (documentsBySurvey.get(row.id) ?? []).map(
        (link) => link.documentId,
      ),
      revision: row.revision,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      finishedAt: row.finishedAt?.toISOString() ?? null,
      archivedAt: row.archivedAt?.toISOString() ?? null,
      manualFinishReason: row.manualFinishReason,
    }))

    const submissions = submissionRows.map((row) =>
      submissionFromRows(
        row,
        answersBySubmission.get(row.id) ?? [],
        selectionsByAnswer,
        questionById,
        variantById,
      ),
    )
    const comments: SurveyCommentRecord[] = commentRows.map((row) => ({
      id: row.id,
      target: { kind: 'survey', surveyId: row.surveyId },
      parentId: row.parentId,
      actor: { id: row.actorId, displayName: row.actorDisplayName },
      message: row.message,
      moderation: row.moderation,
      revision: row.revision,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    }))
    const reactions: SurveyReactionRecord[] = reactionRows.map((row) => {
      const comment =
        commentById.get(row.commentId) ??
        missingReference(row.commentId, 'Reaction Comment')
      return {
        target: {
          kind: 'comment',
          surveyId: comment.surveyId,
          commentId: row.commentId,
        },
        actor: { id: row.actorId, displayName: row.actorDisplayName },
        reaction: row.reaction,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      }
    })

    return {
      municipalityId: options.municipalityId,
      about: settingsFromRow(settings),
      categories: categoryRows.map(categoryFromRow),
      surveys: surveyRecords,
      submissions,
      comments,
      reactions,
      documents: documentRows.map((row) => documentFromRows(row, typeById)),
      selectableDocumentIds: documentRows
        .filter((row) => row.state === 'published')
        .map((row) => row.id),
      publicDocumentIds: documentRows
        .filter((row) => row.state === 'published')
        .map((row) => row.id),
      storedObjects: objectRows.map((row) => ({
        id: row.id,
        municipalityId: options.municipalityId,
        ownerFeature: 'survey',
        originalName: row.originalName,
        mediaType: row.mediaType,
        sizeBytes: row.sizeBytes,
        downloadUrl: options.objectDownloadUrl(row.id, row.objectKey),
        state: row.state,
      })),
    }
  }

  const readRepository = async (): Promise<InMemorySurveyRepository> =>
    createInMemorySurveyRepository(
      await database.transaction((transaction) => loadSeed(transaction), {
        isolationLevel: 'repeatable read',
        accessMode: 'read only',
      }),
      options.generateId ? { generateId: options.generateId } : {},
    )

  const lockedRepository = async (
    transaction: Transaction,
  ): Promise<InMemorySurveyRepository> => {
    await transaction.execute(
      sql`select pg_advisory_xact_lock(hashtext('dosvit:survey-write'))`,
    )
    // The no-op row version is a serializable snapshot fence. A transaction
    // that waited for another writer must retry instead of reading the older
    // snapshot it acquired while entering the advisory-lock statement.
    await transaction
      .update(surveySettings)
      .set({ revision: sql`${surveySettings.revision}` })
      .where(eq(surveySettings.singleton, true))
    return createInMemorySurveyRepository(
      await loadSeed(transaction),
      options.generateId ? { generateId: options.generateId } : {},
    )
  }

  const persistAbout = async (
    transaction: Transaction,
    snapshot: SurveyRepositorySeed,
  ): Promise<void> => {
    const about = snapshot.about
    const values = {
      singleton: true,
      about: structuredClone(about.content),
      aboutHtml: about.contentHtml,
      revision: about.revision,
      createdAt: new Date(about.createdAt),
      updatedAt: new Date(about.updatedAt),
    }
    await transaction
      .insert(surveySettings)
      .values(values)
      .onConflictDoUpdate({
        target: surveySettings.singleton,
        set: {
          about: values.about,
          aboutHtml: values.aboutHtml,
          revision: values.revision,
          updatedAt: values.updatedAt,
        },
      })
  }

  const persistCategory = async (
    transaction: Transaction,
    category: SurveyCategory,
  ): Promise<void> => {
    const values = {
      ...category,
      createdAt: new Date(category.createdAt),
      updatedAt: new Date(category.updatedAt),
      archivedAt: category.archivedAt ? new Date(category.archivedAt) : null,
    }
    await transaction
      .insert(surveyCategories)
      .values(values)
      .onConflictDoUpdate({
        target: surveyCategories.id,
        set: {
          slug: values.slug,
          name: values.name,
          color: values.color,
          isActive: values.isActive,
          revision: values.revision,
          updatedAt: values.updatedAt,
          archivedAt: values.archivedAt,
        },
      })
  }

  const persistSurveyRoot = async (
    transaction: Transaction,
    survey: SurveyRecord,
  ): Promise<void> => {
    const values = {
      id: survey.id,
      legacyId: survey.legacyId,
      title: survey.title,
      description: structuredClone(survey.description),
      descriptionHtml: survey.descriptionHtml,
      categoryId: survey.categoryId,
      lifecycle: survey.lifecycle,
      visibility: survey.visibility,
      startsAt: survey.startsAt ? new Date(survey.startsAt) : null,
      endsAt: survey.endsAt ? new Date(survey.endsAt) : null,
      commentsEnabled: survey.commentsEnabled,
      collectsDemographics: survey.collectsDemographics,
      revision: survey.revision,
      createdAt: new Date(survey.createdAt),
      updatedAt: new Date(survey.updatedAt),
      finishedAt: survey.finishedAt ? new Date(survey.finishedAt) : null,
      archivedAt: survey.archivedAt ? new Date(survey.archivedAt) : null,
      manualFinishReason: survey.manualFinishReason,
    }
    await transaction
      .insert(surveys)
      .values(values)
      .onConflictDoUpdate({
        target: surveys.id,
        set: {
          legacyId: values.legacyId,
          title: values.title,
          description: values.description,
          descriptionHtml: values.descriptionHtml,
          categoryId: values.categoryId,
          lifecycle: values.lifecycle,
          visibility: values.visibility,
          startsAt: values.startsAt,
          endsAt: values.endsAt,
          commentsEnabled: values.commentsEnabled,
          collectsDemographics: values.collectsDemographics,
          revision: values.revision,
          updatedAt: values.updatedAt,
          finishedAt: values.finishedAt,
          archivedAt: values.archivedAt,
          manualFinishReason: values.manualFinishReason,
        },
      })
  }

  type LifecycleIntentPersistence =
    | 'keep'
    | 'scheduled'
    | 'started-now'
    | 'finished-now'
    | 'clear'

  const persistLifecycleIntent = async (
    transaction: Transaction,
    surveyId: string,
    boundary: 'start' | 'finish',
    dueAt: Date,
    changedAt: Date,
  ): Promise<void> => {
    await transaction
      .insert(surveyLifecycleIntents)
      .values({
        surveyId,
        boundary,
        dueAt,
        processedAt: null,
        revision: 0,
        createdAt: changedAt,
        updatedAt: changedAt,
      })
      .onConflictDoUpdate({
        target: [
          surveyLifecycleIntents.surveyId,
          surveyLifecycleIntents.boundary,
        ],
        set: {
          dueAt,
          processedAt: null,
          revision: sql`${surveyLifecycleIntents.revision} + 1`,
          updatedAt: changedAt,
        },
      })
  }

  const persistLifecycleIntents = async (
    transaction: Transaction,
    survey: SurveyRecord,
    persistence: LifecycleIntentPersistence,
  ): Promise<void> => {
    if (persistence === 'keep') return
    if (persistence === 'clear') {
      await transaction
        .delete(surveyLifecycleIntents)
        .where(eq(surveyLifecycleIntents.surveyId, survey.id))
      return
    }

    const changedAt = new Date(survey.updatedAt)
    if (persistence === 'finished-now') {
      if (!survey.finishedAt) {
        throw new Error(`Finished Survey ${survey.id} has no finish time.`)
      }
      await transaction
        .delete(surveyLifecycleIntents)
        .where(
          and(
            eq(surveyLifecycleIntents.surveyId, survey.id),
            eq(surveyLifecycleIntents.boundary, 'start'),
          ),
        )
      await persistLifecycleIntent(
        transaction,
        survey.id,
        'finish',
        new Date(survey.finishedAt),
        changedAt,
      )
      return
    }

    if (!survey.startsAt || !survey.endsAt) {
      throw new Error(`Scheduled Survey ${survey.id} has no complete interval.`)
    }
    await persistLifecycleIntent(
      transaction,
      survey.id,
      'start',
      new Date(survey.startsAt),
      changedAt,
    )
    await persistLifecycleIntent(
      transaction,
      survey.id,
      'finish',
      new Date(survey.endsAt),
      changedAt,
    )
  }

  const persistSurveyAggregate = async (
    transaction: Transaction,
    survey: SurveyRecord,
  ): Promise<void> => {
    await persistSurveyRoot(transaction, survey)
    await transaction
      .delete(surveyDocuments)
      .where(eq(surveyDocuments.surveyId, survey.id))
    await transaction
      .delete(surveyQuestions)
      .where(eq(surveyQuestions.surveyId, survey.id))

    if (survey.relatedDocumentIds.length > 0) {
      await transaction.insert(surveyDocuments).values(
        survey.relatedDocumentIds.map((documentId) => ({
          surveyId: survey.id,
          documentId,
        })),
      )
    }
    await transaction.insert(surveyQuestions).values(
      survey.questions.map((question) => ({
        id: question.id,
        surveyId: survey.id,
        type: question.type,
        title: question.title,
        position: question.position,
        minimumSelections:
          question.type === 'multiple' ? question.minimumSelections : null,
        maximumSelections:
          question.type === 'multiple' ? question.maximumSelections : null,
        maximumLength: question.type === 'text' ? question.maximumLength : null,
      })),
    )
    const variants = survey.questions.flatMap((question) =>
      question.type === 'text'
        ? []
        : question.variants.map((variant) => ({
            id: variant.id,
            surveyId: survey.id,
            questionId: question.id,
            title: variant.title,
            position: variant.position,
          })),
    )
    if (variants.length > 0) {
      await transaction.insert(surveyVariants).values(variants)
    }
  }

  const persistAttachments = async (
    transaction: Transaction,
    survey: SurveyRecord,
  ): Promise<void> => {
    await persistSurveyRoot(transaction, survey)
    const existingRows = await transaction
      .select()
      .from(surveyAttachments)
      .where(eq(surveyAttachments.surveyId, survey.id))
    const existingById = new Map(existingRows.map((row) => [row.id, row]))
    await transaction
      .delete(surveyAttachments)
      .where(eq(surveyAttachments.surveyId, survey.id))
    if (survey.attachments.length === 0) return
    const changedAt = new Date(survey.updatedAt)
    await transaction.insert(surveyAttachments).values(
      survey.attachments.map((attachment) => {
        const existing = existingById.get(attachment.id)
        return {
          id: attachment.id,
          surveyId: survey.id,
          objectId: attachment.object.id,
          title: attachment.title,
          position: attachment.position,
          createdAt: existing?.createdAt ?? changedAt,
          updatedAt: existing?.updatedAt ?? changedAt,
        }
      }),
    )
  }

  const persistSubmission = async (
    transaction: Transaction,
    record: SurveySubmissionRecord,
  ): Promise<void> => {
    const { submission, actor } = record
    await transaction.insert(surveySubmissions).values({
      id: submission.id,
      surveyId: submission.surveyId,
      actorId: actor.id,
      actorDisplayName: actor.displayName,
      submittedAt: new Date(submission.submittedAt),
      ageBand: submission.demographics?.ageBand ?? null,
      gender: submission.demographics?.gender ?? null,
      consentVersion: submission.demographics?.consentVersion ?? null,
      demographicsCapturedAt: submission.demographics
        ? new Date(submission.demographics.capturedAt)
        : null,
    })
    await transaction.insert(surveyAnswers).values(
      submission.answers.map((answer) => ({
        id: answer.id,
        surveyId: submission.surveyId,
        submissionId: submission.id,
        questionId: answer.questionId,
        type: answer.type,
        text: answer.type === 'text' ? answer.text : null,
      })),
    )
    const selections = submission.answers.flatMap((answer) => {
      if (answer.type === 'text') return []
      const variants =
        answer.type === 'single' ? [answer.variant] : answer.variants
      return variants.map((variant) => ({
        answerId: answer.id,
        questionId: answer.questionId,
        variantId: variant.id,
      }))
    })
    if (selections.length > 0) {
      await transaction.insert(surveyAnswerVariants).values(selections)
    }
  }

  const persistComment = async (
    transaction: Transaction,
    comment: SurveyCommentRecord,
  ): Promise<void> => {
    const values = {
      id: comment.id,
      surveyId: comment.target.surveyId,
      parentId: comment.parentId,
      actorId: comment.actor.id,
      actorDisplayName: comment.actor.displayName,
      message: comment.message,
      moderation: comment.moderation,
      revision: comment.revision,
      createdAt: new Date(comment.createdAt),
      updatedAt: new Date(comment.updatedAt),
    }
    await transaction
      .insert(surveyComments)
      .values(values)
      .onConflictDoUpdate({
        target: surveyComments.id,
        set: {
          moderation: values.moderation,
          revision: values.revision,
          updatedAt: values.updatedAt,
        },
      })
  }

  const persistReaction = async (
    transaction: Transaction,
    reaction: SurveyReactionRecord,
  ): Promise<void> => {
    const values = {
      commentId: reaction.target.commentId,
      actorId: reaction.actor.id,
      actorDisplayName: reaction.actor.displayName,
      reaction: reaction.reaction,
      createdAt: new Date(reaction.createdAt),
      updatedAt: new Date(reaction.updatedAt),
    }
    await transaction
      .insert(surveyCommentReactions)
      .values(values)
      .onConflictDoUpdate({
        target: [
          surveyCommentReactions.commentId,
          surveyCommentReactions.actorId,
        ],
        set: {
          actorDisplayName: values.actorDisplayName,
          reaction: values.reaction,
          updatedAt: values.updatedAt,
        },
      })
  }

  const requireSurvey = (
    snapshot: SurveyRepositorySeed,
    id: string,
  ): SurveyRecord =>
    snapshot.surveys.find((survey) => survey.id === id) ??
    missingReference(id, 'persisted Survey snapshot')

  const requireSubmission = (
    snapshot: SurveyRepositorySeed,
    id: string,
  ): SurveySubmissionRecord =>
    snapshot.submissions?.find((record) => record.submission.id === id) ??
    missingReference(id, 'persisted Submission snapshot')

  const requireComment = (
    snapshot: SurveyRepositorySeed,
    id: string,
  ): SurveyCommentRecord =>
    snapshot.comments?.find((comment) => comment.id === id) ??
    missingReference(id, 'persisted Comment snapshot')

  const requireReaction = (
    snapshot: SurveyRepositorySeed,
    commentId: string,
    actorId: string,
  ): SurveyReactionRecord =>
    snapshot.reactions?.find(
      (reaction) =>
        reaction.target.commentId === commentId &&
        reaction.actor.id === actorId,
    ) ?? missingReference(commentId, 'persisted Reaction snapshot')

  const appendAudit = async (
    transaction: Transaction,
    repository: InMemorySurveyRepository,
  ): Promise<void> => {
    const events = repository.listAuditEvents()
    const event = events[0]
    if (!event || events.length !== 1) {
      throw new Error(
        'A saved Survey mutation must emit exactly one audit event.',
      )
    }
    await options.createAuditWriter(transaction).append(event)
  }

  /**
   * A transaction can begin waiting for the advisory lock with an older
   * serializable snapshot. Retrying serialization/deadlock/unique conflicts
   * lets the aggregate re-read the committed winner and return its typed
   * conflict instead of leaking a database race to the API boundary.
   */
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
    throw new Error('Survey transaction retry loop exited unexpectedly.')
  }

  const mutate = async <Result extends { readonly kind: string }>(
    operation: (repository: InMemorySurveyRepository) => Promise<Result>,
    persist: (
      transaction: Transaction,
      snapshot: SurveyRepositorySeed,
      result: Result,
    ) => Promise<void>,
  ): Promise<Result> =>
    serializableWrite(async (transaction) => {
      const repository = await lockedRepository(transaction)
      const result = await operation(repository)
      if (result.kind !== 'saved') return result
      await appendAudit(transaction, repository)
      await persist(transaction, repository.snapshot(), result)
      return result
    })

  const mutateSurvey = async (
    operation: (
      repository: InMemorySurveyRepository,
    ) => Promise<SurveySaveResult>,
    persistence: 'aggregate' | 'lifecycle' | 'attachments',
    lifecycleIntents: LifecycleIntentPersistence = 'keep',
  ): Promise<SurveySaveResult> =>
    mutate(operation, async (transaction, snapshot, result) => {
      if (result.kind !== 'saved') return
      const survey = requireSurvey(snapshot, result.survey.id)
      if (persistence === 'aggregate') {
        await persistSurveyAggregate(transaction, survey)
      } else if (persistence === 'attachments') {
        await persistAttachments(transaction, survey)
      } else {
        await persistSurveyRoot(transaction, survey)
      }
      await persistLifecycleIntents(transaction, survey, lifecycleIntents)
    })

  return {
    async getPublicAbout() {
      return (await readRepository()).getPublicAbout()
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
    async publicResults(id, now) {
      return (await readRepository()).publicResults(id, now)
    },
    async listPublicComments(input, actorId, now) {
      return (await readRepository()).listPublicComments(input, actorId, now)
    },
    async submissionState(surveyId, actorId, now) {
      return (await readRepository()).submissionState(surveyId, actorId, now)
    },
    async submit(input, mutation, now): Promise<SurveySubmissionSaveResult> {
      return mutate(
        (repository) => repository.submit(input, mutation, now),
        async (transaction, snapshot, result) => {
          if (result.kind !== 'saved') return
          await persistSubmission(
            transaction,
            requireSubmission(snapshot, result.submission.id),
          )
        },
      )
    },
    async memberResults(surveyId, actorId, now) {
      return (await readRepository()).memberResults(surveyId, actorId, now)
    },
    async createComment(
      input,
      mutation,
      now,
    ): Promise<SurveyCommentSaveResult> {
      return mutate(
        (repository) => repository.createComment(input, mutation, now),
        async (transaction, snapshot, result) => {
          if (result.kind !== 'saved') return
          const comment = requireComment(snapshot, result.comment.id)
          await persistComment(transaction, comment)
          if (!comment.parentId) return
          const parent = requireComment(snapshot, comment.parentId)
          if (parent.actor.id === comment.actor.id) return

          const occurredAt = new Date(comment.createdAt)
          await transaction
            .insert(surveyNotificationIntents)
            .values({
              id: generateId(),
              sourceKey: surveyReplyNotificationSourceKey({
                surveyId: comment.target.surveyId,
                commentId: comment.id,
                recipientActorId: parent.actor.id,
              }),
              kind: 'comment-reply',
              surveyId: comment.target.surveyId,
              commentId: comment.id,
              recipientActorId: parent.actor.id,
              revision: comment.revision,
              availableAt: occurredAt,
              processedAt: null,
              createdAt: occurredAt,
              updatedAt: occurredAt,
            })
            .onConflictDoNothing({
              target: surveyNotificationIntents.sourceKey,
            })
        },
      )
    },
    async setReaction(target, reaction, mutation, now) {
      return mutate(
        (repository) => repository.setReaction(target, reaction, mutation, now),
        async (transaction, snapshot, result) => {
          if (result.kind !== 'saved') return
          await persistReaction(
            transaction,
            requireReaction(snapshot, target.commentId, mutation.actor.id),
          )
        },
      )
    },
    async removeReaction(
      target,
      mutation,
      now,
    ): Promise<SurveyReactionSaveResult> {
      return mutate(
        (repository) => repository.removeReaction(target, mutation, now),
        async (transaction, _snapshot, result) => {
          if (result.kind !== 'saved') return
          await transaction
            .delete(surveyCommentReactions)
            .where(
              and(
                eq(surveyCommentReactions.commentId, target.commentId),
                eq(surveyCommentReactions.actorId, mutation.actor.id),
              ),
            )
        },
      )
    },
    async adminReferences() {
      return (await readRepository()).adminReferences()
    },
    async getAdminAbout() {
      return (await readRepository()).getAdminAbout()
    },
    async updateAbout(
      expectedRevision,
      input,
      mutation,
    ): Promise<SurveyAboutSaveResult> {
      return mutate(
        (repository) =>
          repository.updateAbout(expectedRevision, input, mutation),
        async (transaction, snapshot, result) => {
          if (result.kind === 'saved') await persistAbout(transaction, snapshot)
        },
      )
    },
    async listAdmin(input, now) {
      return (await readRepository()).listAdmin(input, now)
    },
    async findAdmin(id, now) {
      return (await readRepository()).findAdmin(id, now)
    },
    async createSurvey(input, mutation, now) {
      return mutateSurvey(
        (repository) => repository.createSurvey(input, mutation, now),
        'aggregate',
      )
    },
    async updateDraft(id, expectedRevision, input, mutation, now) {
      return mutateSurvey(
        (repository) =>
          repository.updateDraft(id, expectedRevision, input, mutation, now),
        'aggregate',
      )
    },
    async schedule(id, expectedRevision, startsAt, endsAt, mutation, now) {
      return mutateSurvey(
        (repository) =>
          repository.schedule(
            id,
            expectedRevision,
            startsAt,
            endsAt,
            mutation,
            now,
          ),
        'lifecycle',
        'scheduled',
      )
    },
    async startNow(id, expectedRevision, endsAt, mutation, now) {
      return mutateSurvey(
        (repository) =>
          repository.startNow(id, expectedRevision, endsAt, mutation, now),
        'lifecycle',
        'started-now',
      )
    },
    async changeVisibility(id, expectedRevision, visibility, mutation, now) {
      return mutateSurvey(
        (repository) =>
          repository.changeVisibility(
            id,
            expectedRevision,
            visibility,
            mutation,
            now,
          ),
        'lifecycle',
      )
    },
    async finishNow(id, expectedRevision, reason, mutation, now) {
      return mutateSurvey(
        (repository) =>
          repository.finishNow(id, expectedRevision, reason, mutation, now),
        'lifecycle',
        'finished-now',
      )
    },
    async archive(id, expectedRevision, reason, mutation, now) {
      return mutateSurvey(
        (repository) =>
          repository.archive(id, expectedRevision, reason, mutation, now),
        'lifecycle',
        'clear',
      )
    },
    async adminResults(id, now) {
      return (await readRepository()).adminResults(id, now)
    },
    async listAdminSubmissions(input) {
      return (await readRepository()).listAdminSubmissions(input)
    },
    async listAdminTextAnswers(input) {
      return (await readRepository()).listAdminTextAnswers(input)
    },
    async listAdminComments(input, now) {
      return (await readRepository()).listAdminComments(input, now)
    },
    async moderateComment(
      commentId,
      expectedRevision,
      moderation,
      mutation,
    ): Promise<SurveyAdminCommentSaveResult> {
      return mutate(
        (repository) =>
          repository.moderateComment(
            commentId,
            expectedRevision,
            moderation,
            mutation,
          ),
        async (transaction, snapshot, result) => {
          if (result.kind !== 'saved') return
          await persistComment(
            transaction,
            requireComment(snapshot, result.comment.id),
          )
        },
      )
    },
    async listAdminReactions(input) {
      return (await readRepository()).listAdminReactions(input)
    },
    async bindAttachment(
      surveyId,
      objectId,
      title,
      position,
      expectedRevision,
      mutation,
      now,
    ) {
      return mutateSurvey(
        (repository) =>
          repository.bindAttachment(
            surveyId,
            objectId,
            title,
            position,
            expectedRevision,
            mutation,
            now,
          ),
        'attachments',
      )
    },
    async unbindAttachment(
      surveyId,
      attachmentId,
      expectedRevision,
      mutation,
      now,
    ) {
      return mutateSurvey(
        (repository) =>
          repository.unbindAttachment(
            surveyId,
            attachmentId,
            expectedRevision,
            mutation,
            now,
          ),
        'attachments',
      )
    },
    async listCategories(includeInactive) {
      return (await readRepository()).listCategories(includeInactive)
    },
    async createCategory(input, mutation): Promise<SurveyCategorySaveResult> {
      return mutate(
        (repository) => repository.createCategory(input, mutation),
        async (transaction, _snapshot, result) => {
          if (result.kind === 'saved') {
            await persistCategory(transaction, result.category)
          }
        },
      )
    },
    async updateCategory(id, expectedRevision, input, mutation) {
      return mutate(
        (repository) =>
          repository.updateCategory(id, expectedRevision, input, mutation),
        async (transaction, _snapshot, result) => {
          if (result.kind === 'saved') {
            await persistCategory(transaction, result.category)
          }
        },
      )
    },
    async archiveCategory(id, expectedRevision, mutation) {
      return mutate(
        (repository) =>
          repository.archiveCategory(id, expectedRevision, mutation),
        async (transaction, _snapshot, result) => {
          if (result.kind === 'saved') {
            await persistCategory(transaction, result.category)
          }
        },
      )
    },
  }
}
