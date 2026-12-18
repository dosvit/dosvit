import { getTableConfig } from 'drizzle-orm/pg-core'
import { describe, expect, it } from 'vitest'

import {
  appealFileMediaType,
  appealFileRole,
  appealFiles,
  appealNotificationDeliveries,
  appealNotificationState,
  appealSettings,
  appealSettingsDocuments,
  appealSource,
  appealState,
  appealStatusBehavior,
  appealStatusEvents,
  appealStatuses,
  appealStatusTransitions,
  appeals,
  appealTopics,
  appealType,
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

describe('Appeals Drizzle schema', () => {
  it('keeps settings and mutable counters as independent singleton rows', () => {
    expect(checkNames(appealSettings)).toEqual(
      expect.arrayContaining([
        'appeal_settings_singleton_check',
        'appeal_settings_profile_requirements_check',
        'appeal_settings_policy_content_check',
        'appeal_settings_revision_check',
      ]),
    )
    expect(checkNames(appealState)).toEqual(
      expect.arrayContaining([
        'appeal_state_singleton_check',
        'appeal_state_number_sequence_check',
        'appeal_state_workflow_revision_check',
      ]),
    )
    expect(indexNames(appealSettingsDocuments)).toContain(
      'appeal_settings_documents_position_unique',
    )
  })

  it('defines exact domain enums and constrained workflow dictionaries', () => {
    expect(appealType.enumValues).toEqual([
      'proposal',
      'complaint',
      'application',
    ])
    expect(appealSource.enumValues).toEqual(['citizen', 'admin'])
    expect(appealStatusBehavior.enumValues).toEqual([
      'submitted',
      'in-review',
      'action-required',
      'resolved',
      'rejected',
      'legacy-other',
    ])
    expect(indexNames(appealTopics)).toContain('appeal_topics_code_unique')
    expect(indexNames(appealStatuses)).toEqual(
      expect.arrayContaining([
        'appeal_statuses_code_unique',
        'appeal_statuses_active_initial_unique',
      ]),
    )
    expect(checkNames(appealStatuses)).toContain(
      'appeal_statuses_initial_check',
    )
    expect(indexNames(appealStatusTransitions)).toContain(
      'appeal_status_transitions_edge_unique',
    )
    expect(checkNames(appealStatusTransitions)).toContain(
      'appeal_status_transitions_edge_check',
    )
  })

  it('protects numbering, rich content, actor snapshots, and responsible shape', () => {
    expect(indexNames(appeals)).toContain('appeals_number_unique')
    expect(checkNames(appeals)).toEqual(
      expect.arrayContaining([
        'appeals_number_check',
        'appeals_actor_snapshot_check',
        'appeals_source_actor_check',
        'appeals_body_check',
        'appeals_response_check',
        'appeals_address_check',
        'appeals_responsible_check',
        'appeals_responsible_snapshot_check',
        'appeals_revision_check',
      ]),
    )
  })

  it('keeps file relation identity, object ownership, role order, and snapshots', () => {
    expect(appealFileRole.enumValues).toEqual([
      'cover',
      'gallery',
      'video',
      'document',
    ])
    expect(appealFileMediaType.enumValues).toEqual([
      'image/jpeg',
      'image/png',
      'video/mp4',
      'application/pdf',
    ])
    expect(indexNames(appealFiles)).toEqual(
      expect.arrayContaining([
        'appeal_files_object_unique',
        'appeal_files_role_position_unique',
      ]),
    )
    expect(checkNames(appealFiles)).toEqual(
      expect.arrayContaining([
        'appeal_files_position_check',
        'appeal_files_role_media_check',
        'appeal_files_snapshot_check',
      ]),
    )
    expect(getTableConfig(appealFiles).foreignKeys).toHaveLength(2)
  })

  it('stores append-only history snapshots without mutable status foreign keys', () => {
    const config = getTableConfig(appealStatusEvents)
    expect(config.foreignKeys).toHaveLength(1)
    expect(config.columns.map((column) => column.name)).toEqual(
      expect.arrayContaining([
        'from_status_snapshot',
        'to_status_snapshot',
        'actor_snapshot',
      ]),
    )
    expect(indexNames(appealStatusEvents)).toContain(
      'appeal_status_events_position_unique',
    )
    expect(checkNames(appealStatusEvents)).toContain(
      'appeal_status_events_snapshot_check',
    )
  })

  it('constrains durable notification queue states and retry scheduling', () => {
    expect(appealNotificationState.enumValues).toEqual([
      'pending',
      'delivered',
      'failed',
      'cancelled',
    ])
    expect(indexNames(appealNotificationDeliveries)).toEqual(
      expect.arrayContaining([
        'appeal_notification_deliveries_queue_index',
        'appeal_notification_deliveries_appeal_index',
      ]),
    )
    expect(checkNames(appealNotificationDeliveries)).toEqual(
      expect.arrayContaining([
        'appeal_notification_deliveries_state_check',
        'appeal_notification_deliveries_attempt_check',
        'appeal_notification_deliveries_timestamp_check',
      ]),
    )
  })

  it('uses the selected municipality database instead of tenant columns', () => {
    for (const table of [
      appealSettings,
      appealSettingsDocuments,
      appealState,
      appealTopics,
      appealStatuses,
      appealStatusTransitions,
      appeals,
      appealFiles,
      appealStatusEvents,
      appealNotificationDeliveries,
    ]) {
      expect(
        getTableConfig(table).columns.map((column) => column.name),
      ).not.toContain('municipality_id')
    }
  })
})
