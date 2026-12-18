import { describe, expect, it } from 'vitest'

import type { DatabaseSchemaFingerprint } from './database-content-fingerprint'
import {
  assertDatabaseSchemaMatchesExpectation,
  createDatabaseSchemaExpectation,
  databaseSchemaDefinitionFingerprint,
} from './database-schema-expectation'

const migrationPlanChecksum = 'a'.repeat(64)

const schemaFingerprint = (): DatabaseSchemaFingerprint => ({
  extensions: [
    {
      name: 'plpgsql',
      version: '1.0',
      schema: 'pg_catalog',
      owner: '@database-owner',
      relocatable: false,
    },
  ],
  grants: [
    {
      kind: 'relation',
      schema: 'public',
      name: 'example',
      grant: 'municipality_preview\nSELECT\nfalse\n@database-owner',
    },
  ],
  migrations: [{ id: '1', hash: 'b'.repeat(64), createdAt: '1000' }],
  relations: [
    {
      schema: 'public',
      name: 'example',
      kind: 'table',
      persistence: 'p',
      owner: '@database-owner',
      rowSecurity: false,
      forceRowSecurity: false,
      isPartition: false,
      partitionBound: '',
      accessMethod: 'heap',
      replicaIdentity: 'd',
    },
  ],
  schemas: [{ name: 'public', owner: '@database-owner' }],
  schemaObjects: [
    {
      kind: 'column',
      schema: 'public',
      name: 'example',
      identity: '00001:id',
      definition: 'uuid\ntrue',
      owner: '@database-owner',
    },
  ],
  sequences: [
    {
      schema: 'public',
      name: 'example_id_seq',
      dataType: 'bigint',
      startValue: '1',
      minimumValue: '1',
      maximumValue: '9223372036854775807',
      incrementBy: '1',
      cycle: false,
      cacheSize: '1',
      lastValue: '9',
      isCalled: true,
      owner: '@database-owner',
      ownedBy: 'public.example.id',
    },
  ],
})

describe('migration-derived database schema expectation', () => {
  it('excludes municipality ACL names and mutable sequence state', () => {
    const expected = createDatabaseSchemaExpectation({
      fingerprint: schemaFingerprint(),
      migrationPlanChecksum,
    })
    const source = schemaFingerprint()
    const sourceGrant = source.grants[0]
    const sourceSequence = source.sequences[0]
    if (!sourceGrant || !sourceSequence) throw new Error('Invalid test fixture')
    const actual = {
      ...source,
      grants: [
        {
          ...sourceGrant,
          grant: 'another_municipality_preview\nSELECT\nfalse\n@database-owner',
        },
      ],
      sequences: [{ ...sourceSequence, lastValue: '101', isCalled: true }],
    }

    expect(assertDatabaseSchemaMatchesExpectation(actual, expected)).toEqual(
      expected,
    )
    expect(databaseSchemaDefinitionFingerprint(actual)).not.toHaveProperty(
      'grants',
    )
  })

  it('rejects missing relations and executable definition drift', () => {
    const source = schemaFingerprint()
    const expected = createDatabaseSchemaExpectation({
      fingerprint: source,
      migrationPlanChecksum,
    })
    const sourceObject = source.schemaObjects[0]
    if (!sourceObject) throw new Error('Invalid test fixture')

    expect(() =>
      assertDatabaseSchemaMatchesExpectation(
        { ...source, relations: [] },
        expected,
      ),
    ).toThrow('relations inventory differs')
    expect(() =>
      assertDatabaseSchemaMatchesExpectation(
        {
          ...source,
          schemaObjects: [{ ...sourceObject, definition: 'uuid\nfalse' }],
        },
        expected,
      ),
    ).toThrow('schemaObjects component differs')
  })
})
