import { getTableConfig } from 'drizzle-orm/pg-core'
import { describe, expect, it } from 'vitest'

import {
  petitionCategories,
  petitionFiles,
  petitionHelp,
  petitionLegacyProvenance,
  petitionLifecycle,
  petitionLifecycleEvents,
  petitionNotificationDeliveries,
  petitionNotificationState,
  petitionOutboxIntents,
  petitionReceptionContacts,
  petitionReceptionPoints,
  petitionReceptionSchedules,
  petitionSettings,
  petitionSettingsDocuments,
  petitionSettingsNews,
  petitionSource,
  petitionState,
  petitions,
  petitionVotes,
} from './schema'

const checkNames = (
  table: Parameters<typeof getTableConfig>[0],
): readonly string[] => getTableConfig(table).checks.map((check) => check.name)

const indexNames = (
  table: Parameters<typeof getTableConfig>[0],
): readonly string[] =>
  getTableConfig(table).indexes.flatMap((index) =>
    index.config.name ? [index.config.name] : [],
  )

describe('Petitions Drizzle schema', () => {
  it('separates editable policy, help, and the monotonic number sequence', () => {
    expect(checkNames(petitionSettings)).toEqual(
      expect.arrayContaining([
        'petition_settings_singleton_check',
        'petition_settings_threshold_check',
        'petition_settings_profile_check',
        'petition_settings_consent_check',
      ]),
    )
    expect(checkNames(petitionState)).toEqual(
      expect.arrayContaining([
        'petition_state_singleton_check',
        'petition_state_number_sequence_check',
      ]),
    )
    expect(checkNames(petitionHelp)).toContain('petition_help_content_check')
    expect(indexNames(petitionSettingsNews)).toContain(
      'petition_settings_news_position_unique',
    )
    expect(indexNames(petitionSettingsDocuments)).toContain(
      'petition_settings_documents_position_unique',
    )
  })

  it('defines exact lifecycle/source enums and constrained dictionaries', () => {
    expect(petitionLifecycle.enumValues).toEqual([
      'pending-moderation',
      'collecting',
      'insufficient-support',
      'awaiting-response',
      'answered',
      'rejected',
    ])
    expect(petitionSource.enumValues).toEqual(['citizen', 'admin'])
    expect(indexNames(petitionCategories)).toContain(
      'petition_categories_code_unique',
    )
    expect(indexNames(petitionReceptionSchedules)).toContain(
      'petition_reception_schedules_position_unique',
    )
    expect(indexNames(petitionReceptionContacts)).toContain(
      'petition_reception_contacts_position_unique',
    )
  })

  it('protects numbering, lifecycle timelines, content, and snapshots', () => {
    expect(indexNames(petitions)).toContain('petitions_number_unique')
    expect(checkNames(petitions)).toEqual(
      expect.arrayContaining([
        'petitions_actor_snapshot_check',
        'petitions_source_actor_check',
        'petitions_body_check',
        'petitions_response_check',
        'petitions_responsible_check',
        'petitions_lifecycle_timeline_check',
        'petitions_answer_check',
        'petitions_revision_check',
      ]),
    )
    expect(checkNames(petitionLegacyProvenance)).toContain(
      'petition_legacy_provenance_number_check',
    )
    expect(
      getTableConfig(petitionLegacyProvenance).columns.map(
        (column) => column.name,
      ),
    ).toEqual(['petitionId', 'legacyNumber', 'legacyNumberBackup'])
  })

  it('has database backstops for file identity and duplicate signatures', () => {
    expect(indexNames(petitionFiles)).toEqual(
      expect.arrayContaining([
        'petition_files_object_unique',
        'petition_files_role_position_unique',
      ]),
    )
    expect(checkNames(petitionFiles)).toEqual(
      expect.arrayContaining([
        'petition_files_position_check',
        'petition_files_media_check',
        'petition_files_snapshot_check',
      ]),
    )
    expect(getTableConfig(petitionVotes).primaryKeys).toHaveLength(1)
    expect(checkNames(petitionVotes)).toEqual(
      expect.arrayContaining([
        'petition_votes_snapshot_check',
        'petition_votes_consent_check',
      ]),
    )
  })

  it('stores durable lifecycle and delivery/outbox records', () => {
    expect(indexNames(petitionLifecycleEvents)).toContain(
      'petition_lifecycle_events_position_unique',
    )
    expect(checkNames(petitionLifecycleEvents)).toEqual(
      expect.arrayContaining([
        'petition_lifecycle_events_snapshot_check',
        'petition_lifecycle_events_transition_check',
      ]),
    )
    expect(petitionNotificationState.enumValues).toEqual([
      'pending',
      'delivered',
      'failed',
      'cancelled',
    ])
    expect(indexNames(petitionNotificationDeliveries)).toContain(
      'petition_notification_deliveries_queue_index',
    )
    expect(indexNames(petitionOutboxIntents)).toContain(
      'petition_outbox_intents_available_index',
    )
    expect(indexNames(petitionOutboxIntents)).toContain(
      'petition_outbox_intents_deadline_queue_index',
    )
    expect(checkNames(petitionOutboxIntents)).toEqual(
      expect.arrayContaining([
        'petition_outbox_intents_shape_check',
        'petition_outbox_intents_timestamp_check',
      ]),
    )
  })

  it('uses a selected municipality database rather than tenant columns', () => {
    for (const table of [
      petitionSettings,
      petitionState,
      petitionHelp,
      petitionCategories,
      petitionReceptionPoints,
      petitionReceptionSchedules,
      petitionReceptionContacts,
      petitions,
      petitionLegacyProvenance,
      petitionSettingsNews,
      petitionSettingsDocuments,
      petitionFiles,
      petitionVotes,
      petitionLifecycleEvents,
      petitionNotificationDeliveries,
      petitionOutboxIntents,
    ]) {
      expect(
        getTableConfig(table).columns.map((column) => column.name),
      ).not.toContain('municipality_id')
    }
  })
})
