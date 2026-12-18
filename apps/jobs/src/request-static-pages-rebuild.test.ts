import { describe, expect, it } from 'vitest'

import { parseStaticPagesRebuildArguments } from './request-static-pages-rebuild'

describe('manual Static Pages rebuild arguments', () => {
  it('parses an explicit, replayable request', () => {
    expect(
      parseStaticPagesRebuildArguments([
        '--municipality-id',
        '00000000-0000-4000-8000-000000000001',
        '--generation',
        'manual_seed_001',
        '--idempotency-key',
        'manual:seed:001',
      ]),
    ).toEqual({
      municipalityId: '00000000-0000-4000-8000-000000000001',
      generation: 'manual_seed_001',
      idempotencyKey: 'manual:seed:001',
    })
  })

  it.each([
    ['--unknown', 'value'],
    ['--municipality-id'],
    ['--generation', 'first', '--generation', 'second'],
  ])('rejects malformed arguments %j', (...arguments_) => {
    expect(() => parseStaticPagesRebuildArguments(arguments_)).toThrow()
  })
})
