import { describe, expect, it } from 'vitest'

import { parseEnterprisesRegistryRebuildArguments } from './request-enterprises-registry-rebuild'

describe('manual Enterprises Registry rebuild arguments', () => {
  it('parses an explicit replayable request', () => {
    expect(
      parseEnterprisesRegistryRebuildArguments([
        '--municipality-id',
        '00000000-0000-4000-8000-000000000001',
        '--generation',
        'manual_enterprises_registry_001',
        '--idempotency-key',
        'manual:enterprises-registry:001',
      ]),
    ).toEqual({
      municipalityId: '00000000-0000-4000-8000-000000000001',
      generation: 'manual_enterprises_registry_001',
      idempotencyKey: 'manual:enterprises-registry:001',
    })
  })

  it.each([
    ['--unknown', 'value'],
    ['--municipality-id'],
    ['--generation', 'first', '--generation', 'second'],
  ])('rejects malformed arguments %j', (...arguments_) => {
    expect(() => parseEnterprisesRegistryRebuildArguments(arguments_)).toThrow()
  })
})
