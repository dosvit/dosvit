import { describe, expect, it } from 'vitest'

import { parseProzorroSyncArguments } from './request-prozorro-sync'

const municipalityId = '10000000-0000-4000-8000-000000000001'

describe('manual Prozorro synchronization arguments', () => {
  it('parses an explicit bounded lookback and idempotency key', () => {
    expect(
      parseProzorroSyncArguments([
        '--municipality-id',
        municipalityId,
        '--lookback-hours',
        '72',
        '--idempotency-key',
        'manual:prozorro:001',
      ]),
    ).toEqual({
      municipalityId,
      lookbackHours: 72,
      idempotencyKey: 'manual:prozorro:001',
    })
  })

  it('requires one municipality and rejects an unbounded lookback', () => {
    expect(() => parseProzorroSyncArguments([])).toThrow(/Usage/u)
    expect(() =>
      parseProzorroSyncArguments([
        '--municipality-id',
        municipalityId,
        '--lookback-hours',
        '8761',
      ]),
    ).toThrow(/1 to 8760/u)
  })
})
