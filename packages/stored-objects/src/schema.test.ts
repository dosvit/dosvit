import { getTableName } from 'drizzle-orm'
import { getTableConfig } from 'drizzle-orm/pg-core'
import { describe, expect, it } from 'vitest'

import { storedObjectState, storedObjects } from './schema'

describe('stored object schema', () => {
  it('keeps the shared metadata surface intentionally small', () => {
    const config = getTableConfig(storedObjects)

    expect(config.columns.map(({ name }) => name)).toEqual([
      'id',
      'municipalityId',
      'ownerFeature',
      'objectKey',
      'originalName',
      'mediaType',
      'sizeBytes',
      'sha256',
      'state',
      'createdAt',
      'readyAt',
      'retiredAt',
      'deletedAt',
    ])
    expect(config.foreignKeys).toHaveLength(1)
    expect(config.indexes.map(({ config: index }) => index.name)).toEqual([
      'stored_objects_object_key_unique',
      'stored_objects_owner_state_index',
    ])
    expect(config.checks.map(({ name }) => name)).toEqual([
      'stored_objects_owner_feature_check',
      'stored_objects_object_key_check',
      'stored_objects_original_name_check',
      'stored_objects_media_type_check',
      'stored_objects_size_bytes_check',
      'stored_objects_sha256_check',
      'stored_objects_lifecycle_check',
      'stored_objects_lifecycle_order_check',
    ])
  })

  it('references the one tenant identity and declares the complete lifecycle', () => {
    const [municipalityForeignKey] = getTableConfig(storedObjects).foreignKeys
    const reference = municipalityForeignKey?.reference()

    expect(municipalityForeignKey?.getName()).toBe(
      'stored_objects_municipality_identity_fk',
    )
    expect(municipalityForeignKey?.onDelete).toBe('restrict')
    expect(municipalityForeignKey?.onUpdate).toBe('restrict')
    expect(reference && getTableName(reference.foreignTable)).toBe(
      'dosvit_tenant_identity',
    )
    expect(reference?.columns.map(({ name }) => name)).toEqual([
      'municipalityId',
    ])
    expect(reference?.foreignColumns.map(({ name }) => name)).toEqual([
      'municipalityId',
    ])
    expect(storedObjectState.enumValues).toEqual([
      'pending',
      'ready',
      'retired',
      'deleted',
    ])
  })
})
