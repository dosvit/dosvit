import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import fixtureManifest from '../fixtures/test-hromada/fixture-content.migration.json'
import {
  createDeterministicTargetId,
  createLegacyMappingKey,
} from './migration-identity'
import {
  createMigrationScope,
  parseMigrationManifest,
} from './migration-manifest'

const baseManifest = parseMigrationManifest(fixtureManifest)

const legacyIdentity = {
  entityType: 'page',
  legacyId: 'legacy-page-42',
} as const

describe('migration identity', () => {
  it('pins the fictional raw export with the manifest checksum', () => {
    const rawExport = readFileSync(
      new URL(
        '../fixtures/test-hromada/fixture-content.raw.json',
        import.meta.url,
      ),
    )
    const checksum = createHash('sha256').update(rawExport).digest('hex')

    expect(checksum).toBe(baseManifest.source.exportChecksum)
  })

  it('maps a legacy identity to the same UUID on every run', () => {
    const first = createDeterministicTargetId(baseManifest, legacyIdentity)
    const second = createDeterministicTargetId(
      structuredClone(baseManifest),
      legacyIdentity,
    )

    expect(first).toBe(second)
    expect(first).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    )
  })

  it('keeps database and source version in the mapping identity', () => {
    const mapping = createLegacyMappingKey(baseManifest, legacyIdentity)
    const anotherVersion = {
      ...baseManifest,
      source: {
        ...baseManifest.source,
        version: '2.0.0',
      },
    }

    expect(mapping).toContain(baseManifest.source.database)
    expect(
      createDeterministicTargetId(anotherVersion, legacyIdentity),
    ).not.toBe(createDeterministicTargetId(baseManifest, legacyIdentity))
  })

  it('uses one stable scope with a checksum for manifest drift', () => {
    const scope = createMigrationScope(baseManifest)
    const changedImporter = createMigrationScope({
      ...baseManifest,
      importerVersion: 'fixture-content/2',
    })

    expect(scope.id).toBe(
      '00000000-0000-4000-8000-000000000001/fixture-content',
    )
    expect(changedImporter.id).toBe(scope.id)
    expect(changedImporter.manifestChecksum).not.toBe(scope.manifestChecksum)
  })
})
