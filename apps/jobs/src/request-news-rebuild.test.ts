import { describe, expect, it } from 'vitest'

import { parseNewsRebuildArguments } from './request-news-rebuild'

describe('manual News rebuild arguments', () => {
  it('parses an explicit replayable request', () => {
    expect(
      parseNewsRebuildArguments([
        '--municipality-id',
        '00000000-0000-4000-8000-000000000001',
        '--generation',
        'manual_news_001',
        '--idempotency-key',
        'manual:news:001',
      ]),
    ).toEqual({
      municipalityId: '00000000-0000-4000-8000-000000000001',
      generation: 'manual_news_001',
      idempotencyKey: 'manual:news:001',
    })
  })

  it.each([
    ['--unknown', 'value'],
    ['--municipality-id'],
    ['--generation', 'first', '--generation', 'second'],
  ])('rejects malformed arguments %j', (...arguments_) => {
    expect(() => parseNewsRebuildArguments(arguments_)).toThrow()
  })
})
