import { getTableConfig } from 'drizzle-orm/pg-core'
import { describe, expect, it } from 'vitest'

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
  surveySubmissions,
  surveys,
  surveyVariants,
} from './schema'

const domainTables = [
  surveyCategories,
  surveys,
  surveyLifecycleIntents,
  surveyNotificationIntents,
  surveyDocuments,
  surveyAttachments,
  surveyQuestions,
  surveyVariants,
  surveySubmissions,
  surveyAnswers,
  surveyAnswerVariants,
  surveyComments,
  surveyCommentReactions,
] as const

describe('Survey Drizzle schema', () => {
  it('uses a database-per-municipality model with no tenant discriminator', () => {
    for (const table of domainTables) {
      expect(
        getTableConfig(table).columns.map((column) => column.name),
      ).not.toContain('municipalityId')
    }
  })

  it('enforces questionnaire and answer ownership with composite foreign keys', () => {
    expect(getTableConfig(surveyVariants).foreignKeys).toHaveLength(1)
    expect(getTableConfig(surveyAnswers).foreignKeys).toHaveLength(2)
    expect(getTableConfig(surveyAnswerVariants).foreignKeys).toHaveLength(2)
    expect(
      getTableConfig(surveyQuestions).indexes.map((index) => index.config.name),
    ).toContain('survey_questions_position_unique')
    expect(
      getTableConfig(surveyVariants).indexes.map((index) => index.config.name),
    ).toContain('survey_variants_position_unique')
  })

  it('makes one submission and one reaction per actor a database invariant', () => {
    expect(
      getTableConfig(surveySubmissions).indexes.map(
        (index) => index.config.name,
      ),
    ).toContain('survey_submissions_actor_unique')
    expect(getTableConfig(surveyCommentReactions).primaryKeys).toHaveLength(1)
    expect(getTableConfig(surveyComments).foreignKeys).toHaveLength(2)
  })

  it('keeps lifecycle side effects durable without storing derived lifecycle truth', () => {
    const config = getTableConfig(surveyLifecycleIntents)
    expect(config.primaryKeys).toHaveLength(1)
    expect(config.foreignKeys).toHaveLength(1)
    expect(config.indexes.map((index) => index.config.name)).toContain(
      'survey_lifecycle_intents_due_index',
    )
    expect(config.checks.map((value) => value.name)).toContain(
      'survey_lifecycle_intents_revision_check',
    )
    expect(config.columns.map((column) => column.name)).not.toContain(
      'lifecycle',
    )
  })

  it('persists deduplicated actor-addressed notification intents for durable delivery', () => {
    const config = getTableConfig(surveyNotificationIntents)

    expect(config.foreignKeys).toHaveLength(2)
    expect(config.indexes.map((index) => index.config.name)).toEqual(
      expect.arrayContaining([
        'survey_notification_intents_source_unique',
        'survey_notification_intents_due_index',
        'survey_notification_intents_actor_index',
      ]),
    )
    expect(config.checks.map((value) => value.name)).toEqual(
      expect.arrayContaining([
        'survey_notification_intents_source_key_check',
        'survey_notification_intents_revision_check',
        'survey_notification_intents_shape_check',
        'survey_notification_intents_timestamps_check',
      ]),
    )
  })
})
