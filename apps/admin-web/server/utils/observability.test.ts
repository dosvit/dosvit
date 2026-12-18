import type { H3Event } from 'h3'
import { describe, expect, it, vi } from 'vitest'

import {
  getForwardedObservabilityHeaders,
  setServerRequestObservation,
} from './observability'

describe('administration host observability forwarding', () => {
  it('forwards a request identifier even without an exported trace', () => {
    const event = { context: {} } as H3Event
    setServerRequestObservation(event, {
      requestId: 'request-2',
      finish: vi.fn(),
    })

    expect(getForwardedObservabilityHeaders(event)).toEqual({
      'x-request-id': 'request-2',
    })
  })
})
