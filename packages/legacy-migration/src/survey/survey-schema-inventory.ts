import { checksumJson } from '../canonical-json'
import type { JsonValue } from '../migration-model'

export type SurveyTableEnvelope = {
  readonly columns: readonly string[]
  readonly nullable: readonly string[]
  readonly unique: readonly (readonly string[])[]
}

const entity = (
  columns: readonly string[],
  nullable: readonly string[] = [],
  unique: readonly (readonly string[])[] = [['id']],
): SurveyTableEnvelope => ({ columns, nullable, unique })

const relation = (): SurveyTableEnvelope => ({
  columns: ['A', 'B'],
  nullable: [],
  unique: [['A', 'B']],
})

/** Exact Prisma 1/MySQL envelope reviewed at Survey 0.1.1-beta.18. */
export const surveyServingTableEnvelopes = {
  About: entity(['id', 'createdAt', 'updatedAt']),
  AboutTranslation: entity(['id', 'lang', 'body', 'createdAt', 'updatedAt']),
  Category: entity(
    ['id', 'slug', 'color', 'display', 'createdAt', 'updatedAt'],
    ['display'],
    [['id'], ['slug']],
  ),
  CategoryTranslation: entity(['id', 'lang', 'name', 'createdAt', 'updatedAt']),
  Comment: entity(
    [
      'id',
      'user_temp',
      'display',
      'message',
      'totalLikesCount',
      'totalDislikesCount',
      'createdAt',
      'updatedAt',
    ],
    [
      'user_temp',
      'display',
      'message',
      'totalLikesCount',
      'totalDislikesCount',
    ],
  ),
  DocumentsDocument: entity(
    ['id', 'entityId', 'createdAt', 'updatedAt'],
    [],
    [['id'], ['entityId']],
  ),
  File: entity(
    [
      'id',
      'path',
      'filename',
      'mimetype',
      'encoding',
      'size',
      'createdAt',
      'updatedAt',
    ],
    ['size'],
  ),
  Like: entity(
    ['id', 'user_temp', 'type', 'createdAt', 'updatedAt'],
    ['user_temp'],
  ),
  Question: entity(
    ['id', 'type', 'title', 'createdAt', 'updatedAt'],
    ['type', 'title'],
  ),
  Response: entity(
    ['id', 'user_temp', 'text', 'createdAt', 'updatedAt'],
    ['user_temp', 'text'],
  ),
  Survey: entity(
    [
      'id',
      'status',
      'display',
      'title',
      'description',
      'surveyStart',
      'surveyStop',
      'withComment',
      'extraInfo',
      'totalCommentsCount',
      'totalLikesCount',
      'totalDislikesCount',
      'createdAt',
      'updatedAt',
    ],
    [
      'status',
      'display',
      'surveyStart',
      'surveyStop',
      'withComment',
      'extraInfo',
      'totalCommentsCount',
      'totalLikesCount',
      'totalDislikesCount',
    ],
  ),
  SurveyAttachment: entity(['id', 'createdAt', 'updatedAt']),
  Survey_documents_temp: entity(
    ['nodeId', 'position', 'value'],
    [],
    [['nodeId', 'position']],
  ),
  UsersUser: entity(
    ['id', 'entityId', 'createdAt', 'updatedAt'],
    [],
    [['id'], ['entityId']],
  ),
  Variant: entity(['id', 'title', 'createdAt', 'updatedAt'], ['title']),
  _AboutTranslation: relation(),
  _CategoryTranslation: relation(),
  _CommentToComment: relation(),
  _CommentToUsersUser: relation(),
  _DocumentsDocumentToSurvey: relation(),
  _FileToSurveyAttachment: relation(),
  _LikeComments: relation(),
  _LikeToUsersUser: relation(),
  _QuestionResponse: relation(),
  _QuestionSurvey: relation(),
  _ResponseToUsersUser: relation(),
  _SurveyCategory: relation(),
  _SurveyComments: relation(),
  _SurveyFiles: relation(),
  _SurveyLikes: relation(),
  _SurveyResponse: relation(),
  _VariantQuestion: relation(),
  _VariantResponse: relation(),
} as const satisfies Readonly<Record<string, SurveyTableEnvelope>>

export const surveyServingRelationOrientation = {
  'Survey_documents_temp.nodeId': 'Survey.id',
  '_AboutTranslation.A': 'About.id',
  '_AboutTranslation.B': 'AboutTranslation.id',
  '_CategoryTranslation.A': 'Category.id',
  '_CategoryTranslation.B': 'CategoryTranslation.id',
  '_CommentToComment.A': 'Comment.id',
  '_CommentToComment.B': 'Comment.id',
  '_CommentToUsersUser.A': 'Comment.id',
  '_CommentToUsersUser.B': 'UsersUser.entityId',
  '_DocumentsDocumentToSurvey.A': 'DocumentsDocument.entityId',
  '_DocumentsDocumentToSurvey.B': 'Survey.id',
  '_FileToSurveyAttachment.A': 'File.id',
  '_FileToSurveyAttachment.B': 'SurveyAttachment.id',
  '_LikeComments.A': 'Comment.id',
  '_LikeComments.B': 'Like.id',
  '_LikeToUsersUser.A': 'Like.id',
  '_LikeToUsersUser.B': 'UsersUser.entityId',
  '_QuestionResponse.A': 'Question.id',
  '_QuestionResponse.B': 'Response.id',
  '_QuestionSurvey.A': 'Question.id',
  '_QuestionSurvey.B': 'Survey.id',
  '_ResponseToUsersUser.A': 'Response.id',
  '_ResponseToUsersUser.B': 'UsersUser.entityId',
  '_SurveyCategory.A': 'Category.id',
  '_SurveyCategory.B': 'Survey.id',
  '_SurveyComments.A': 'Comment.id',
  '_SurveyComments.B': 'Survey.id',
  '_SurveyFiles.A': 'Survey.id',
  '_SurveyFiles.B': 'SurveyAttachment.id',
  '_SurveyLikes.A': 'Like.id',
  '_SurveyLikes.B': 'Survey.id',
  '_SurveyResponse.A': 'Response.id',
  '_SurveyResponse.B': 'Survey.id',
  '_VariantQuestion.A': 'Question.id',
  '_VariantQuestion.B': 'Variant.id',
  '_VariantResponse.A': 'Response.id',
  '_VariantResponse.B': 'Variant.id',
} as const

export const surveyServingSchemaInventory = {
  version: '0.1.1-beta.18',
  tables: surveyServingTableEnvelopes,
  enums: {
    DISPLAY_STATUS: ['ACTIVE', 'INACTIVE'],
    LikeType: ['LIKE', 'DISLIKE'],
    SurveyStatus: ['DRAFT', 'ACTIVE', 'FINISHED'],
    TypeQuestion: ['MULTIPLE', 'SINGLE', 'TEXT'],
  },
  relationOrientation: surveyServingRelationOrientation,
} as const

export const surveyServingSchemaFingerprint = checksumJson(
  surveyServingSchemaInventory as unknown as JsonValue,
)

export const surveyServingBusinessTables = Object.keys(
  surveyServingTableEnvelopes,
).sort()
