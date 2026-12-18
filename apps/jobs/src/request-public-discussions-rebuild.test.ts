import { describe, expect, it } from 'vitest'

import { parsePublicDiscussionsRebuildArguments } from './request-public-discussions-rebuild'

describe('manual Public Discussions rebuild arguments', () => {
  it('parses an explicit replayable request', () => {
    expect(
      parsePublicDiscussionsRebuildArguments([
        '--municipality-id',
        '00000000-0000-4000-8000-000000000001',
        '--generation',
        'manual_public_discussions_001',
        '--idempotency-key',
        'manual:public-discussions:001',
      ]),
    ).toEqual({
      municipalityId: '00000000-0000-4000-8000-000000000001',
      generation: 'manual_public_discussions_001',
      idempotencyKey: 'manual:public-discussions:001',
    })
  })

  it.each([
    ['--unknown', 'value'],
    ['--municipality-id'],
    ['--generation', 'first', '--generation', 'second'],
  ])('rejects malformed arguments %j', (...arguments_) => {
    expect(() => parsePublicDiscussionsRebuildArguments(arguments_)).toThrow()
  })
})
