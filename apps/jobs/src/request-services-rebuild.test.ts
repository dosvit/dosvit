import { describe, expect, it } from 'vitest'

import { parseServicesRebuildArguments } from './request-services-rebuild'

describe('manual Services rebuild arguments', () => {
  it('parses an explicit replayable request', () => {
    expect(
      parseServicesRebuildArguments([
        '--municipality-id',
        '00000000-0000-4000-8000-000000000001',
        '--generation',
        'manual_services_001',
        '--idempotency-key',
        'manual:services:001',
      ]),
    ).toEqual({
      municipalityId: '00000000-0000-4000-8000-000000000001',
      generation: 'manual_services_001',
      idempotencyKey: 'manual:services:001',
    })
  })

  it.each([
    ['--unknown', 'value'],
    ['--municipality-id'],
    ['--generation', 'first', '--generation', 'second'],
  ])('rejects malformed arguments %j', (...arguments_) => {
    expect(() => parseServicesRebuildArguments(arguments_)).toThrow()
  })
})
