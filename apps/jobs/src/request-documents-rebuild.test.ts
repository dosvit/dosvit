import { describe, expect, it } from 'vitest'

import { parseDocumentsRebuildArguments } from './request-documents-rebuild'

describe('manual Documents rebuild arguments', () => {
  it('parses an explicit replayable request', () => {
    expect(
      parseDocumentsRebuildArguments([
        '--municipality-id',
        '00000000-0000-4000-8000-000000000001',
        '--generation',
        'manual_documents_001',
        '--idempotency-key',
        'manual:documents:001',
      ]),
    ).toEqual({
      municipalityId: '00000000-0000-4000-8000-000000000001',
      generation: 'manual_documents_001',
      idempotencyKey: 'manual:documents:001',
    })
  })

  it.each([
    ['--unknown', 'value'],
    ['--municipality-id'],
    ['--generation', 'first', '--generation', 'second'],
  ])('rejects malformed arguments %j', (...arguments_) => {
    expect(() => parseDocumentsRebuildArguments(arguments_)).toThrow()
  })
})
