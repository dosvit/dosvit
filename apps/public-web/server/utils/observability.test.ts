import type { H3Event } from 'h3'
import { describe, expect, it, vi } from 'vitest'

import {
  getForwardedObservabilityHeaders,
  setServerRequestObservation,
} from './observability'

describe('public host observability forwarding', () => {
  it('forwards only the generated request and trace identifiers', () => {
    const event = { context: {} } as H3Event
    setServerRequestObservation(event, {
      requestId: 'request-1',
      traceparent: '00-00000000000000000000000000000001-0000000000000001-01',
      finish: vi.fn(),
    })

    expect(getForwardedObservabilityHeaders(event)).toEqual({
      'x-request-id': 'request-1',
      traceparent: '00-00000000000000000000000000000001-0000000000000001-01',
    })
  })
})
