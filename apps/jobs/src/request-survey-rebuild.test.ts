import { describe, expect, it } from 'vitest'

import { parseSurveyRebuildArguments } from './request-survey-rebuild'

describe('manual Survey rebuild arguments', () => {
  it('parses an explicit replayable request', () => {
    expect(
      parseSurveyRebuildArguments([
        '--municipality-id',
        '00000000-0000-4000-8000-000000000001',
        '--generation',
        'manual_survey_001',
        '--idempotency-key',
        'manual:survey:001',
      ]),
    ).toEqual({
      municipalityId: '00000000-0000-4000-8000-000000000001',
      generation: 'manual_survey_001',
      idempotencyKey: 'manual:survey:001',
    })
  })

  it.each([
    ['--unknown', 'value'],
    ['--municipality-id'],
    ['--generation', 'first', '--generation', 'second'],
  ])('rejects malformed arguments %j', (...arguments_) => {
    expect(() => parseSurveyRebuildArguments(arguments_)).toThrow()
  })
})
