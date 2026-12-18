import { getTableConfig } from 'drizzle-orm/pg-core'
import { describe, expect, it } from 'vitest'

import {
  publicDiscussionActDocuments,
  publicDiscussionActLifecycleIntents,
  publicDiscussionActReactions,
  publicDiscussionActs,
  publicDiscussionActTags,
  publicDiscussionComments,
  publicDiscussionConsultationActs,
  publicDiscussionConsultationLifecycleIntents,
  publicDiscussionConsultations,
  publicDiscussionContentObjects,
  publicDiscussionLifecycle,
  publicDiscussionNotificationIntents,
  publicDiscussionSectionReactions,
  publicDiscussionSections,
  publicDiscussionsSettings,
  publicDiscussionVisibility,
} from './schema'

describe('Public Discussions Drizzle schema', () => {
  it('keeps singleton, lifecycle, visibility, rich-text, and interval rules in PostgreSQL', () => {
    expect(publicDiscussionLifecycle.enumValues).toEqual([
      'draft',
      'scheduled',
      'open',
      'closed',
      'archived',
    ])
    expect(publicDiscussionVisibility.enumValues).toEqual(['public', 'hidden'])
    expect(
      getTableConfig(publicDiscussionsSettings).checks.map(
        (value) => value.name,
      ),
    ).toEqual(
      expect.arrayContaining([
        'public_discussions_settings_singleton_check',
        'public_discussions_settings_about_check',
        'public_discussions_settings_revision_check',
      ]),
    )
    expect(
      getTableConfig(publicDiscussionActs).checks.map((value) => value.name),
    ).toEqual(
      expect.arrayContaining([
        'public_discussion_acts_intro_check',
        'public_discussion_acts_interval_check',
        'public_discussion_acts_author_check',
        'public_discussion_acts_initiator_check',
        'public_discussion_acts_archive_check',
      ]),
    )
  })

  it('uses the selected municipality database rather than tenant columns', () => {
    for (const table of [
      publicDiscussionsSettings,
      publicDiscussionActs,
      publicDiscussionActLifecycleIntents,
      publicDiscussionNotificationIntents,
      publicDiscussionSections,
      publicDiscussionComments,
      publicDiscussionConsultations,
      publicDiscussionConsultationLifecycleIntents,
    ]) {
      expect(
        getTableConfig(table).columns.map((column) => column.name),
      ).not.toContain('municipality_id')
    }
  })

  it('models exact act targets, ordered relations, and one reaction per actor', () => {
    expect(
      getTableConfig(publicDiscussionComments).checks.map(
        (value) => value.name,
      ),
    ).toContain('public_discussion_comments_target_check')
    expect(getTableConfig(publicDiscussionActTags).primaryKeys).toHaveLength(1)
    expect(
      getTableConfig(publicDiscussionActDocuments).indexes.map(
        (value) => value.config.name,
      ),
    ).toContain('public_discussion_act_documents_position_unique')
    expect(
      getTableConfig(publicDiscussionActReactions).primaryKeys,
    ).toHaveLength(1)
    expect(
      getTableConfig(publicDiscussionSectionReactions).primaryKeys,
    ).toHaveLength(1)
  })

  it('keeps consultations structured and their act ordering deterministic', () => {
    expect(
      getTableConfig(publicDiscussionConsultations).checks.map(
        (value) => value.name,
      ),
    ).toEqual(
      expect.arrayContaining([
        'public_discussion_consultations_description_check',
        'public_discussion_consultations_initiator_check',
        'public_discussion_consultations_address_check',
      ]),
    )
    expect(
      getTableConfig(publicDiscussionConsultationActs).indexes.map(
        (value) => value.config.name,
      ),
    ).toContain('public_discussion_consultation_acts_position_unique')
  })

  it('tracks managed images by exact owner identity and position', () => {
    const table = getTableConfig(publicDiscussionContentObjects)

    expect(table.columns.map((column) => column.name)).toEqual([
      'owner_kind',
      'owner_id',
      'object_id',
      'position',
    ])
    expect(table.primaryKeys).toHaveLength(1)
    expect(table.primaryKeys[0]?.columns.map((column) => column.name)).toEqual([
      'owner_kind',
      'owner_id',
      'position',
    ])
    expect(table.foreignKeys).toHaveLength(1)
    expect(table.indexes.map((value) => value.config.name)).toEqual([
      'public_discussion_content_objects_object_index',
    ])
    expect(table.checks.map((value) => value.name)).toEqual(
      expect.arrayContaining([
        'public_discussion_content_objects_owner_kind_check',
        'public_discussion_content_objects_owner_id_check',
        'public_discussion_content_objects_position_check',
      ]),
    )
  })

  it('keeps importer source hashes nullable and lowercase SHA-256 constrained', () => {
    for (const [table, checkName] of [
      [
        publicDiscussionsSettings,
        'public_discussions_settings_source_html_sha256_check',
      ],
      [publicDiscussionActs, 'public_discussion_acts_source_html_sha256_check'],
      [
        publicDiscussionSections,
        'public_discussion_sections_source_html_sha256_check',
      ],
      [
        publicDiscussionConsultations,
        'public_discussion_consultations_source_html_sha256_check',
      ],
    ] as const) {
      const config = getTableConfig(table)
      const column = config.columns.find(
        (candidate) => candidate.name === 'source_html_sha256',
      )
      expect(column).toBeDefined()
      expect(column?.notNull).toBe(false)
      expect(config.checks.map((value) => value.name)).toContain(checkName)
    }
  })

  it('persists lifecycle side-effect intents separately from editorial state', () => {
    const actConfig = getTableConfig(publicDiscussionActLifecycleIntents)
    const consultationConfig = getTableConfig(
      publicDiscussionConsultationLifecycleIntents,
    )

    expect(actConfig.primaryKeys).toHaveLength(1)
    expect(actConfig.foreignKeys).toHaveLength(1)
    expect(actConfig.indexes.map((index) => index.config.name)).toContain(
      'public_discussion_act_lifecycle_intents_due_index',
    )
    expect(actConfig.checks.map((value) => value.name)).toContain(
      'public_discussion_act_lifecycle_intents_revision_check',
    )
    expect(consultationConfig.foreignKeys).toHaveLength(1)
    expect(
      consultationConfig.indexes.map((index) => index.config.name),
    ).toContain('public_discussion_consultation_lifecycle_intents_due_index')
    expect(consultationConfig.checks.map((value) => value.name)).toContain(
      'public_discussion_consultation_lifecycle_intents_revision_check',
    )
  })

  it('persists deduplicated actor-addressed notification intents for durable delivery', () => {
    const config = getTableConfig(publicDiscussionNotificationIntents)

    expect(config.foreignKeys).toHaveLength(2)
    expect(config.indexes.map((index) => index.config.name)).toEqual(
      expect.arrayContaining([
        'public_discussion_notification_intents_source_unique',
        'public_discussion_notification_intents_due_index',
        'public_discussion_notification_intents_actor_index',
      ]),
    )
    expect(config.checks.map((value) => value.name)).toEqual(
      expect.arrayContaining([
        'public_discussion_notification_intents_source_key_check',
        'public_discussion_notification_intents_revision_check',
        'public_discussion_notification_intents_shape_check',
        'public_discussion_notification_intents_timestamps_check',
      ]),
    )
  })
})
