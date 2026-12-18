import { getTableConfig } from 'drizzle-orm/pg-core'
import { describe, expect, it } from 'vitest'

import {
  notificationAttempts,
  notificationRequests,
  notificationSuppressions,
} from './schema'

const names = (table: Parameters<typeof getTableConfig>[0]) => {
  const config = getTableConfig(table)
  return {
    checks: config.checks.map(({ name }) => name).sort(),
    indexes: config.indexes.map(({ config: index }) => index.name).sort(),
  }
}

describe('notification Drizzle schema', () => {
  it('constrains immutable request identity, queue state, and bounded content', () => {
    expect(names(notificationRequests)).toEqual({
      checks: [
        'notification_requests_attempt_count_check',
        'notification_requests_error_code_check',
        'notification_requests_feature_key_check',
        'notification_requests_idempotency_key_check',
        'notification_requests_payload_check',
        'notification_requests_recipient_check',
        'notification_requests_state_shape_check',
        'notification_requests_template_key_check',
        'notification_requests_timestamps_check',
      ],
      indexes: [
        'notification_requests_feature_index',
        'notification_requests_logical_unique',
        'notification_requests_queue_index',
      ],
    })
  })

  it('keeps attempts append-shaped and suppressions scoped', () => {
    expect(names(notificationAttempts).checks).toEqual([
      'notification_attempts_number_check',
      'notification_attempts_result_shape_check',
      'notification_attempts_timestamps_check',
    ])
    expect(names(notificationSuppressions).checks).toEqual([
      'notification_suppressions_reason_check',
      'notification_suppressions_recipient_check',
      'notification_suppressions_scope_check',
      'notification_suppressions_timestamps_check',
    ])
  })
})
