import { describe, expect, it } from 'vitest'

import { parseCalendarRebuildArguments } from './request-calendar-rebuild'

describe('manual Calendar rebuild arguments', () => {
  it('parses an explicit replayable request', () => {
    expect(
      parseCalendarRebuildArguments([
        '--municipality-id',
        '00000000-0000-4000-8000-000000000001',
        '--generation',
        'manual_calendar_001',
        '--idempotency-key',
        'manual:calendar:001',
      ]),
    ).toEqual({
      municipalityId: '00000000-0000-4000-8000-000000000001',
      generation: 'manual_calendar_001',
      idempotencyKey: 'manual:calendar:001',
    })
  })

  it.each([
    ['--unknown', 'value'],
    ['--municipality-id'],
    ['--generation', 'first', '--generation', 'second'],
  ])('rejects malformed arguments %j', (...arguments_) => {
    expect(() => parseCalendarRebuildArguments(arguments_)).toThrow()
  })
})
