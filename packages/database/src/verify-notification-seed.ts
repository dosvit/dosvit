import type { NotificationTestFixture } from './notification-test-fixture'
import { assertCanonicalRows } from './seed-verification'
import type {
  notificationAttempts,
  notificationRequests,
  notificationSuppressions,
} from './tenant/schema'

type SelectRow<Table extends { readonly $inferSelect: unknown }> =
  Table['$inferSelect']

export type NotificationSeedRows = {
  readonly requests: readonly SelectRow<typeof notificationRequests>[]
  readonly attempts: readonly SelectRow<typeof notificationAttempts>[]
  readonly suppressions: readonly SelectRow<typeof notificationSuppressions>[]
}

export const assertNotificationSeed = (input: {
  readonly fixture: NotificationTestFixture
  readonly rows: NotificationSeedRows
}): void => {
  assertCanonicalRows(
    'Notification delivery',
    'requests',
    input.rows.requests,
    input.fixture.requests,
  )
  assertCanonicalRows(
    'Notification delivery',
    'attempts',
    input.rows.attempts,
    input.fixture.attempts,
  )
  assertCanonicalRows(
    'Notification delivery',
    'suppressions',
    input.rows.suppressions,
    input.fixture.suppressions,
  )
}
