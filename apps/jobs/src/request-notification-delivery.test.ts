import { describe, expect, it } from 'vitest'

import { parseNotificationDeliveryArguments } from './request-notification-delivery'

describe('manual notification delivery arguments', () => {
  it('parses an opaque replayable request without recipient content', () => {
    expect(
      parseNotificationDeliveryArguments([
        '--municipality-id',
        '10000000-0000-4000-8000-000000000001',
        '--request-id',
        '20000000-0000-4000-8000-000000000001',
        '--idempotency-key',
        'manual:notification:001',
      ]),
    ).toEqual({
      municipalityId: '10000000-0000-4000-8000-000000000001',
      requestId: '20000000-0000-4000-8000-000000000001',
      idempotencyKey: 'manual:notification:001',
    })
  })

  it.each([
    ['--unknown', 'value'],
    ['--municipality-id', '10000000-0000-4000-8000-000000000001'],
    [
      '--municipality-id',
      'not-a-uuid',
      '--request-id',
      '20000000-0000-4000-8000-000000000001',
    ],
    [
      '--request-id',
      '20000000-0000-4000-8000-000000000001',
      '--request-id',
      '20000000-0000-4000-8000-000000000002',
    ],
  ])('rejects malformed arguments %j', (...arguments_) => {
    expect(() => parseNotificationDeliveryArguments(arguments_)).toThrow()
  })
})
