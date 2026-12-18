import { getTableConfig } from 'drizzle-orm/pg-core'
import { describe, expect, it } from 'vitest'

import {
  legacyActorSourceMappings,
  legacyIdentityMappings,
  legacyMigrationCheckpoints,
  legacyMigrationStagedRecords,
} from './migration-schema'

describe('tenant-local legacy migration metadata', () => {
  it('keeps checkpoints generic and free of source payload columns', () => {
    const columns = getTableConfig(legacyMigrationCheckpoints).columns.map(
      ({ name }) => name,
    )

    expect(columns).toEqual([
      'scopeId',
      'manifestChecksum',
      'revision',
      'status',
      'cursor',
      'extractedRecordCount',
      'loadedRecordCount',
      'sourceChecksum',
      'targetChecksum',
      'createdAt',
      'updatedAt',
    ])
  })

  it('stores only stable identity coordinates, never legacy row payloads', () => {
    const columns = getTableConfig(legacyIdentityMappings).columns.map(
      ({ name }) => name,
    )

    expect(columns).toEqual([
      'mappingKey',
      'scopeId',
      'targetId',
      'entityType',
      'legacyId',
      'createdAt',
      'updatedAt',
    ])
  })

  it('keeps transformed rows in ordered, checkpoint-owned staging', () => {
    const config = getTableConfig(legacyMigrationStagedRecords)

    expect(config.columns.map(({ name }) => name)).toEqual([
      'scopeId',
      'ordinal',
      'mappingKey',
      'targetId',
      'entityType',
      'legacyId',
      'value',
      'createdAt',
    ])
    expect(
      config.indexes.find(
        ({ config: { name } }) =>
          name === 'legacy_migration_staged_records_scope_ordinal_unique',
      )?.config.unique,
    ).toBe(true)
  })

  it('keeps every reviewed legacy actor alias while allowing convergence', () => {
    const config = getTableConfig(legacyActorSourceMappings)

    expect(config.columns.map(({ name }) => name)).toEqual([
      'mappingKey',
      'scopeId',
      'sourceKey',
      'targetActorId',
      'manifestChecksum',
      'createdAt',
      'updatedAt',
    ])
    expect(
      config.indexes.find(
        ({ config: { name } }) =>
          name === 'legacy_actor_source_mappings_target_index',
      )?.config.unique,
    ).toBe(false)
  })
})
