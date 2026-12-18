import { createHash } from 'node:crypto'

import { checksumJson } from '../canonical-json'
import type { JsonValue, LegacyRecordIdentity } from '../migration-model'
import type { SurveyTransformDecisions } from './survey-decisions'
import type {
  SurveyIssue,
  SurveyMigrationValue,
  SurveyPlan,
  SurveyPlanRecord,
} from './survey-model'
import { convertSurveyRichText } from './survey-rich-text'
import {
  canonicalSurveyInstant,
  createSurveySourceCounts,
  type SurveyMysqlDateTime,
  type SurveySourceRecords,
  surveyMysqlTimestampIsAmbiguous,
  type VerifiedSurveySourceExport,
} from './survey-source'
import { selectSurveySourceAdapter } from './survey-version'

type TargetIdFor = (identity: LegacyRecordIdentity) => string

const identity = (
  entityType: string,
  legacyId: string,
): LegacyRecordIdentity => ({
  entityType,
  legacyId,
})

const sha256 = (value: string): string =>
  createHash('sha256').update(value).digest('hex')

const utf8Bytes = (value: string): number => Buffer.byteLength(value, 'utf8')

const issueSort = (left: SurveyIssue, right: SurveyIssue): number =>
  `${left.severity}:${left.entityType}:${left.legacyId}:${left.path}:${left.code}`.localeCompare(
    `${right.severity}:${right.entityType}:${right.legacyId}:${right.path}:${right.code}`,
  )

const one = <Value>(values: readonly Value[]): Value | null =>
  values.length === 1 ? (values[0] ?? null) : null

const equalSet = (left: readonly string[], right: readonly string[]): boolean =>
  left.length === right.length &&
  new Set(left).size === left.length &&
  new Set(right).size === right.length &&
  [...left].sort().every((value, index) => value === [...right].sort()[index])

const group = <Value, Key extends string>(
  values: readonly Value[],
  keyFor: (value: Value) => Key,
): Map<Key, Value[]> => {
  const result = new Map<Key, Value[]>()
  for (const value of values) {
    const key = keyFor(value)
    const existing = result.get(key)
    if (existing) existing.push(value)
    else result.set(key, [value])
  }
  return result
}

const sourceEntityMaps = (records: SurveySourceRecords) => ({
  about: new Map(records.about.map((row) => [row.id, row])),
  aboutTranslations: new Map(
    records.aboutTranslations.map((row) => [row.id, row]),
  ),
  categories: new Map(records.categories.map((row) => [row.id, row])),
  categoryTranslations: new Map(
    records.categoryTranslations.map((row) => [row.id, row]),
  ),
  comments: new Map(records.comments.map((row) => [row.id, row])),
  documentMirrors: new Map(
    records.documentMirrors.map((row) => [row.entityId, row]),
  ),
  files: new Map(records.files.map((row) => [row.id, row])),
  likes: new Map(records.likes.map((row) => [row.id, row])),
  questions: new Map(records.questions.map((row) => [row.id, row])),
  responses: new Map(records.responses.map((row) => [row.id, row])),
  surveys: new Map(records.surveys.map((row) => [row.id, row])),
  attachments: new Map(records.surveyAttachments.map((row) => [row.id, row])),
  users: new Map(records.users.map((row) => [row.entityId, row])),
  variants: new Map(records.variants.map((row) => [row.id, row])),
})

const relationEvidence = (
  table: string,
  a: string,
  b: string,
): SurveyPlanRecord => ({
  identity: identity(`SurveyRelation:${table}`, JSON.stringify([a, b])),
  value: {
    kind: 'survey-mapping-evidence',
    sourceEntityType: table,
    sourceLegacyId: JSON.stringify([a, b]),
    disposition: 'relation-validated-and-represented-by-target-ownership',
  },
})

export const buildSurveyPlan = (input: {
  readonly source: VerifiedSurveySourceExport
  readonly decisions: SurveyTransformDecisions
  readonly targetIdFor: TargetIdFor
}): SurveyPlan => {
  const source = input.source.source
  const records = source.records
  const maps = sourceEntityMaps(records)
  const issues: SurveyIssue[] = []
  const planRecords: SurveyPlanRecord[] = []
  const recordKeys = new Set<string>()
  const used = {
    translations: new Set<string>(),
    actors: new Set<string>(),
    documents: new Set<string>(),
    categoryStates: new Set<string>(),
    questionOrders: new Set<string>(),
    variantOrders: new Set<string>(),
    attachmentOrders: new Set<string>(),
    lifecycle: new Set<string>(),
    demographics: new Set<string>(),
    richText: new Set<string>(),
    values: new Set<string>(),
    timestamps: new Set<string>(),
  }

  const addIssue = (value: SurveyIssue): void => {
    issues.push(value)
  }
  const addRecord = (record: SurveyPlanRecord): void => {
    const key = `${record.identity.entityType}\u001f${record.identity.legacyId}`
    if (recordKeys.has(key)) {
      addIssue({
        severity: 'blocker',
        code: 'duplicate-source-identity',
        entityType: record.identity.entityType,
        legacyId: record.identity.legacyId,
        path: 'identity',
        message: 'Two Survey target records use the same source identity',
      })
      return
    }
    recordKeys.add(key)
    planRecords.push(record)
  }

  const replacement = (
    kind: SurveyTransformDecisions['valueReplacements'][number]['kind'],
    legacyId: string,
    sourceValue: string,
  ): string => {
    const key = `${kind}:${legacyId}`
    const selected = input.decisions.valueReplacements.find(
      (value) => value.kind === kind && value.legacyId === legacyId,
    )
    if (!selected) return sourceValue
    used.values.add(key)
    if (selected.sourceSha256 !== sha256(sourceValue)) {
      addIssue({
        severity: 'blocker',
        code: 'decision-conflict',
        entityType: 'Decision',
        legacyId: key,
        path: 'sourceSha256',
        message: 'Survey value replacement is bound to different source bytes',
      })
      return sourceValue
    }
    return selected.targetValue
  }

  const instant = (
    value: SurveyMysqlDateTime,
    entityType: string,
    legacyId: string,
    path: string,
  ): string => {
    const approval = input.decisions.ambiguousTimestampApprovals.find(
      (candidate) => candidate.path === path,
    )
    if (
      surveyMysqlTimestampIsAmbiguous(value, source.manifest.sourceTimezone)
    ) {
      if (!approval) {
        addIssue({
          severity: 'blocker',
          code: 'ambiguous-timestamp',
          entityType,
          legacyId,
          path,
          message:
            'Ambiguous local MySQL timestamp has no reviewed UTC approval',
        })
      } else {
        used.timestamps.add(path)
        if (
          approval.raw !== value.raw ||
          approval.instant !== canonicalSurveyInstant(value)
        ) {
          addIssue({
            severity: 'blocker',
            code: 'decision-conflict',
            entityType,
            legacyId,
            path,
            message:
              'Timestamp approval does not match immutable source evidence',
          })
        }
      }
    }
    return canonicalSurveyInstant(value)
  }

  const timestamps = <
    Value extends {
      id?: string
      entityId?: string
      createdAt: SurveyMysqlDateTime
      updatedAt: SurveyMysqlDateTime
    },
  >(
    entityType: string,
    rows: readonly Value[],
  ): void => {
    for (const row of rows) {
      const id = row.id ?? row.entityId ?? ''
      instant(row.createdAt, entityType, id, `${entityType}/${id}/createdAt`)
      instant(row.updatedAt, entityType, id, `${entityType}/${id}/updatedAt`)
    }
  }
  timestamps('About', records.about)
  timestamps('AboutTranslation', records.aboutTranslations)
  timestamps('Category', records.categories)
  timestamps('CategoryTranslation', records.categoryTranslations)
  timestamps('Comment', records.comments)
  timestamps('DocumentsDocument', records.documentMirrors)
  timestamps('File', records.files)
  timestamps('Like', records.likes)
  timestamps('Question', records.questions)
  timestamps('Response', records.responses)
  timestamps('Survey', records.surveys)
  timestamps('SurveyAttachment', records.surveyAttachments)
  timestamps('UsersUser', records.users)
  timestamps('Variant', records.variants)
  for (const survey of records.surveys) {
    if (survey.surveyStart) {
      instant(
        survey.surveyStart,
        'Survey',
        survey.id,
        `Survey/${survey.id}/surveyStart`,
      )
    }
    if (survey.surveyStop) {
      instant(
        survey.surveyStop,
        'Survey',
        survey.id,
        `Survey/${survey.id}/surveyStop`,
      )
    }
  }

  const validateEdges = (
    table: string,
    edges: readonly { readonly a: string; readonly b: string }[],
    left: ReadonlyMap<string, unknown>,
    right: ReadonlyMap<string, unknown>,
  ): void => {
    for (const edge of edges) {
      if (!left.has(edge.a) || !right.has(edge.b)) {
        addIssue({
          severity: 'blocker',
          code: 'invalid-reference',
          entityType: table,
          legacyId: JSON.stringify([edge.a, edge.b]),
          path: 'A/B',
          message: 'Survey relation references a missing endpoint',
        })
      }
      addRecord(relationEvidence(table, edge.a, edge.b))
    }
  }

  const relations = records.relations
  validateEdges(
    '_AboutTranslation',
    relations.aboutTranslations,
    maps.about,
    maps.aboutTranslations,
  )
  validateEdges(
    '_CategoryTranslation',
    relations.categoryTranslations,
    maps.categories,
    maps.categoryTranslations,
  )
  validateEdges(
    '_CommentToComment',
    relations.commentParents,
    maps.comments,
    maps.comments,
  )
  validateEdges(
    '_CommentToUsersUser',
    relations.commentUsers,
    maps.comments,
    maps.users,
  )
  validateEdges(
    '_DocumentsDocumentToSurvey',
    relations.documentSurveys,
    maps.documentMirrors,
    maps.surveys,
  )
  validateEdges(
    '_FileToSurveyAttachment',
    relations.fileAttachments,
    maps.files,
    maps.attachments,
  )
  validateEdges(
    '_LikeComments',
    relations.commentLikes,
    maps.comments,
    maps.likes,
  )
  validateEdges('_LikeToUsersUser', relations.likeUsers, maps.likes, maps.users)
  validateEdges(
    '_QuestionResponse',
    relations.questionResponses,
    maps.questions,
    maps.responses,
  )
  validateEdges(
    '_QuestionSurvey',
    relations.questionSurveys,
    maps.questions,
    maps.surveys,
  )
  validateEdges(
    '_ResponseToUsersUser',
    relations.responseUsers,
    maps.responses,
    maps.users,
  )
  validateEdges(
    '_SurveyCategory',
    relations.surveyCategories,
    maps.categories,
    maps.surveys,
  )
  validateEdges(
    '_SurveyComments',
    relations.surveyComments,
    maps.comments,
    maps.surveys,
  )
  validateEdges(
    '_SurveyFiles',
    relations.surveyAttachments,
    maps.surveys,
    maps.attachments,
  )
  validateEdges('_SurveyLikes', relations.surveyLikes, maps.likes, maps.surveys)
  validateEdges(
    '_SurveyResponse',
    relations.surveyResponses,
    maps.responses,
    maps.surveys,
  )
  validateEdges(
    '_VariantQuestion',
    relations.questionVariants,
    maps.questions,
    maps.variants,
  )
  validateEdges(
    '_VariantResponse',
    relations.variantResponses,
    maps.responses,
    maps.variants,
  )

  const aboutTranslationEdgesByAbout = group(
    relations.aboutTranslations,
    (edge) => edge.a,
  )
  const categoryTranslationEdgesByCategory = group(
    relations.categoryTranslations,
    (edge) => edge.a,
  )
  const parentEdgesByChild = group(relations.commentParents, (edge) => edge.a)
  const commentUserEdgesByComment = group(
    relations.commentUsers,
    (edge) => edge.a,
  )
  const documentEdgesBySurvey = group(
    relations.documentSurveys,
    (edge) => edge.b,
  )
  const fileEdgesByAttachment = group(
    relations.fileAttachments,
    (edge) => edge.b,
  )
  const commentLikeEdgesByLike = group(relations.commentLikes, (edge) => edge.b)
  const likeEdgesByComment = group(relations.commentLikes, (edge) => edge.a)
  const likeUserEdgesByLike = group(relations.likeUsers, (edge) => edge.a)
  const questionEdgesByResponse = group(
    relations.questionResponses,
    (edge) => edge.b,
  )
  const questionEdgesBySurvey = group(
    relations.questionSurveys,
    (edge) => edge.b,
  )
  const surveyEdgesByQuestion = group(
    relations.questionSurveys,
    (edge) => edge.a,
  )
  const responseUserEdgesByResponse = group(
    relations.responseUsers,
    (edge) => edge.a,
  )
  const categoryEdgesBySurvey = group(
    relations.surveyCategories,
    (edge) => edge.b,
  )
  const surveyEdgesByComment = group(relations.surveyComments, (edge) => edge.a)
  const commentEdgesBySurvey = group(relations.surveyComments, (edge) => edge.b)
  const attachmentEdgesBySurvey = group(
    relations.surveyAttachments,
    (edge) => edge.a,
  )
  const surveyEdgesByAttachment = group(
    relations.surveyAttachments,
    (edge) => edge.b,
  )
  const surveyLikeEdgesByLike = group(relations.surveyLikes, (edge) => edge.a)
  const surveyEdgesByResponse = group(
    relations.surveyResponses,
    (edge) => edge.a,
  )
  const questionEdgesByVariant = group(
    relations.questionVariants,
    (edge) => edge.b,
  )
  const variantEdgesByQuestion = group(
    relations.questionVariants,
    (edge) => edge.a,
  )
  const variantEdgesByResponse = group(
    relations.variantResponses,
    (edge) => edge.a,
  )

  const exactlyOne = <Value>(
    values: readonly Value[],
    entityType: string,
    legacyId: string,
    path: string,
  ): Value | null => {
    const selected = one(values)
    if (!selected) {
      addIssue({
        severity: 'blocker',
        code: 'invalid-graph',
        entityType,
        legacyId,
        path,
        message: `Expected exactly one relation, found ${values.length}`,
      })
    }
    return selected
  }

  if (records.about.length !== 1) {
    addIssue({
      severity: 'blocker',
      code: 'invalid-graph',
      entityType: 'About',
      legacyId: '*',
      path: 'rows',
      message: 'Survey target requires exactly one legacy About row',
    })
  }
  const about = records.about[0]
  if (about) {
    const selection = input.decisions.translationSelections.find(
      (candidate) =>
        candidate.kind === 'about' && candidate.ownerId === about.id,
    )
    if (!selection) {
      addIssue({
        severity: 'blocker',
        code: 'missing-decision',
        entityType: 'About',
        legacyId: about.id,
        path: 'translation',
        message: 'Survey About requires one reviewed Ukrainian translation',
      })
    } else {
      used.translations.add(`about:${about.id}`)
      const edges = aboutTranslationEdgesByAbout.get(about.id) ?? []
      const selectedEdge = edges.find(
        (edge) => edge.b === selection.translationId,
      )
      const selected = maps.aboutTranslations.get(selection.translationId)
      if (
        !selectedEdge ||
        !selected ||
        !input.decisions.localeAliases.includes(
          selected.lang.toLocaleLowerCase() as 'uk' | 'uk-ua',
        )
      ) {
        addIssue({
          severity: 'blocker',
          code: 'decision-conflict',
          entityType: 'About',
          legacyId: about.id,
          path: 'translation',
          message:
            'Selected About translation is unrelated, missing, or not Ukrainian',
        })
      } else {
        const converted = convertSurveyRichText({
          kind: 'about',
          legacyId: selected.id,
          sourceHtml: selected.body,
          decisions: input.decisions,
          usedReplacementKeys: used.richText,
          addIssue,
        })
        addRecord({
          identity: identity('survey-settings', about.id),
          value: {
            kind: 'survey-settings',
            about: converted.document,
            aboutHtml: converted.html,
            revision: 0,
            createdAt: canonicalSurveyInstant(about.createdAt),
            updatedAt: canonicalSurveyInstant(selected.updatedAt),
          },
        })
      }
    }
  }

  for (const translation of records.aboutTranslations) {
    const edge = relations.aboutTranslations.find(
      (candidate) => candidate.b === translation.id,
    )
    if (
      !edge ||
      relations.aboutTranslations.filter((e) => e.b === translation.id)
        .length !== 1
    ) {
      addIssue({
        severity: 'blocker',
        code: 'invalid-graph',
        entityType: 'AboutTranslation',
        legacyId: translation.id,
        path: 'about',
        message: 'About translation must belong to exactly one About row',
      })
    }
    addRecord({
      identity: identity('SurveyEvidence:AboutTranslation', translation.id),
      value: {
        kind: 'survey-mapping-evidence',
        sourceEntityType: 'AboutTranslation',
        sourceLegacyId: translation.id,
        disposition:
          edge && used.translations.has(`about:${edge.a}`)
            ? 'selected-or-retained-as-locale-evidence'
            : 'retained-as-locale-evidence',
      },
    })
  }

  const categoryTargetIds = new Map<string, string>()
  for (const category of records.categories) {
    const targetId = input.targetIdFor(identity('survey-category', category.id))
    categoryTargetIds.set(category.id, targetId)
    const selection = input.decisions.translationSelections.find(
      (candidate) =>
        candidate.kind === 'category' && candidate.ownerId === category.id,
    )
    if (!selection) {
      addIssue({
        severity: 'blocker',
        code: 'missing-decision',
        entityType: 'Category',
        legacyId: category.id,
        path: 'translation',
        message: 'Survey Category requires one reviewed Ukrainian translation',
      })
      continue
    }
    used.translations.add(`category:${category.id}`)
    const selected = maps.categoryTranslations.get(selection.translationId)
    const selectedEdge = (
      categoryTranslationEdgesByCategory.get(category.id) ?? []
    ).find((edge) => edge.b === selection.translationId)
    if (
      !selected ||
      !selectedEdge ||
      !input.decisions.localeAliases.includes(
        selected.lang.toLocaleLowerCase() as 'uk' | 'uk-ua',
      )
    ) {
      addIssue({
        severity: 'blocker',
        code: 'decision-conflict',
        entityType: 'Category',
        legacyId: category.id,
        path: 'translation',
        message:
          'Selected Category translation is unrelated, missing, or not Ukrainian',
      })
      continue
    }
    const slug = replacement('category-slug', category.id, category.slug)
    const colorValue = replacement(
      'category-color',
      category.id,
      category.color,
    )
    const color = colorValue === '' ? null : colorValue
    const name = replacement('category-name', category.id, selected.name)
    const stateResolution = input.decisions.categoryStateResolutions.find(
      ({ categoryId }) => categoryId === category.id,
    )
    let isActive: boolean
    if (category.display === null) {
      if (!stateResolution) {
        addIssue({
          severity: 'blocker',
          code: 'missing-decision',
          entityType: 'Category',
          legacyId: category.id,
          path: 'display',
          message: 'Null legacy Category display requires a reviewed state',
        })
        isActive = false
      } else {
        used.categoryStates.add(category.id)
        isActive = stateResolution.isActive
      }
    } else {
      isActive = category.display === 'ACTIVE'
      if (stateResolution) {
        used.categoryStates.add(category.id)
        if (stateResolution.isActive !== isActive) {
          addIssue({
            severity: 'blocker',
            code: 'decision-conflict',
            entityType: 'Category',
            legacyId: category.id,
            path: 'display',
            message:
              'Category state resolution contradicts a non-null source value',
          })
        }
      }
    }
    if (!/^[a-z0-9]+(?:[-_][a-z0-9]+)*$/u.test(slug) || slug.length > 160) {
      addIssue({
        severity: 'blocker',
        code: 'invalid-target-value',
        entityType: 'Category',
        legacyId: category.id,
        path: 'slug',
        message: 'Category slug is not representable by the target schema',
      })
    }
    if (name.trim() !== name || name.length < 1 || name.length > 200) {
      addIssue({
        severity: 'blocker',
        code: 'invalid-target-value',
        entityType: 'Category',
        legacyId: category.id,
        path: 'name',
        message: 'Category name is not representable by the target schema',
      })
    }
    if (color !== null && !/^#[0-9a-f]{6}$/u.test(color)) {
      addIssue({
        severity: 'blocker',
        code: 'invalid-target-value',
        entityType: 'Category',
        legacyId: category.id,
        path: 'color',
        message: 'Category color is not a lowercase six-digit hex value',
      })
    }
    addRecord({
      identity: identity('survey-category', category.id),
      value: {
        kind: 'survey-category',
        slug,
        name,
        color,
        isActive,
        revision: 0,
        createdAt: canonicalSurveyInstant(category.createdAt),
        updatedAt: canonicalSurveyInstant(category.updatedAt),
        archivedAt: isActive
          ? null
          : canonicalSurveyInstant(category.updatedAt),
      },
    })
  }

  for (const translation of records.categoryTranslations) {
    const ownerEdges = relations.categoryTranslations.filter(
      (edge) => edge.b === translation.id,
    )
    if (ownerEdges.length !== 1) {
      addIssue({
        severity: 'blocker',
        code: 'invalid-graph',
        entityType: 'CategoryTranslation',
        legacyId: translation.id,
        path: 'category',
        message: 'Category translation must belong to exactly one Category',
      })
    }
    addRecord({
      identity: identity('SurveyEvidence:CategoryTranslation', translation.id),
      value: {
        kind: 'survey-mapping-evidence',
        sourceEntityType: 'CategoryTranslation',
        sourceLegacyId: translation.id,
        disposition: 'selected-or-retained-as-locale-evidence',
      },
    })
  }

  const actorDecisions = new Map(
    input.decisions.actorMappings.map((mapping) => [
      mapping.legacyActorId,
      mapping,
    ]),
  )
  const actorReferences = new Map<string, SurveyPlan['actors'][number]>()
  const resolveActor = (inputActor: {
    readonly entityType: 'Response' | 'Comment' | 'Like'
    readonly legacyId: string
    readonly userTemp: string | null
    readonly userEdges: readonly { readonly a: string; readonly b: string }[]
  }): SurveyPlan['actors'][number] | null => {
    if (inputActor.userEdges.length > 1) {
      addIssue({
        severity: 'blocker',
        code: 'invalid-graph',
        entityType: inputActor.entityType,
        legacyId: inputActor.legacyId,
        path: 'user',
        message: 'Legacy actor relation has more than one UsersUser',
      })
    }
    const relationActor = inputActor.userEdges[0]
      ? (maps.users.get(inputActor.userEdges[0].b)?.externalId ?? null)
      : null
    const candidates = [
      ...new Set(
        [inputActor.userTemp, relationActor].filter(
          (value): value is string => value !== null,
        ),
      ),
    ]
    if (candidates.length !== 1) {
      addIssue({
        severity: 'blocker',
        code: 'invalid-reference',
        entityType: inputActor.entityType,
        legacyId: inputActor.legacyId,
        path: 'user/user_temp',
        message:
          candidates.length === 0
            ? 'Legacy record has no participant identity'
            : 'Legacy UsersUser and user_temp identities disagree',
      })
      return null
    }
    const legacyActorId = candidates[0] as string
    const mapping = actorDecisions.get(legacyActorId)
    if (!mapping) {
      addIssue({
        severity: 'blocker',
        code: 'missing-reference-mapping',
        entityType: inputActor.entityType,
        legacyId: inputActor.legacyId,
        path: 'actor',
        message: 'Legacy participant has no reviewed target actor mapping',
      })
      return null
    }
    used.actors.add(legacyActorId)
    const reference = {
      legacyActorId,
      targetActorId: mapping.targetActorId,
      targetDisplayName: mapping.targetDisplayName,
    }
    actorReferences.set(legacyActorId, reference)
    return reference
  }

  const surveyTargetIds = new Map<string, string>()
  const questionTargetIds = new Map<string, string>()
  const variantTargetIds = new Map<string, string>()
  const commentTargetIds = new Map<string, string>()
  const lifecycleBySurvey = new Map<
    string,
    SurveyTransformDecisions['lifecycleResolutions'][number]
  >()

  for (const survey of records.surveys) {
    const targetId = input.targetIdFor(identity('survey', survey.id))
    surveyTargetIds.set(survey.id, targetId)
    const categoryEdge = exactlyOne(
      categoryEdgesBySurvey.get(survey.id) ?? [],
      'Survey',
      survey.id,
      'category',
    )
    const targetCategoryId = categoryEdge
      ? (categoryTargetIds.get(categoryEdge.a) ?? null)
      : null
    if (!targetCategoryId) {
      addIssue({
        severity: 'blocker',
        code: 'invalid-reference',
        entityType: 'Survey',
        legacyId: survey.id,
        path: 'category',
        message: 'Survey Category cannot be mapped to a target row',
      })
    }
    const resolution = input.decisions.lifecycleResolutions.find(
      (candidate) => candidate.surveyId === survey.id,
    )
    if (!resolution) {
      addIssue({
        severity: 'blocker',
        code: 'missing-decision',
        entityType: 'Survey',
        legacyId: survey.id,
        path: 'lifecycle',
        message: 'Every Survey requires a reviewed lifecycle resolution',
      })
      continue
    }
    used.lifecycle.add(survey.id)
    lifecycleBySurvey.set(survey.id, resolution)
    const expectedLifecycle =
      survey.status === 'DRAFT'
        ? new Set(['draft', 'scheduled'])
        : survey.status === 'ACTIVE'
          ? new Set(['active'])
          : survey.status === 'FINISHED'
            ? new Set(['finished'])
            : null
    if (expectedLifecycle && !expectedLifecycle.has(resolution.lifecycle)) {
      addIssue({
        severity: 'blocker',
        code: 'decision-conflict',
        entityType: 'Survey',
        legacyId: survey.id,
        path: 'status',
        message: 'Reviewed target lifecycle contradicts non-null legacy status',
      })
    }
    const expectedVisibility =
      survey.display === null
        ? null
        : survey.display === 'ACTIVE'
          ? 'public'
          : 'hidden'
    if (
      expectedVisibility !== null &&
      expectedVisibility !== resolution.visibility
    ) {
      addIssue({
        severity: 'blocker',
        code: 'decision-conflict',
        entityType: 'Survey',
        legacyId: survey.id,
        path: 'display',
        message: 'Reviewed target visibility contradicts legacy display',
      })
    }
    if (
      survey.withComment !== null &&
      survey.withComment !== resolution.commentsEnabled
    ) {
      addIssue({
        severity: 'blocker',
        code: 'decision-conflict',
        entityType: 'Survey',
        legacyId: survey.id,
        path: 'withComment',
        message: 'Reviewed comment state contradicts legacy withComment',
      })
    }
    if (
      survey.extraInfo !== null &&
      survey.extraInfo !== resolution.collectsDemographics
    ) {
      addIssue({
        severity: 'blocker',
        code: 'decision-conflict',
        entityType: 'Survey',
        legacyId: survey.id,
        path: 'extraInfo',
        message: 'Reviewed demographic state contradicts legacy extraInfo',
      })
    }
    const sourceStart = survey.surveyStart
      ? canonicalSurveyInstant(survey.surveyStart)
      : null
    const sourceStop = survey.surveyStop
      ? canonicalSurveyInstant(survey.surveyStop)
      : null
    if (
      (sourceStart !== null && sourceStart !== resolution.startsAt) ||
      (sourceStop !== null && sourceStop !== resolution.endsAt)
    ) {
      addIssue({
        severity: 'blocker',
        code: 'decision-conflict',
        entityType: 'Survey',
        legacyId: survey.id,
        path: 'surveyStart/surveyStop',
        message:
          'Lifecycle resolution changes a non-null legacy schedule instant',
      })
    }
    const scheduleValid =
      resolution.lifecycle === 'draft'
        ? resolution.startsAt === null && resolution.endsAt === null
        : resolution.startsAt !== null &&
          resolution.endsAt !== null &&
          Date.parse(resolution.endsAt) > Date.parse(resolution.startsAt)
    const finishValid =
      resolution.lifecycle === 'finished'
        ? resolution.finishedAt !== null
        : resolution.finishedAt === null &&
          resolution.manualFinishReason === null
    if (!scheduleValid || !finishValid) {
      addIssue({
        severity: 'blocker',
        code: 'invalid-lifecycle',
        entityType: 'Survey',
        legacyId: survey.id,
        path: 'lifecycle',
        message: 'Reviewed Survey lifecycle does not satisfy target invariants',
      })
    }
    const title = replacement('survey-title', survey.id, survey.title)
    if (title.trim() !== title || title.length < 1 || title.length > 100) {
      addIssue({
        severity: 'blocker',
        code: 'invalid-target-value',
        entityType: 'Survey',
        legacyId: survey.id,
        path: 'title',
        message: 'Survey title is not representable by the target schema',
      })
    }
    const converted = convertSurveyRichText({
      kind: 'survey-description',
      legacyId: survey.id,
      sourceHtml: survey.description,
      decisions: input.decisions,
      usedReplacementKeys: used.richText,
      addIssue,
    })
    if (utf8Bytes(converted.html) > 1_000_000) {
      addIssue({
        severity: 'blocker',
        code: 'invalid-target-value',
        entityType: 'Survey',
        legacyId: survey.id,
        path: 'description',
        message: 'Sanitized Survey description exceeds target byte limit',
      })
    }
    addRecord({
      identity: identity('survey', survey.id),
      value: {
        kind: 'survey-survey',
        legacyId: survey.id,
        title,
        description: converted.document,
        descriptionHtml: converted.html,
        categoryId:
          targetCategoryId ?? input.targetIdFor(identity('invalid', survey.id)),
        lifecycle: resolution.lifecycle,
        visibility: resolution.visibility,
        startsAt: resolution.startsAt,
        endsAt: resolution.endsAt,
        commentsEnabled: resolution.commentsEnabled,
        collectsDemographics: resolution.collectsDemographics,
        revision: 0,
        createdAt: canonicalSurveyInstant(survey.createdAt),
        updatedAt: canonicalSurveyInstant(survey.updatedAt),
        finishedAt: resolution.finishedAt,
        archivedAt: null,
        manualFinishReason: resolution.manualFinishReason,
      },
    })
  }

  const questionsBySurvey = new Map<string, string[]>()
  for (const survey of records.surveys) {
    const actual = (questionEdgesBySurvey.get(survey.id) ?? []).map(
      (edge) => edge.a,
    )
    const decision = input.decisions.surveyQuestionOrder.find(
      (candidate) => candidate.surveyId === survey.id,
    )
    if (!decision) {
      addIssue({
        severity: 'blocker',
        code: 'missing-decision',
        entityType: 'Survey',
        legacyId: survey.id,
        path: 'questions',
        message: 'Survey requires reviewed Question order',
      })
      questionsBySurvey.set(survey.id, actual)
    } else {
      used.questionOrders.add(survey.id)
      if (!equalSet(actual, decision.questionIds)) {
        addIssue({
          severity: 'blocker',
          code: 'decision-conflict',
          entityType: 'Survey',
          legacyId: survey.id,
          path: 'questions',
          message: 'Reviewed Question order does not cover exact relation set',
        })
      }
      questionsBySurvey.set(survey.id, decision.questionIds)
    }
    if (actual.length < 1 || actual.length > 200) {
      addIssue({
        severity: 'blocker',
        code: 'target-model-gap',
        entityType: 'Survey',
        legacyId: survey.id,
        path: 'questions',
        message: 'Survey questionnaire cardinality is outside target 1..200',
      })
    }
  }

  const variantsByQuestion = new Map<string, string[]>()
  for (const question of records.questions) {
    const surveyEdge = exactlyOne(
      surveyEdgesByQuestion.get(question.id) ?? [],
      'Question',
      question.id,
      'survey',
    )
    const surveyId = surveyEdge?.b ?? ''
    const targetSurveyId = surveyTargetIds.get(surveyId)
    const targetId = input.targetIdFor(identity('survey-question', question.id))
    questionTargetIds.set(question.id, targetId)
    const type =
      question.type === 'SINGLE'
        ? 'single'
        : question.type === 'MULTIPLE'
          ? 'multiple'
          : question.type === 'TEXT'
            ? 'text'
            : null
    if (!type || !targetSurveyId) {
      addIssue({
        severity: 'blocker',
        code: 'invalid-reference',
        entityType: 'Question',
        legacyId: question.id,
        path: !type ? 'type' : 'survey',
        message: 'Question type or Survey ownership is missing',
      })
      continue
    }
    const actualVariants = (variantEdgesByQuestion.get(question.id) ?? []).map(
      (edge) => edge.b,
    )
    const order = input.decisions.questionVariantOrder.find(
      (candidate) => candidate.questionId === question.id,
    )
    if (!order) {
      addIssue({
        severity: 'blocker',
        code: 'missing-decision',
        entityType: 'Question',
        legacyId: question.id,
        path: 'variants',
        message: 'Question requires reviewed Variant order (empty for text)',
      })
      variantsByQuestion.set(question.id, actualVariants)
    } else {
      used.variantOrders.add(question.id)
      if (!equalSet(actualVariants, order.variantIds)) {
        addIssue({
          severity: 'blocker',
          code: 'decision-conflict',
          entityType: 'Question',
          legacyId: question.id,
          path: 'variants',
          message: 'Reviewed Variant order does not cover exact relation set',
        })
      }
      variantsByQuestion.set(question.id, order.variantIds)
    }
    if (
      (type === 'text' && actualVariants.length !== 0) ||
      (type !== 'text' &&
        (actualVariants.length < 2 || actualVariants.length > 100))
    ) {
      addIssue({
        severity: 'blocker',
        code: 'invalid-graph',
        entityType: 'Question',
        legacyId: question.id,
        path: 'variants',
        message:
          'Question Variant cardinality violates target questionnaire rules',
      })
    }
    const title = replacement(
      'question-title',
      question.id,
      question.title ?? '',
    )
    if (title.trim() !== title || title.length < 1 || title.length > 500) {
      addIssue({
        severity: 'blocker',
        code: 'invalid-target-value',
        entityType: 'Question',
        legacyId: question.id,
        path: 'title',
        message: 'Question title is not representable by target schema',
      })
    }
    const position = (questionsBySurvey.get(surveyId) ?? []).indexOf(
      question.id,
    )
    if (position < 0) {
      addIssue({
        severity: 'blocker',
        code: 'invalid-graph',
        entityType: 'Question',
        legacyId: question.id,
        path: 'position',
        message: 'Question is absent from reviewed Survey order',
      })
    }
    addRecord({
      identity: identity('survey-question', question.id),
      value: {
        kind: 'survey-question',
        surveyId: targetSurveyId,
        type,
        title,
        position: Math.max(0, position),
        minimumSelections: type === 'multiple' ? 1 : null,
        maximumSelections: type === 'multiple' ? actualVariants.length : null,
        maximumLength: type === 'text' ? 5_000 : null,
      },
    })
  }

  for (const variant of records.variants) {
    const questionEdge = exactlyOne(
      questionEdgesByVariant.get(variant.id) ?? [],
      'Variant',
      variant.id,
      'question',
    )
    const questionId = questionEdge?.a ?? ''
    const surveyEdge = questionId
      ? one(surveyEdgesByQuestion.get(questionId) ?? [])
      : null
    const targetQuestionId = questionTargetIds.get(questionId)
    const targetSurveyId = surveyEdge ? surveyTargetIds.get(surveyEdge.b) : null
    const targetId = input.targetIdFor(identity('survey-variant', variant.id))
    variantTargetIds.set(variant.id, targetId)
    if (!targetQuestionId || !targetSurveyId) {
      addIssue({
        severity: 'blocker',
        code: 'invalid-reference',
        entityType: 'Variant',
        legacyId: variant.id,
        path: 'question',
        message: 'Variant ownership cannot be mapped',
      })
      continue
    }
    const title = replacement('variant-title', variant.id, variant.title ?? '')
    if (title.trim() !== title || title.length < 1 || title.length > 300) {
      addIssue({
        severity: 'blocker',
        code: 'invalid-target-value',
        entityType: 'Variant',
        legacyId: variant.id,
        path: 'title',
        message: 'Variant title is not representable by target schema',
      })
    }
    const position = (variantsByQuestion.get(questionId) ?? []).indexOf(
      variant.id,
    )
    if (position < 0) {
      addIssue({
        severity: 'blocker',
        code: 'invalid-graph',
        entityType: 'Variant',
        legacyId: variant.id,
        path: 'position',
        message: 'Variant is absent from reviewed Question order',
      })
    }
    addRecord({
      identity: identity('survey-variant', variant.id),
      value: {
        kind: 'survey-variant',
        surveyId: targetSurveyId,
        questionId: targetQuestionId,
        title,
        position: Math.max(0, position),
      },
    })
  }

  const plannedObjects: SurveyPlan['objects'][number][] = []
  const usedFiles = new Set<string>()
  for (const survey of records.surveys) {
    const actual = (attachmentEdgesBySurvey.get(survey.id) ?? []).map(
      (edge) => edge.b,
    )
    const order = input.decisions.surveyAttachmentOrder.find(
      (candidate) => candidate.surveyId === survey.id,
    )
    let ordered = actual
    if (!order) {
      addIssue({
        severity: 'blocker',
        code: 'missing-decision',
        entityType: 'Survey',
        legacyId: survey.id,
        path: 'attachments',
        message: 'Survey requires reviewed attachment order (possibly empty)',
      })
    } else {
      used.attachmentOrders.add(survey.id)
      ordered = order.attachmentIds
      if (!equalSet(actual, ordered)) {
        addIssue({
          severity: 'blocker',
          code: 'decision-conflict',
          entityType: 'Survey',
          legacyId: survey.id,
          path: 'attachments',
          message:
            'Reviewed attachment order does not cover exact relation set',
        })
      }
    }
    if (ordered.length > 10) {
      addIssue({
        severity: 'blocker',
        code: 'target-model-gap',
        entityType: 'Survey',
        legacyId: survey.id,
        path: 'attachments',
        message: 'Survey has more than the target maximum of ten attachments',
      })
    }
    for (const [position, attachmentId] of ordered.entries()) {
      const attachment = maps.attachments.get(attachmentId)
      const ownership = surveyEdgesByAttachment.get(attachmentId) ?? []
      const fileEdge = exactlyOne(
        fileEdgesByAttachment.get(attachmentId) ?? [],
        'SurveyAttachment',
        attachmentId,
        'file',
      )
      const file = fileEdge ? maps.files.get(fileEdge.a) : null
      if (
        !attachment ||
        ownership.length !== 1 ||
        ownership[0]?.a !== survey.id ||
        !file
      ) {
        addIssue({
          severity: 'blocker',
          code: 'invalid-graph',
          entityType: 'SurveyAttachment',
          legacyId: attachmentId,
          path: 'survey/file',
          message: 'Attachment must belong to one Survey and one File',
        })
        continue
      }
      if (!file.sourceObject) {
        addIssue({
          severity: 'blocker',
          code: 'missing-object-evidence',
          entityType: 'File',
          legacyId: file.id,
          path: 'sourceObject',
          message: 'Referenced Survey attachment has no verified bytes',
        })
        continue
      }
      usedFiles.add(file.id)
      if (
        file.legacySize !== null &&
        file.legacySize !== file.sourceObject.byteSize
      ) {
        addIssue({
          severity: 'blocker',
          code: 'invalid-object-evidence',
          entityType: 'File',
          legacyId: file.id,
          path: 'size',
          message: 'Legacy File size disagrees with verified attachment bytes',
        })
      }
      if (
        file.mimetype.length > 0 &&
        file.mimetype.toLocaleLowerCase() !==
          file.sourceObject.mediaType.toLocaleLowerCase()
      ) {
        addIssue({
          severity: 'blocker',
          code: 'invalid-object-evidence',
          entityType: 'File',
          legacyId: file.id,
          path: 'mimetype',
          message: 'Legacy MIME type disagrees with verified source bytes',
        })
      }
      const originalName = replacement(
        'attachment-filename',
        file.id,
        file.filename,
      )
      if (originalName.trim().length < 1 || originalName.length > 1_024) {
        addIssue({
          severity: 'blocker',
          code: 'invalid-target-value',
          entityType: 'File',
          legacyId: file.id,
          path: 'filename',
          message: 'Attachment filename is not representable by stored objects',
        })
      }
      const objectIdentity = identity('survey-stored-object', file.id)
      const objectId = input.targetIdFor(objectIdentity)
      const extension =
        originalName.toLocaleLowerCase().match(/\.([a-z0-9]{1,10})$/u)?.[1] ??
        'bin'
      const objectKey = `originals/${source.manifest.municipalityId}/survey/${objectId}.${extension}`
      addRecord({
        identity: objectIdentity,
        value: {
          kind: 'survey-stored-object',
          originalName,
          mediaType: file.sourceObject.mediaType.toLocaleLowerCase(),
          sizeBytes: file.sourceObject.byteSize,
          sha256: file.sourceObject.sha256,
          objectKey,
          createdAt: canonicalSurveyInstant(file.createdAt),
          readyAt: canonicalSurveyInstant(file.updatedAt),
        },
      })
      plannedObjects.push({
        source: file.sourceObject,
        target: {
          municipalityId: source.manifest.municipalityId,
          objectId,
          objectKey,
          mediaType: file.sourceObject.mediaType.toLocaleLowerCase(),
        },
      })
      const attachmentIdentity = identity('survey-attachment', attachment.id)
      addRecord({
        identity: attachmentIdentity,
        value: {
          kind: 'survey-attachment',
          surveyId: surveyTargetIds.get(survey.id) ?? '',
          objectId,
          title: null,
          position,
          createdAt: canonicalSurveyInstant(attachment.createdAt),
          updatedAt: canonicalSurveyInstant(attachment.updatedAt),
        },
      })
    }
  }
  for (const attachment of records.surveyAttachments) {
    if ((surveyEdgesByAttachment.get(attachment.id) ?? []).length !== 1) {
      addIssue({
        severity: 'blocker',
        code: 'invalid-graph',
        entityType: 'SurveyAttachment',
        legacyId: attachment.id,
        path: 'survey',
        message: 'Every attachment must belong to exactly one Survey',
      })
    }
  }
  for (const file of records.files) {
    const uses = relations.fileAttachments.filter((edge) => edge.a === file.id)
    if (uses.length !== 1 || !usedFiles.has(file.id)) {
      addIssue({
        severity: 'blocker',
        code: 'invalid-graph',
        entityType: 'File',
        legacyId: file.id,
        path: 'attachment',
        message:
          'Every legacy Survey File must back exactly one imported attachment',
      })
    }
  }

  const documentMappings = new Map(
    input.decisions.documentMappings.map((mapping) => [
      mapping.legacyDocumentId,
      mapping.targetDocumentId,
    ]),
  )
  const documentReferences = new Map<string, SurveyPlan['documents'][number]>()
  const mirrorByExternalId = new Map(
    records.documentMirrors.map((mirror) => [mirror.externalId, mirror]),
  )
  for (const survey of records.surveys) {
    const mirrorIds = (documentEdgesBySurvey.get(survey.id) ?? []).flatMap(
      (edge) => {
        const mirror = maps.documentMirrors.get(edge.a)
        return mirror ? [mirror.externalId] : []
      },
    )
    const tempRows = records.documentTempRows.filter(
      (row) => row.surveyId === survey.id,
    )
    const tempIds = tempRows.map((row) => row.value)
    if (!equalSet(mirrorIds, tempIds)) {
      addIssue({
        severity: 'blocker',
        code: 'invalid-graph',
        entityType: 'Survey',
        legacyId: survey.id,
        path: 'documents/documents_temp',
        message:
          'Documents mirror relation and ordered documents_temp list disagree',
      })
    }
    if (tempRows.some((row, index) => row.position !== index)) {
      addIssue({
        severity: 'blocker',
        code: 'invalid-graph',
        entityType: 'Survey',
        legacyId: survey.id,
        path: 'documents_temp.position',
        message: 'documents_temp positions are not contiguous and zero-based',
      })
    }
    if (tempRows.length > 100) {
      addIssue({
        severity: 'blocker',
        code: 'target-model-gap',
        entityType: 'Survey',
        legacyId: survey.id,
        path: 'documents',
        message: 'Survey has more than the target maximum of 100 Documents',
      })
    }
    for (const row of tempRows) {
      if (!mirrorByExternalId.has(row.value)) {
        addIssue({
          severity: 'blocker',
          code: 'invalid-reference',
          entityType: 'Survey_documents_temp',
          legacyId: `${row.surveyId}:${row.position}`,
          path: 'value',
          message: 'documents_temp value has no DocumentsDocument mirror',
        })
      }
      const targetDocumentId = documentMappings.get(row.value)
      if (!targetDocumentId) {
        addIssue({
          severity: 'blocker',
          code: 'missing-reference-mapping',
          entityType: 'Survey_documents_temp',
          legacyId: `${row.surveyId}:${row.position}`,
          path: 'value',
          message: 'Legacy Document has no reviewed target mapping',
        })
      } else {
        used.documents.add(row.value)
        documentReferences.set(row.value, {
          legacyDocumentId: row.value,
          targetDocumentId,
        })
        addRecord({
          identity: identity(
            'survey-document',
            JSON.stringify([survey.id, row.value]),
          ),
          value: {
            kind: 'survey-document',
            surveyId: surveyTargetIds.get(survey.id) ?? '',
            documentId: targetDocumentId,
            sourcePosition: row.position,
            sourceExternalId: row.value,
          },
        })
      }
      addRecord({
        identity: identity(
          'SurveyEvidence:documents_temp',
          JSON.stringify([row.surveyId, row.position, row.value]),
        ),
        value: {
          kind: 'survey-mapping-evidence',
          sourceEntityType: 'Survey_documents_temp',
          sourceLegacyId: JSON.stringify([
            row.surveyId,
            row.position,
            row.value,
          ]),
          disposition: 'set-link-imported-position-retained-in-source-evidence',
        },
      })
    }
  }

  const responseContext = new Map<
    string,
    {
      readonly response: SurveySourceRecords['responses'][number]
      readonly surveyId: string
      readonly questionId: string
      readonly variantId: string | null
      readonly actor: SurveyPlan['actors'][number]
    }
  >()
  for (const response of records.responses) {
    const surveyEdge = exactlyOne(
      surveyEdgesByResponse.get(response.id) ?? [],
      'Response',
      response.id,
      'survey',
    )
    const questionEdge = exactlyOne(
      questionEdgesByResponse.get(response.id) ?? [],
      'Response',
      response.id,
      'question',
    )
    const actor = resolveActor({
      entityType: 'Response',
      legacyId: response.id,
      userTemp: response.userTemp,
      userEdges: responseUserEdgesByResponse.get(response.id) ?? [],
    })
    if (!surveyEdge || !questionEdge || !actor) continue
    const questionSurvey = one(surveyEdgesByQuestion.get(questionEdge.a) ?? [])
    if (!questionSurvey || questionSurvey.b !== surveyEdge.b) {
      addIssue({
        severity: 'blocker',
        code: 'invalid-answer',
        entityType: 'Response',
        legacyId: response.id,
        path: 'survey/question',
        message: 'Response Question belongs to a different Survey',
      })
    }
    const variantEdges = variantEdgesByResponse.get(response.id) ?? []
    if (variantEdges.length > 1) {
      addIssue({
        severity: 'blocker',
        code: 'invalid-answer',
        entityType: 'Response',
        legacyId: response.id,
        path: 'variant',
        message: 'Response links to more than one Variant',
      })
    }
    const variantId = variantEdges[0]?.b ?? null
    if (variantId) {
      const owner = one(questionEdgesByVariant.get(variantId) ?? [])
      if (!owner || owner.a !== questionEdge.a) {
        addIssue({
          severity: 'blocker',
          code: 'invalid-answer',
          entityType: 'Response',
          legacyId: response.id,
          path: 'variant',
          message: 'Response Variant belongs to a different Question',
        })
      }
    }
    responseContext.set(response.id, {
      response,
      surveyId: surveyEdge.b,
      questionId: questionEdge.a,
      variantId,
      actor,
    })
  }

  const responseGroups = group(
    [...responseContext.values()],
    (context) => `${context.surveyId}\u001f${context.actor.targetActorId}`,
  )
  for (const [groupKey, values] of responseGroups) {
    const first = values[0]
    if (!first) continue
    const surveyId = first.surveyId
    const targetSurveyId = surveyTargetIds.get(surveyId)
    if (!targetSurveyId) continue
    const legacyActorIds = [
      ...new Set(values.map(({ actor }) => actor.legacyActorId)),
    ]
    if (legacyActorIds.length !== 1) {
      addIssue({
        severity: 'blocker',
        code: 'duplicate-target-value',
        entityType: 'Submission',
        legacyId: groupKey,
        path: 'actor',
        message:
          'Multiple legacy identities collapse into one Survey submission',
      })
    }
    const legacyActorId = legacyActorIds.sort()[0] ?? first.actor.legacyActorId
    const submissionIdentity = identity(
      'survey-submission',
      JSON.stringify([surveyId, first.actor.targetActorId]),
    )
    const submissionId = input.targetIdFor(submissionIdentity)
    const resolution = lifecycleBySurvey.get(surveyId)
    const demographic = input.decisions.demographicDecisions.find(
      (decision) =>
        decision.surveyId === surveyId &&
        decision.legacyActorId === legacyActorId,
    )
    let snapshot: {
      ageBand: Extract<
        SurveyMigrationValue,
        { kind: 'survey-submission' }
      >['ageBand']
      gender: Extract<
        SurveyMigrationValue,
        { kind: 'survey-submission' }
      >['gender']
      consentVersion: string | null
      demographicsCapturedAt: string | null
    } = {
      ageBand: null,
      gender: null,
      consentVersion: null,
      demographicsCapturedAt: null,
    }
    if (resolution?.collectsDemographics) {
      if (!demographic) {
        addIssue({
          severity: 'blocker',
          code: 'missing-decision',
          entityType: 'Submission',
          legacyId: groupKey,
          path: 'demographics',
          message:
            'Demographic Survey submission lacks reviewed snapshot disposition',
        })
      } else {
        used.demographics.add(`${surveyId}:${legacyActorId}`)
        if (demographic.disposition === 'snapshot') {
          snapshot = {
            ageBand: demographic.ageBand,
            gender: demographic.gender,
            consentVersion: demographic.consentVersion,
            demographicsCapturedAt: demographic.capturedAt,
          }
        }
      }
    } else if (demographic) {
      used.demographics.add(`${surveyId}:${legacyActorId}`)
      addIssue({
        severity: 'blocker',
        code: 'decision-conflict',
        entityType: 'Submission',
        legacyId: groupKey,
        path: 'demographics',
        message:
          'Demographic decision exists for a Survey that did not collect it',
      })
    }
    const submittedAt = values
      .map(({ response }) => canonicalSurveyInstant(response.createdAt))
      .sort()
      .at(-1) as string
    addRecord({
      identity: submissionIdentity,
      value: {
        kind: 'survey-submission',
        surveyId: targetSurveyId,
        actorId: first.actor.targetActorId,
        actorDisplayName: first.actor.targetDisplayName,
        submittedAt,
        ...snapshot,
      },
    })
    const answersByQuestion = group(values, ({ questionId }) => questionId)
    const expectedQuestions = questionsBySurvey.get(surveyId) ?? []
    if (!equalSet([...answersByQuestion.keys()], expectedQuestions)) {
      addIssue({
        severity: 'blocker',
        code: 'invalid-answer',
        entityType: 'Submission',
        legacyId: groupKey,
        path: 'answers',
        message:
          'Submission does not answer every Survey Question exactly as a set',
      })
    }
    for (const questionId of expectedQuestions) {
      const answerRows = answersByQuestion.get(questionId) ?? []
      const question = maps.questions.get(questionId)
      const targetQuestionId = questionTargetIds.get(questionId)
      if (!question || !targetQuestionId) continue
      const type =
        question.type === 'SINGLE'
          ? 'single'
          : question.type === 'MULTIPLE'
            ? 'multiple'
            : question.type === 'TEXT'
              ? 'text'
              : null
      if (!type) continue
      const answerIdentity = identity(
        'survey-answer',
        JSON.stringify([surveyId, first.actor.targetActorId, questionId]),
      )
      const answerId = input.targetIdFor(answerIdentity)
      let text: string | null = null
      if (type === 'text') {
        if (answerRows.length !== 1 || answerRows[0]?.variantId !== null) {
          addIssue({
            severity: 'blocker',
            code: 'invalid-answer',
            entityType: 'Answer',
            legacyId: answerIdentity.legacyId,
            path: 'text',
            message: 'Text Question requires exactly one non-Variant Response',
          })
        }
        const response = answerRows[0]?.response
        text = response
          ? replacement('response-text', response.id, response.text ?? '')
          : ''
        if (
          text.trim() !== text ||
          text.length < 1 ||
          text.length > 5_000 ||
          utf8Bytes(text) > 20_000
        ) {
          addIssue({
            severity: 'blocker',
            code: 'invalid-target-value',
            entityType: 'Response',
            legacyId: response?.id ?? answerIdentity.legacyId,
            path: 'text',
            message: 'Text Response is not representable by target limits',
          })
        }
      } else {
        const variants = answerRows.map(({ variantId }) => variantId)
        if (
          variants.some((value) => value === null) ||
          new Set(variants).size !== variants.length ||
          (type === 'single' && variants.length !== 1) ||
          (type === 'multiple' && variants.length < 1)
        ) {
          addIssue({
            severity: 'blocker',
            code: 'invalid-answer',
            entityType: 'Answer',
            legacyId: answerIdentity.legacyId,
            path: 'variants',
            message: 'Choice Response cardinality or uniqueness is invalid',
          })
        }
      }
      addRecord({
        identity: answerIdentity,
        value: {
          kind: 'survey-answer',
          surveyId: targetSurveyId,
          submissionId,
          questionId: targetQuestionId,
          type,
          text,
        },
      })
      if (type !== 'text') {
        for (const row of answerRows) {
          const variantId = row.variantId
            ? variantTargetIds.get(row.variantId)
            : null
          if (!variantId) continue
          addRecord({
            identity: identity('survey-answer-variant', row.response.id),
            value: {
              kind: 'survey-answer-variant',
              answerId,
              questionId: targetQuestionId,
              variantId,
            },
          })
        }
      }
    }
  }

  for (const comment of records.comments) {
    const surveyEdge = exactlyOne(
      surveyEdgesByComment.get(comment.id) ?? [],
      'Comment',
      comment.id,
      'survey',
    )
    const actor = resolveActor({
      entityType: 'Comment',
      legacyId: comment.id,
      userTemp: comment.userTemp,
      userEdges: commentUserEdgesByComment.get(comment.id) ?? [],
    })
    const parentEdges = parentEdgesByChild.get(comment.id) ?? []
    if (parentEdges.length > 1) {
      addIssue({
        severity: 'blocker',
        code: 'invalid-graph',
        entityType: 'Comment',
        legacyId: comment.id,
        path: 'parent',
        message: 'Comment has more than one parent',
      })
    }
    const parentId = parentEdges[0]?.b ?? null
    if (parentId === comment.id) {
      addIssue({
        severity: 'blocker',
        code: 'invalid-graph',
        entityType: 'Comment',
        legacyId: comment.id,
        path: 'parent',
        message: 'Comment cannot be its own parent',
      })
    }
    if (parentId && (parentEdgesByChild.get(parentId) ?? []).length > 0) {
      addIssue({
        severity: 'blocker',
        code: 'target-model-gap',
        entityType: 'Comment',
        legacyId: comment.id,
        path: 'parent',
        message:
          'Legacy comment depth exceeds the target one-reply-level model',
      })
    }
    if (parentId && surveyEdge) {
      const parentSurvey = one(surveyEdgesByComment.get(parentId) ?? [])
      if (!parentSurvey || parentSurvey.b !== surveyEdge.b) {
        addIssue({
          severity: 'blocker',
          code: 'invalid-graph',
          entityType: 'Comment',
          legacyId: comment.id,
          path: 'parent.survey',
          message: 'Comment parent belongs to a different Survey',
        })
      }
    }
    const targetIdentity = identity('survey-comment', comment.id)
    const targetId = input.targetIdFor(targetIdentity)
    commentTargetIds.set(comment.id, targetId)
    const message = replacement(
      'comment-message',
      comment.id,
      comment.message ?? '',
    )
    if (
      message.trim() !== message ||
      message.length < 1 ||
      message.length > 5_000
    ) {
      addIssue({
        severity: 'blocker',
        code: 'invalid-target-value',
        entityType: 'Comment',
        legacyId: comment.id,
        path: 'message',
        message: 'Comment message is not representable by target schema',
      })
    }
    if (comment.display === null) {
      addIssue({
        severity: 'blocker',
        code: 'target-model-gap',
        entityType: 'Comment',
        legacyId: comment.id,
        path: 'display',
        message: 'Null comment moderation has no reviewed target state',
      })
    }
    if (!surveyEdge || !actor) continue
    addRecord({
      identity: targetIdentity,
      value: {
        kind: 'survey-comment',
        surveyId: surveyTargetIds.get(surveyEdge.b) ?? '',
        parentId: parentId
          ? input.targetIdFor(identity('survey-comment', parentId))
          : null,
        actorId: actor.targetActorId,
        actorDisplayName: actor.targetDisplayName,
        message,
        moderation: comment.display === 'INACTIVE' ? 'hidden' : 'visible',
        revision: 0,
        createdAt: canonicalSurveyInstant(comment.createdAt),
        updatedAt: canonicalSurveyInstant(comment.updatedAt),
      },
    })
  }

  const reactionKeys = new Set<string>()
  for (const like of records.likes) {
    const commentEdge = exactlyOne(
      commentLikeEdgesByLike.get(like.id) ?? [],
      'Like',
      like.id,
      'comment',
    )
    const surveyLikeEdges = surveyLikeEdgesByLike.get(like.id) ?? []
    if (surveyLikeEdges.length > 0) {
      addIssue({
        severity: 'blocker',
        code: 'target-model-gap',
        entityType: 'Like',
        legacyId: like.id,
        path: 'survey',
        message:
          'Survey-level Like has no target model and cannot be discarded',
      })
    }
    const actor = resolveActor({
      entityType: 'Like',
      legacyId: like.id,
      userTemp: like.userTemp,
      userEdges: likeUserEdgesByLike.get(like.id) ?? [],
    })
    if (!commentEdge || !actor) continue
    const targetCommentId = commentTargetIds.get(commentEdge.a)
    if (!targetCommentId) continue
    const key = `${targetCommentId}:${actor.targetActorId}`
    if (reactionKeys.has(key)) {
      addIssue({
        severity: 'blocker',
        code: 'duplicate-target-value',
        entityType: 'Like',
        legacyId: like.id,
        path: 'comment/actor',
        message: 'Duplicate legacy reactions collapse to one target reaction',
      })
    }
    reactionKeys.add(key)
    addRecord({
      identity: identity('survey-reaction', like.id),
      value: {
        kind: 'survey-reaction',
        commentId: targetCommentId,
        actorId: actor.targetActorId,
        actorDisplayName: actor.targetDisplayName,
        reaction: like.type === 'LIKE' ? 'like' : 'dislike',
        createdAt: canonicalSurveyInstant(like.createdAt),
        updatedAt: canonicalSurveyInstant(like.updatedAt),
      },
    })
  }

  for (const comment of records.comments) {
    const related = (likeEdgesByComment.get(comment.id) ?? []).flatMap(
      (edge) => {
        const value = maps.likes.get(edge.b)
        return value ? [value] : []
      },
    )
    const likes = related.filter(({ type }) => type === 'LIKE').length
    const dislikes = related.filter(({ type }) => type === 'DISLIKE').length
    if (
      comment.totalLikesCount !== likes ||
      comment.totalDislikesCount !== dislikes
    ) {
      addIssue({
        severity: 'blocker',
        code: 'counter-drift',
        entityType: 'Comment',
        legacyId: comment.id,
        path: 'totalLikesCount/totalDislikesCount',
        message:
          'Stored Comment reaction counters disagree with derived relations',
      })
    }
  }
  for (const survey of records.surveys) {
    const comments = (commentEdgesBySurvey.get(survey.id) ?? []).length
    const surveyLikes = relations.surveyLikes.filter(
      (edge) => edge.b === survey.id,
    )
    const likes = surveyLikes.filter(
      (edge) => maps.likes.get(edge.a)?.type === 'LIKE',
    ).length
    const dislikes = surveyLikes.filter(
      (edge) => maps.likes.get(edge.a)?.type === 'DISLIKE',
    ).length
    if (
      survey.totalCommentsCount !== comments ||
      survey.totalLikesCount !== likes ||
      survey.totalDislikesCount !== dislikes
    ) {
      addIssue({
        severity: 'blocker',
        code: 'counter-drift',
        entityType: 'Survey',
        legacyId: survey.id,
        path: 'total*Count',
        message: 'Stored Survey counters disagree with derived relations',
      })
    }
  }

  for (const user of records.users) {
    addRecord({
      identity: identity('SurveyEvidence:UsersUser', user.entityId),
      value: {
        kind: 'survey-mapping-evidence',
        sourceEntityType: 'UsersUser',
        sourceLegacyId: user.entityId,
        disposition: used.actors.has(user.externalId)
          ? 'external-id-mapped-to-target-actor'
          : 'unused-mirror-retained-as-source-evidence',
      },
    })
  }
  for (const mirror of records.documentMirrors) {
    addRecord({
      identity: identity('SurveyEvidence:DocumentsDocument', mirror.entityId),
      value: {
        kind: 'survey-mapping-evidence',
        sourceEntityType: 'DocumentsDocument',
        sourceLegacyId: mirror.entityId,
        disposition: used.documents.has(mirror.externalId)
          ? 'external-id-mapped-to-target-document'
          : 'unused-mirror-retained-as-source-evidence',
      },
    })
  }

  const unused = (
    values: readonly string[],
    usedValues: ReadonlySet<string>,
    label: string,
  ): void => {
    for (const value of values) {
      if (!usedValues.has(value)) {
        addIssue({
          severity: 'blocker',
          code: 'unused-decision',
          entityType: 'Decision',
          legacyId: value,
          path: label,
          message:
            'Reviewed Survey decision was not consumed by this source snapshot',
        })
      }
    }
  }
  unused(
    input.decisions.translationSelections.map(
      ({ kind, ownerId }) => `${kind}:${ownerId}`,
    ),
    used.translations,
    'translationSelections',
  )
  unused(
    input.decisions.actorMappings.map(({ legacyActorId }) => legacyActorId),
    used.actors,
    'actorMappings',
  )
  unused(
    input.decisions.documentMappings.map(
      ({ legacyDocumentId }) => legacyDocumentId,
    ),
    used.documents,
    'documentMappings',
  )
  unused(
    input.decisions.categoryStateResolutions.map(
      ({ categoryId }) => categoryId,
    ),
    used.categoryStates,
    'categoryStateResolutions',
  )
  unused(
    input.decisions.surveyQuestionOrder.map(({ surveyId }) => surveyId),
    used.questionOrders,
    'surveyQuestionOrder',
  )
  unused(
    input.decisions.questionVariantOrder.map(({ questionId }) => questionId),
    used.variantOrders,
    'questionVariantOrder',
  )
  unused(
    input.decisions.surveyAttachmentOrder.map(({ surveyId }) => surveyId),
    used.attachmentOrders,
    'surveyAttachmentOrder',
  )
  unused(
    input.decisions.lifecycleResolutions.map(({ surveyId }) => surveyId),
    used.lifecycle,
    'lifecycleResolutions',
  )
  unused(
    input.decisions.demographicDecisions.map(
      ({ surveyId, legacyActorId }) => `${surveyId}:${legacyActorId}`,
    ),
    used.demographics,
    'demographicDecisions',
  )
  unused(
    input.decisions.richTextReplacements.map(
      ({ kind, legacyId }) => `${kind}:${legacyId}`,
    ),
    used.richText,
    'richTextReplacements',
  )
  unused(
    input.decisions.valueReplacements.map(
      ({ kind, legacyId }) => `${kind}:${legacyId}`,
    ),
    used.values,
    'valueReplacements',
  )
  unused(
    input.decisions.ambiguousTimestampApprovals.map(({ path }) => path),
    used.timestamps,
    'ambiguousTimestampApprovals',
  )

  const featureEnabled = source.manifest.featureAssignment === 'active'
  const capturedAt = Date.parse(source.manifest.capturedAt)
  const visible = records.surveys.filter((survey) => {
    const resolution = lifecycleBySurvey.get(survey.id)
    if (
      !featureEnabled ||
      !resolution ||
      resolution.visibility !== 'public' ||
      resolution.startsAt === null ||
      resolution.endsAt === null ||
      capturedAt < Date.parse(resolution.startsAt)
    ) {
      return false
    }
    return (
      resolution.lifecycle === 'finished' ||
      (resolution.lifecycle === 'active' &&
        capturedAt < Date.parse(resolution.endsAt)) ||
      (resolution.lifecycle === 'scheduled' &&
        capturedAt >= Date.parse(resolution.startsAt) &&
        capturedAt < Date.parse(resolution.endsAt))
    )
  })
  const publicRoutes = featureEnabled
    ? [
        '/survey',
        '/survey/about',
        '/survey/all',
        ...visible.flatMap((survey) => {
          const targetId = surveyTargetIds.get(survey.id)
          return targetId
            ? [`/survey/show/${targetId}`, `/survey/show/${targetId}/results`]
            : []
        }),
      ].sort()
    : []
  const legacyRoutes = visible
    .flatMap((survey) => {
      const targetId = surveyTargetIds.get(survey.id)
      return targetId
        ? [
            {
              legacyPath: `/survey/show/${survey.id}`,
              canonicalPath: `/survey/show/${targetId}`,
            },
            {
              legacyPath: `/survey/show/${survey.id}/results`,
              canonicalPath: `/survey/show/${targetId}/results`,
            },
          ]
        : []
    })
    .sort((left, right) => left.legacyPath.localeCompare(right.legacyPath))

  const loadOrder: Readonly<Record<SurveyMigrationValue['kind'], number>> = {
    'survey-settings': 0,
    'survey-category': 1,
    'survey-stored-object': 2,
    'survey-survey': 3,
    'survey-document': 4,
    'survey-attachment': 5,
    'survey-question': 6,
    'survey-variant': 7,
    'survey-submission': 8,
    'survey-answer': 9,
    'survey-answer-variant': 10,
    'survey-comment': 11,
    'survey-reaction': 12,
    'survey-mapping-evidence': 13,
  }
  planRecords.sort((left, right) => {
    const byKind = loadOrder[left.value.kind] - loadOrder[right.value.kind]
    if (byKind !== 0) return byKind
    if (
      left.value.kind === 'survey-comment' &&
      right.value.kind === 'survey-comment' &&
      (left.value.parentId === null) !== (right.value.parentId === null)
    ) {
      return left.value.parentId === null ? -1 : 1
    }
    return `${left.identity.entityType}:${left.identity.legacyId}`.localeCompare(
      `${right.identity.entityType}:${right.identity.legacyId}`,
    )
  })
  plannedObjects.sort((left, right) =>
    left.target.objectId.localeCompare(right.target.objectId),
  )
  const counts = Object.fromEntries(
    planRecords
      .map(({ value }) => value.kind)
      .reduce((entries, kind) => {
        entries.set(kind, (entries.get(kind) ?? 0) + 1)
        return entries
      }, new Map<SurveyMigrationValue['kind'], number>()),
  ) as Readonly<Record<SurveyMigrationValue['kind'], number>>
  const lifecycleCounts = {
    draft: 0,
    scheduled: 0,
    active: 0,
    finished: 0,
  }
  for (const resolution of lifecycleBySurvey.values()) {
    lifecycleCounts[resolution.lifecycle] += 1
  }

  return {
    featureEnabled,
    sourceAdapter: selectSurveySourceAdapter(source.manifest.sourceVersion),
    coreAssignment: source.manifest.coreAssignment,
    records: planRecords,
    objects: plannedObjects,
    actors: [...actorReferences.values()].sort((left, right) =>
      left.legacyActorId.localeCompare(right.legacyActorId),
    ),
    documents: [...documentReferences.values()].sort((left, right) =>
      left.legacyDocumentId.localeCompare(right.legacyDocumentId),
    ),
    issues: issues.sort(issueSort),
    counts,
    sourceCounts: createSurveySourceCounts(records),
    lifecycleCounts,
    publicRoutes,
    legacyRoutes,
    sourceInventoryChecksum: checksumJson({
      sourceCounts: createSurveySourceCounts(records),
      recordsChecksum: source.manifest.recordsChecksum,
      objectsChecksum: source.manifest.objectsChecksum,
      tableChecksums: source.manifest.tableChecksums,
    } as unknown as JsonValue),
  }
}
