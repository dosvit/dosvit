import type { SurveyTestFixture } from '@dosvit/survey/server/test-fixture'

import { assertCanonicalRows } from './seed-verification'
import type {
  storedObjects,
  surveyAnswers,
  surveyAnswerVariants,
  surveyAttachments,
  surveyCategories,
  surveyCommentReactions,
  surveyComments,
  surveyDocuments,
  surveyLifecycleIntents,
  surveyQuestions,
  surveySettings,
  surveySubmissions,
  surveys,
  surveyVariants,
} from './tenant/schema'

type SelectRow<Table extends { readonly $inferSelect: unknown }> =
  Table['$inferSelect']

export type SurveySeedRows = {
  readonly settings: readonly SelectRow<typeof surveySettings>[]
  readonly categories: readonly SelectRow<typeof surveyCategories>[]
  readonly surveys: readonly SelectRow<typeof surveys>[]
  readonly lifecycleIntents: readonly SelectRow<typeof surveyLifecycleIntents>[]
  readonly documents: readonly SelectRow<typeof surveyDocuments>[]
  readonly attachments: readonly SelectRow<typeof surveyAttachments>[]
  readonly questions: readonly SelectRow<typeof surveyQuestions>[]
  readonly variants: readonly SelectRow<typeof surveyVariants>[]
  readonly submissions: readonly SelectRow<typeof surveySubmissions>[]
  readonly answers: readonly SelectRow<typeof surveyAnswers>[]
  readonly answerVariants: readonly SelectRow<typeof surveyAnswerVariants>[]
  readonly comments: readonly SelectRow<typeof surveyComments>[]
  readonly reactions: readonly SelectRow<typeof surveyCommentReactions>[]
  readonly objects: readonly SelectRow<typeof storedObjects>[]
}

const assertRowsMatch = (
  table: string,
  actual: readonly Readonly<Record<string, unknown>>[],
  expected: readonly Readonly<Record<string, unknown>>[],
): void => assertCanonicalRows('Survey', table, actual, expected)

export const assertSurveySeed = (input: {
  readonly fixture: SurveyTestFixture
  readonly rows: SurveySeedRows
}): void => {
  const { fixture, rows } = input

  assertRowsMatch('settings', rows.settings, [
    {
      singleton: true,
      about: fixture.about.content,
      aboutHtml: fixture.about.contentHtml,
      revision: fixture.about.revision,
      createdAt: fixture.about.createdAt,
      updatedAt: fixture.about.updatedAt,
    },
  ])
  assertRowsMatch('categories', rows.categories, fixture.categories)
  assertRowsMatch(
    'surveys',
    rows.surveys,
    fixture.surveys.map((survey) => ({
      id: survey.id,
      legacyId: survey.legacyId,
      title: survey.title,
      description: survey.description,
      descriptionHtml: survey.descriptionHtml,
      categoryId: survey.categoryId,
      lifecycle: survey.lifecycle,
      visibility: survey.visibility,
      startsAt: survey.startsAt,
      endsAt: survey.endsAt,
      commentsEnabled: survey.commentsEnabled,
      collectsDemographics: survey.collectsDemographics,
      revision: survey.revision,
      createdAt: survey.createdAt,
      updatedAt: survey.updatedAt,
      finishedAt: survey.finishedAt,
      archivedAt: survey.archivedAt,
      manualFinishReason: survey.manualFinishReason,
    })),
  )
  assertRowsMatch(
    'lifecycle intents',
    rows.lifecycleIntents,
    fixture.surveys.flatMap((survey) =>
      (survey.lifecycle === 'scheduled' || survey.lifecycle === 'active') &&
      survey.startsAt !== null &&
      survey.endsAt !== null
        ? [
            {
              surveyId: survey.id,
              boundary: 'start',
              dueAt: survey.startsAt,
              processedAt: null,
              revision: 0,
              createdAt: survey.updatedAt,
              updatedAt: survey.updatedAt,
            },
            {
              surveyId: survey.id,
              boundary: 'finish',
              dueAt: survey.endsAt,
              processedAt: null,
              revision: 0,
              createdAt: survey.updatedAt,
              updatedAt: survey.updatedAt,
            },
          ]
        : [],
    ),
  )
  assertRowsMatch(
    'documents',
    rows.documents,
    fixture.surveys.flatMap((survey) =>
      survey.relatedDocumentIds.map((documentId) => ({
        surveyId: survey.id,
        documentId,
      })),
    ),
  )
  assertRowsMatch(
    'attachments',
    rows.attachments,
    fixture.surveys.flatMap((survey) =>
      survey.attachments.map((attachment) => ({
        id: attachment.id,
        surveyId: survey.id,
        objectId: attachment.object.id,
        title: attachment.title,
        position: attachment.position,
        createdAt: survey.createdAt,
        updatedAt: survey.updatedAt,
      })),
    ),
  )
  assertRowsMatch(
    'questions',
    rows.questions,
    fixture.surveys.flatMap((survey) =>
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
    ),
  )
  assertRowsMatch(
    'variants',
    rows.variants,
    fixture.surveys.flatMap((survey) =>
      survey.questions.flatMap((question) =>
        question.type === 'text'
          ? []
          : question.variants.map((variant) => ({
              id: variant.id,
              surveyId: survey.id,
              questionId: question.id,
              title: variant.title,
              position: variant.position,
            })),
      ),
    ),
  )
  assertRowsMatch(
    'submissions',
    rows.submissions,
    fixture.submissions.map(({ actor, submission }) => ({
      id: submission.id,
      surveyId: submission.surveyId,
      actorId: actor.id,
      actorDisplayName: actor.displayName,
      submittedAt: submission.submittedAt,
      ageBand: submission.demographics?.ageBand ?? null,
      gender: submission.demographics?.gender ?? null,
      consentVersion: submission.demographics?.consentVersion ?? null,
      demographicsCapturedAt: submission.demographics?.capturedAt ?? null,
    })),
  )
  assertRowsMatch(
    'answers',
    rows.answers,
    fixture.submissions.flatMap(({ submission }) =>
      submission.answers.map((answer) => ({
        id: answer.id,
        surveyId: submission.surveyId,
        submissionId: submission.id,
        questionId: answer.questionId,
        type: answer.type,
        text: answer.type === 'text' ? answer.text : null,
      })),
    ),
  )
  assertRowsMatch(
    'answer variants',
    rows.answerVariants,
    fixture.submissions.flatMap(({ submission }) =>
      submission.answers.flatMap((answer) => {
        if (answer.type === 'text') {
          return []
        }
        const variants =
          answer.type === 'single' ? [answer.variant] : answer.variants
        return variants.map((variant) => ({
          answerId: answer.id,
          questionId: answer.questionId,
          variantId: variant.id,
        }))
      }),
    ),
  )
  assertRowsMatch(
    'comments',
    rows.comments,
    fixture.comments.map((comment) => ({
      id: comment.id,
      surveyId: comment.target.surveyId,
      parentId: comment.parentId,
      actorId: comment.actor.id,
      actorDisplayName: comment.actor.displayName,
      message: comment.message,
      moderation: comment.moderation,
      revision: comment.revision,
      createdAt: comment.createdAt,
      updatedAt: comment.updatedAt,
    })),
  )
  assertRowsMatch(
    'reactions',
    rows.reactions,
    fixture.reactions.map((reaction) => ({
      commentId: reaction.target.commentId,
      actorId: reaction.actor.id,
      actorDisplayName: reaction.actor.displayName,
      reaction: reaction.reaction,
      createdAt: reaction.createdAt,
      updatedAt: reaction.updatedAt,
    })),
  )
  assertRowsMatch(
    'stored objects',
    rows.objects,
    fixture.storedObjects.map((object) => ({
      id: object.id,
      municipalityId: object.municipalityId,
      ownerFeature: object.ownerFeature,
      objectKey: object.objectKey,
      originalName: object.originalName,
      mediaType: object.mediaType,
      sizeBytes: object.sizeBytes,
      sha256: object.sha256,
      state: object.state,
      createdAt: object.createdAt,
      readyAt: object.readyAt,
      retiredAt: object.retiredAt,
      deletedAt: object.deletedAt,
    })),
  )
}
