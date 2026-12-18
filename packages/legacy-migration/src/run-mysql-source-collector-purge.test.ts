import { describe, expect, it } from 'vitest'

import { parseCollectorArtifactPurgeArguments } from './run-mysql-source-collector-purge'

describe('collector artifact purge CLI arguments', () => {
  it('parses explicit dry-run and confirmed apply modes', () => {
    expect(
      parseCollectorArtifactPurgeArguments([
        '--artifact-path',
        '/private/migrations/source.enc.json',
      ]),
    ).toEqual({
      artifactPath: '/private/migrations/source.enc.json',
      apply: false,
    })
    expect(
      parseCollectorArtifactPurgeArguments([
        '--artifact-path',
        '/private/migrations/source.enc.json',
        '--apply',
        '--confirm',
        `PURGE:${'a'.repeat(36)}:${'b'.repeat(64)}`,
      ]),
    ).toEqual({
      artifactPath: '/private/migrations/source.enc.json',
      apply: true,
      confirmation: `PURGE:${'a'.repeat(36)}:${'b'.repeat(64)}`,
    })
  })

  it('rejects implicit paths, unknown arguments, and confirmation in dry-run', () => {
    expect(() =>
      parseCollectorArtifactPurgeArguments([
        '--artifact-path',
        'relative.enc.json',
      ]),
    ).toThrow(/absolute --artifact-path/u)
    expect(() =>
      parseCollectorArtifactPurgeArguments([
        '--artifact-path',
        '/private/source.enc.json',
        '--unknown',
      ]),
    ).toThrow(/unsupported argument/u)
    expect(() =>
      parseCollectorArtifactPurgeArguments([
        '--artifact-path',
        '/private/source.enc.json',
        '--confirm',
        'unused',
      ]),
    ).toThrow(/only with --apply/u)
  })
})
