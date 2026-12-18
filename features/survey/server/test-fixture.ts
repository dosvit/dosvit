import type { DocumentReference } from '@dosvit/contracts/documents'
import type { TiptapDocument } from '@dosvit/contracts/rich-text'
import type {
  SurveyAttachment,
  SurveyCategory,
  SurveyQuestion,
  SurveySubmission,
} from '@dosvit/contracts/survey'
import { sanitizeRichText } from '@dosvit/rich-text'
import { deterministicTestObjectSha256 } from '@dosvit/stored-objects/test-fixture-content'

import type {
  SurveyCommentRecord,
  SurveyReactionRecord,
  SurveyRecord,
  SurveyRepositorySeed,
  SurveyStoredObjectSeed,
  SurveySubmissionRecord,
} from './repository'

type FixtureScenario = 'rich' | 'sparse' | 'disabled-retained'

type FixtureConfiguration = {
  readonly prefix: string
  readonly documentPrefix: string
  readonly token: string
  readonly featureEnabled: boolean
  readonly scenario: FixtureScenario
}

const fixtureConfiguration: Readonly<Record<string, FixtureConfiguration>> = {
  '00000000-0000-4000-8000-000000000001': {
    prefix: '84000000',
    documentPrefix: '61000000',
    token: 'hromada',
    featureEnabled: true,
    scenario: 'rich',
  },
  '00000000-0000-4000-8000-000000000101': {
    prefix: '85000000',
    documentPrefix: '62000000',
    token: 'veselka',
    featureEnabled: true,
    scenario: 'sparse',
  },
  '00000000-0000-4000-8000-000000000201': {
    prefix: '86000000',
    documentPrefix: '63000000',
    token: 'obrii',
    featureEnabled: false,
    scenario: 'disabled-retained',
  },
}

type RequiredSurveySeed = SurveyRepositorySeed & {
  readonly categories: readonly SurveyCategory[]
  readonly surveys: readonly SurveyRecord[]
  readonly submissions: readonly SurveySubmissionRecord[]
  readonly comments: readonly SurveyCommentRecord[]
  readonly reactions: readonly SurveyReactionRecord[]
  readonly documents: readonly DocumentReference[]
  readonly storedObjects: readonly SurveyTestStoredObject[]
}

export type SurveyTestStoredObject = SurveyStoredObjectSeed & {
  readonly objectKey: string
  readonly sha256: string
  readonly createdAt: string
  readonly readyAt: string
  readonly retiredAt: string | null
  readonly deletedAt: string | null
}

export type SurveyTestFixture = Omit<RequiredSurveySeed, 'storedObjects'> & {
  readonly storedObjects: readonly SurveyTestStoredObject[]
  readonly featureEnabled: boolean
  readonly scenario: FixtureScenario
  readonly ids: {
    readonly usedCategory: string
    readonly unusedCategory: string
    readonly activeSurvey: string
    readonly scheduledSurvey: string
    readonly finishedSurvey: string
    readonly draftSurvey: string
    readonly singleQuestion: string
    readonly multipleQuestion: string
    readonly textQuestion: string
    readonly singleFirstVariant: string
    readonly multipleFirstVariant: string
    readonly topLevelComment: string
    readonly replyComment: string
    readonly hiddenComment: string
    readonly firstActor: string
    readonly secondActor: string
    readonly readyObject: string
    readonly primaryDocument: string
  }
}

const fixtureId = (
  configuration: FixtureConfiguration,
  suffix: number,
): string =>
  `${configuration.prefix}-0000-4000-8000-${String(suffix).padStart(12, '0')}`

const documentId = (
  configuration: FixtureConfiguration,
  suffix: number,
): string =>
  `${configuration.documentPrefix}-0000-4000-8000-${String(suffix).padStart(12, '0')}`

const richText = (text: string): TiptapDocument => ({
  type: 'doc',
  content: [
    { type: 'paragraph', content: [{ type: 'text', text }] },
    {
      type: 'paragraph',
      content: [
        {
          type: 'text',
          text: 'Довідка до тестового опитування',
          marks: [
            {
              type: 'link',
              attrs: { href: 'https://survey.example.test/guide' },
            },
          ],
        },
      ],
    },
  ],
})

const category = (
  id: string,
  slug: string,
  name: string,
  color: string | null,
  timestamp: string,
): SurveyCategory => ({
  id,
  slug,
  name,
  color,
  isActive: true,
  revision: 0,
  createdAt: timestamp,
  updatedAt: timestamp,
  archivedAt: null,
})

const questionsFor = (
  surveyId: string,
  id: (suffix: number) => string,
): readonly [SurveyQuestion, SurveyQuestion, SurveyQuestion] => {
  const singleQuestionId = id(101)
  const multipleQuestionId = id(102)
  const textQuestionId = id(103)
  return [
    {
      id: singleQuestionId,
      surveyId,
      type: 'single',
      title: 'Який тестовий простір варто облаштувати першим?',
      position: 0,
      variants: [
        {
          id: id(111),
          questionId: singleQuestionId,
          title: 'Навчальний сад',
          position: 0,
        },
        {
          id: id(112),
          questionId: singleQuestionId,
          title: 'Майданчик для подій',
          position: 1,
        },
      ],
    },
    {
      id: multipleQuestionId,
      surveyId,
      type: 'multiple',
      title: 'Які елементи потрібні у вигаданому просторі?',
      position: 1,
      variants: [
        {
          id: id(121),
          questionId: multipleQuestionId,
          title: 'Лавки',
          position: 0,
        },
        {
          id: id(122),
          questionId: multipleQuestionId,
          title: 'Освітлення',
          position: 1,
        },
        {
          id: id(123),
          questionId: multipleQuestionId,
          title: 'Питна вода',
          position: 2,
        },
      ],
      minimumSelections: 1,
      maximumSelections: 2,
    },
    {
      id: textQuestionId,
      surveyId,
      type: 'text',
      title: 'Додайте коротку вигадану пропозицію',
      position: 2,
      maximumLength: 500,
    },
  ]
}

const compactQuestionsFor = (
  surveyId: string,
  id: (suffix: number) => string,
): readonly SurveyQuestion[] => {
  const questionId = id(151)
  return [
    {
      id: questionId,
      surveyId,
      type: 'single',
      title: 'Оберіть тестовий варіант',
      position: 0,
      variants: [
        {
          id: id(152),
          questionId,
          title: 'Варіант А',
          position: 0,
        },
        {
          id: id(153),
          questionId,
          title: 'Варіант Б',
          position: 1,
        },
      ],
    },
  ]
}

const makeSurvey = (input: {
  readonly id: string
  readonly token: string
  readonly title: string
  readonly categoryId: string
  readonly lifecycle: SurveyRecord['lifecycle']
  readonly visibility: SurveyRecord['visibility']
  readonly startsAt: string | null
  readonly endsAt: string | null
  readonly commentsEnabled: boolean
  readonly collectsDemographics: boolean
  readonly questions: readonly SurveyQuestion[]
  readonly attachments?: readonly SurveyAttachment[]
  readonly relatedDocumentIds?: readonly string[]
  readonly timestamp: string
}): SurveyRecord => {
  const description = sanitizeRichText(
    richText(`Повністю вигаданий опис опитування «${input.title}».`),
  )
  return {
    id: input.id,
    legacyId: `legacy-survey-${input.token}-${input.id.slice(-3)}`,
    title: input.title,
    description: description.document,
    descriptionHtml: description.html,
    categoryId: input.categoryId,
    lifecycle: input.lifecycle,
    visibility: input.visibility,
    startsAt: input.startsAt,
    endsAt: input.endsAt,
    commentsEnabled: input.commentsEnabled,
    collectsDemographics: input.collectsDemographics,
    questions: input.questions,
    attachments: input.attachments ?? [],
    relatedDocumentIds: input.relatedDocumentIds ?? [],
    revision: 0,
    createdAt: input.timestamp,
    updatedAt: input.timestamp,
    finishedAt: null,
    archivedAt: null,
    manualFinishReason: null,
  }
}

const submissionFor = (input: {
  readonly id: (suffix: number) => string
  readonly suffix: number
  readonly survey: SurveyRecord
  readonly actorId: string
  readonly displayName: string
  readonly submittedAt: string
  readonly ageBand: NonNullable<SurveySubmission['demographics']>['ageBand']
  readonly gender: NonNullable<SurveySubmission['demographics']>['gender']
}): SurveySubmissionRecord => {
  const [single, multiple, text] = input.survey.questions
  if (
    single?.type !== 'single' ||
    multiple?.type !== 'multiple' ||
    text?.type !== 'text'
  ) {
    throw new Error('Rich Survey fixture questionnaire is incomplete.')
  }
  const firstSingle = single.variants[0]
  const firstMultiple = multiple.variants[0]
  const secondMultiple = multiple.variants[1]
  if (!firstSingle || !firstMultiple || !secondMultiple) {
    throw new Error('Rich Survey fixture variants are incomplete.')
  }
  return {
    actor: { id: input.actorId, displayName: input.displayName },
    submission: {
      id: input.id(input.suffix),
      surveyId: input.survey.id,
      submittedAt: input.submittedAt,
      demographics: {
        ageBand: input.ageBand,
        gender: input.gender,
        consentVersion: 'test-consent-v1',
        capturedAt: input.submittedAt,
      },
      answers: [
        {
          id: input.id(input.suffix + 100),
          type: 'single',
          questionId: single.id,
          variant: firstSingle,
        },
        {
          id: input.id(input.suffix + 200),
          type: 'multiple',
          questionId: multiple.id,
          variants: [firstMultiple, secondMultiple],
        },
        {
          id: input.id(input.suffix + 300),
          type: 'text',
          questionId: text.id,
          text: `Повністю вигадана відповідь №${input.suffix}.`,
        },
      ],
    },
  }
}

export const createSurveyTestFixture = (
  municipalityId: string,
  municipalityName: string,
  seededAt: Date,
): SurveyTestFixture => {
  const configuration = fixtureConfiguration[municipalityId]
  if (!configuration) {
    throw new Error(`No Survey test fixture is defined for ${municipalityId}.`)
  }
  const id = (suffix: number) => fixtureId(configuration, suffix)
  const timestamp = seededAt.toISOString()
  const usedCategory = category(
    id(1),
    `miskyi-prostir-${configuration.token}`,
    `Міський простір · ${municipalityName}`,
    '#2374ab',
    timestamp,
  )
  const unusedCategory = category(
    id(2),
    `molod-${configuration.token}`,
    `Молодіжні ініціативи · ${municipalityName}`,
    '#e07a5f',
    timestamp,
  )
  const primaryDocumentId = documentId(configuration, 101)
  const document: DocumentReference = {
    id: primaryDocumentId,
    number: 'ТЕСТ-12/2026',
    title: `Тестове рішення про опитування · ${municipalityName}`,
    type: {
      id: documentId(configuration, 1),
      title: 'Рішення',
      color: '#2374ab',
      sortOrder: 10,
      isActive: true,
    },
    publicationDate: '2026-01-15',
    publicPath: `/documents/${primaryDocumentId}`,
  }
  const storedObject = (
    objectId: string,
    originalName: string,
    downloadName: string,
  ): SurveyTestStoredObject => {
    const identity = {
      objectId,
      ownerFeature: 'survey',
      originalName,
      mediaType: 'application/pdf',
      sizeBytes: 4_096,
    } as const
    return {
      id: objectId,
      municipalityId,
      ownerFeature: identity.ownerFeature,
      objectKey: `originals/${municipalityId}/survey/${objectId}.pdf`,
      originalName: identity.originalName,
      mediaType: identity.mediaType,
      sizeBytes: identity.sizeBytes,
      sha256: deterministicTestObjectSha256(identity),
      downloadUrl: `https://objects.example.test/${configuration.token}/${downloadName}`,
      state: 'ready',
      createdAt: timestamp,
      readyAt: timestamp,
      retiredAt: null,
      deletedAt: null,
    }
  }
  const attachedObject = storedObject(
    id(29),
    `test-survey-${configuration.token}.pdf`,
    'survey.pdf',
  )
  const attachment: SurveyAttachment = {
    id: id(31),
    object: {
      id: attachedObject.id,
      originalName: attachedObject.originalName,
      mediaType: attachedObject.mediaType,
      sizeBytes: attachedObject.sizeBytes,
      downloadUrl: attachedObject.downloadUrl,
    },
    title: 'Тестовий додаток',
    position: 0,
  }
  const readyObject = storedObject(
    id(30),
    `test-survey-extra-${configuration.token}.pdf`,
    'survey-extra.pdf',
  )

  const activeSurveyId = id(10)
  const finishedSurveyId = id(20)
  const draftSurveyId = id(30_000)
  const scheduledSurveyId = id(40_000)
  const richQuestions = questionsFor(activeSurveyId, id)
  const finishedQuestions = questionsFor(finishedSurveyId, (suffix) =>
    id(suffix + 1_000),
  )
  const draftQuestions = compactQuestionsFor(draftSurveyId, (suffix) =>
    id(suffix + 2_000),
  )
  const activeSurvey = makeSurvey({
    id: activeSurveyId,
    token: configuration.token,
    title: `Майбутнє вигаданої площі · ${municipalityName}`,
    categoryId: usedCategory.id,
    lifecycle: 'scheduled',
    visibility: 'public',
    startsAt: '2026-08-01T09:00:00.000Z',
    endsAt: '2026-09-30T18:00:00.000Z',
    commentsEnabled: true,
    collectsDemographics: true,
    questions: richQuestions,
    attachments: [attachment],
    relatedDocumentIds: [primaryDocumentId],
    timestamp,
  })
  const finishedSurvey = makeSurvey({
    id: finishedSurveyId,
    token: configuration.token,
    title: `Тестове озеленення набережної · ${municipalityName}`,
    categoryId: usedCategory.id,
    lifecycle: 'finished',
    visibility: 'public',
    startsAt: '2026-02-01T09:00:00.000Z',
    endsAt: '2026-03-01T18:00:00.000Z',
    commentsEnabled: true,
    collectsDemographics: true,
    questions: finishedQuestions,
    relatedDocumentIds: [primaryDocumentId],
    timestamp,
  })
  const draftSurvey = makeSurvey({
    id: draftSurveyId,
    token: configuration.token,
    title: `Чернетка тестового опитування · ${municipalityName}`,
    categoryId: usedCategory.id,
    lifecycle: 'draft',
    visibility: 'hidden',
    startsAt: null,
    endsAt: null,
    commentsEnabled: false,
    collectsDemographics: false,
    questions: draftQuestions,
    timestamp,
  })
  const scheduledSurvey = makeSurvey({
    id: scheduledSurveyId,
    token: configuration.token,
    title: `Майбутнє тестове опитування · ${municipalityName}`,
    categoryId: usedCategory.id,
    lifecycle: 'scheduled',
    visibility: 'public',
    startsAt: '2026-10-01T09:00:00.000Z',
    endsAt: '2026-11-01T18:00:00.000Z',
    commentsEnabled: true,
    collectsDemographics: false,
    questions: compactQuestionsFor(scheduledSurveyId, (suffix) =>
      id(suffix + 3_000),
    ),
    timestamp,
  })

  const firstActor = id(901)
  const secondActor = id(902)
  const richActors = [firstActor, secondActor, id(903), id(904), id(905)]
  const ages = [
    '19_TO_25',
    '26_TO_40',
    '26_TO_40',
    '41_TO_60',
    'UNDISCLOSED',
  ] as const
  const genders = ['FEMALE', 'MALE', 'OTHER', 'FEMALE', 'UNDISCLOSED'] as const
  const activeSubmission = submissionFor({
    id,
    suffix: 451,
    survey: activeSurvey,
    actorId: firstActor,
    displayName: 'Вигадана активна учасниця',
    submittedAt: '2026-08-10T10:00:00.000Z',
    ageBand: '26_TO_40',
    gender: 'UNDISCLOSED',
  })
  const submissions: SurveySubmissionRecord[] =
    configuration.scenario === 'rich'
      ? [
          activeSubmission,
          ...richActors.map((actorId, index) =>
            submissionFor({
              id,
              suffix: 501 + index,
              survey: finishedSurvey,
              actorId,
              displayName: `Вигаданий учасник ${index + 1}`,
              submittedAt: `2026-02-${String(10 + index).padStart(2, '0')}T10:00:00.000Z`,
              ageBand: ages[index] ?? 'UNDISCLOSED',
              gender: genders[index] ?? 'UNDISCLOSED',
            }),
          ),
        ]
      : configuration.scenario === 'disabled-retained'
        ? [
            submissionFor({
              id,
              suffix: 551,
              survey: finishedSurvey,
              actorId: firstActor,
              displayName: 'Вигаданий збережений учасник',
              submittedAt: '2026-02-10T10:00:00.000Z',
              ageBand: '26_TO_40',
              gender: 'UNDISCLOSED',
            }),
          ]
        : []

  const topLevelComment = id(701)
  const replyComment = id(702)
  const hiddenComment = id(703)
  const comments: SurveyCommentRecord[] =
    configuration.scenario === 'rich'
      ? [
          {
            id: topLevelComment,
            target: { kind: 'survey', surveyId: activeSurvey.id },
            parentId: null,
            actor: {
              id: firstActor,
              displayName: 'Вигадана учасниця громади',
            },
            message: 'Повністю вигаданий коментар до тестового опитування.',
            moderation: 'visible',
            revision: 0,
            createdAt: '2026-08-05T09:00:00.000Z',
            updatedAt: '2026-08-05T09:00:00.000Z',
          },
          {
            id: replyComment,
            target: { kind: 'survey', surveyId: activeSurvey.id },
            parentId: topLevelComment,
            actor: {
              id: secondActor,
              displayName: 'Вигаданий учасник громади',
            },
            message: 'Вигадана відповідь першого рівня.',
            moderation: 'visible',
            revision: 0,
            createdAt: '2026-08-05T10:00:00.000Z',
            updatedAt: '2026-08-05T10:00:00.000Z',
          },
          {
            id: hiddenComment,
            target: { kind: 'survey', surveyId: activeSurvey.id },
            parentId: null,
            actor: { id: id(906), displayName: 'Вигаданий автор модерації' },
            message: 'Прихований тестовий коментар.',
            moderation: 'hidden',
            revision: 1,
            createdAt: '2026-08-06T10:00:00.000Z',
            updatedAt: '2026-08-06T11:00:00.000Z',
          },
        ]
      : []
  const reactions: SurveyReactionRecord[] =
    configuration.scenario === 'rich'
      ? [
          {
            target: {
              kind: 'comment',
              surveyId: activeSurvey.id,
              commentId: topLevelComment,
            },
            actor: {
              id: secondActor,
              displayName: 'Вигаданий учасник громади',
            },
            reaction: 'like',
            createdAt: '2026-08-05T11:00:00.000Z',
            updatedAt: '2026-08-05T11:00:00.000Z',
          },
        ]
      : []

  const surveys: SurveyRecord[] =
    configuration.scenario === 'sparse'
      ? [
          {
            ...activeSurvey,
            questions: compactQuestionsFor(activeSurvey.id, id),
            attachments: [],
            commentsEnabled: false,
            collectsDemographics: false,
            relatedDocumentIds: [],
          },
          scheduledSurvey,
        ]
      : configuration.scenario === 'disabled-retained'
        ? [finishedSurvey]
        : [activeSurvey, finishedSurvey, draftSurvey]
  const about = sanitizeRichText(
    richText(`Тестові опитування громади «${municipalityName}».`),
  )

  return {
    municipalityId,
    featureEnabled: configuration.featureEnabled,
    scenario: configuration.scenario,
    about: {
      content: about.document,
      contentHtml: about.html,
      revision: 0,
      createdAt: timestamp,
      updatedAt: timestamp,
    },
    categories:
      configuration.scenario === 'sparse'
        ? [usedCategory]
        : [usedCategory, unusedCategory],
    surveys,
    submissions,
    comments,
    reactions,
    documents: configuration.scenario === 'sparse' ? [] : [document],
    storedObjects:
      configuration.scenario === 'rich' ? [attachedObject, readyObject] : [],
    ids: {
      usedCategory: usedCategory.id,
      unusedCategory: unusedCategory.id,
      activeSurvey: activeSurvey.id,
      scheduledSurvey: scheduledSurvey.id,
      finishedSurvey: finishedSurvey.id,
      draftSurvey: draftSurvey.id,
      singleQuestion: richQuestions[0].id,
      multipleQuestion: richQuestions[1].id,
      textQuestion: richQuestions[2].id,
      singleFirstVariant: id(111),
      multipleFirstVariant: id(121),
      topLevelComment,
      replyComment,
      hiddenComment,
      firstActor,
      secondActor,
      readyObject: readyObject.id,
      primaryDocument: primaryDocumentId,
    },
  }
}
