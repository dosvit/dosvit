import type { Client } from 'pg'
import { describe, expect, it } from 'vitest'

import { createFictionalEnterprisesRegistryFixture } from '../fixtures/enterprises-registry/fictional-enterprises-registry-fixtures'
import { createDeterministicTargetId } from '../migration-identity'
import { buildEnterprisesRegistryPlan } from './build-enterprises-registry-plan'
import { parseEnterprisesRegistryTransformDecisions } from './enterprises-registry-decisions'
import { runEnterprisesRegistryMigration } from './enterprises-registry-migration'
import {
  type EnterprisesRegistrySourceExport,
  parseEnterprisesRegistrySourceExport,
} from './enterprises-registry-source'
import {
  enterprisesRegistryKnownVersions,
  selectEnterprisesRegistrySourceAdapter,
} from './enterprises-registry-version'

const active = createFictionalEnterprisesRegistryFixture('active')
const inactive = createFictionalEnterprisesRegistryFixture('inactive')

const sourceObject = (): EnterprisesRegistrySourceExport =>
  JSON.parse(active.rawExport) as EnterprisesRegistrySourceExport

const transfer = (fixture = active) => ({
  reader: {
    read: async (source: { readonly objectKey: string }) =>
      fixture.objectBytes.get(source.objectKey) ?? null,
  },
  copier: {
    inspect: async () => null,
    copy: async () => {},
    remove: async () => {},
  },
})

describe('Enterprises Registry legacy migration', () => {
  it('dry-runs active and inactive fictional municipalities without target access', async () => {
    const activeResult = await runEnterprisesRegistryMigration({
      mode: 'dry-run',
      source: active.source,
      decisions: active.decisions,
      manifest: active.manifest,
      objectTransfer: transfer(active),
    })
    const inactiveResult = await runEnterprisesRegistryMigration({
      mode: 'dry-run',
      source: inactive.source,
      decisions: inactive.decisions,
      manifest: inactive.manifest,
      objectTransfer: transfer(inactive),
    })

    expect(activeResult.result).toMatchObject({
      status: 'dry-run',
      reconciliation: { verdict: 'preview' },
    })
    expect(activeResult.blockers).toEqual([])
    expect(activeResult.plan.counts).toEqual({
      sector: 2,
      'ownership-type': 2,
      'stored-object': 3,
      enterprise: 2,
      'schedule-entry': 1,
      offering: 2,
      'asset-link': 3,
      'document-link': 1,
    })
    expect(activeResult.objectTransfer.verified).toBe(3)
    expect(activeResult.plan.publicRoutes).toEqual([
      '/enterprises-registry/vyhadane-pidpryiemstvo',
    ])
    expect(inactiveResult.plan.featureEnabled).toBe(false)
    expect(inactiveResult.plan.publicRoutes).toEqual([])
  })

  it('preserves the directory graph, schedules, offerings, objects, and cross-feature links', () => {
    const plan = buildEnterprisesRegistryPlan(
      active.source.source,
      active.decisions,
      (identity) => createDeterministicTargetId(active.manifest, identity),
    )
    const enterprise = plan.records.find(
      ({ value }) =>
        value.kind === 'enterprise' && value.slug === 'vyhadane-pidpryiemstvo',
    )?.value
    const schedule = plan.records.find(
      ({ value }) => value.kind === 'schedule-entry',
    )?.value
    const assets = plan.records.filter(
      ({ value }) => value.kind === 'asset-link',
    )
    const document = plan.records.find(
      ({ value }) => value.kind === 'document-link',
    )?.value

    expect(enterprise).toMatchObject({
      status: 'active',
      propertyType: 'communal',
      edrpou: '00000000',
      employeeCount: 17,
      addressLocality: 'Неіснуюче тестове місто',
      latitude: 49.123456,
      publishedAt: '2024-01-07T08:00:00.000Z',
    })
    expect(schedule).toMatchObject({
      label: 'Понеділок — п’ятниця',
      workingHours: '08:00–17:00',
      breakHours: '12:00–13:00',
    })
    expect(
      assets
        .map(({ value }) => value.kind === 'asset-link' && value.role)
        .sort(),
    ).toEqual(['attachment', 'gallery', 'main-image'])
    expect(document).toMatchObject({
      kind: 'document-link',
      documentId: active.ids.documentId,
      sortOrder: 0,
    })
    expect(plan.references).toEqual(
      expect.arrayContaining([
        {
          kind: 'territorial-unit',
          legacyId: 'legacy-city-801',
          targetId: active.ids.territorialUnitId,
        },
        {
          kind: 'document',
          legacyId: 'legacy-document-801',
          targetId: active.ids.documentId,
        },
      ]),
    )
  })

  it('allows only beta.11 while naming every repository tag', () => {
    expect(enterprisesRegistryKnownVersions).toHaveLength(58)
    expect(
      selectEnterprisesRegistrySourceAdapter('1.2.1-beta.11'),
    ).toMatchObject({
      sourceCommit: '5ce119aaf9df1ef825165be2dfa7dcade77a23c0',
      datamodelTree: '517a2532d48fef06a0bf31ca19bf400ea22a8815',
    })
    expect(() =>
      selectEnterprisesRegistrySourceAdapter('1.2.1-beta.10'),
    ).toThrow(
      expect.objectContaining({
        code: 'ENTERPRISES_REGISTRY_SOURCE_VERSION_REQUIRES_REVIEW',
      }),
    )
    expect(() => selectEnterprisesRegistrySourceAdapter('2.0.0')).toThrow(
      expect.objectContaining({
        code: 'ENTERPRISES_REGISTRY_SOURCE_VERSION_UNKNOWN',
      }),
    )
  })

  it('rejects checksum drift, schema drift, migration residue, and installing-only sources', () => {
    const changed = sourceObject()
    const changedEnterprise = changed.records.enterprises[0]
    if (!changedEnterprise) throw new Error('Fictional enterprise is missing')
    changed.records.enterprises[0] = {
      ...changedEnterprise,
      employees: 999,
    }
    expect(() => parseEnterprisesRegistrySourceExport(changed)).toThrow(
      expect.objectContaining({
        code: 'ENTERPRISES_REGISTRY_RECORDS_CHECKSUM_MISMATCH',
      }),
    )

    const schemaDrift = sourceObject()
    schemaDrift.schemaInventory = { models: {} }
    expect(() => parseEnterprisesRegistrySourceExport(schemaDrift)).toThrow(
      expect.objectContaining({
        code: 'ENTERPRISES_REGISTRY_SCHEMA_FINGERPRINT_MISMATCH',
      }),
    )

    const residue = sourceObject()
    residue.manifest.v2ResidueTables = ['___Enterprise']
    expect(() => parseEnterprisesRegistrySourceExport(residue)).toThrow(
      expect.objectContaining({
        code: 'ENTERPRISES_REGISTRY_TABLE_INVENTORY_MISMATCH',
      }),
    )

    const transition = sourceObject()
    transition.manifest.featureAssignment = 'installing'
    transition.manifest.coreAssignment.status = 'installing'
    expect(() => parseEnterprisesRegistrySourceExport(transition)).toThrow(
      expect.objectContaining({
        code: 'ENTERPRISES_REGISTRY_TRANSITION_SOURCE_UNRESOLVED',
      }),
    )
  })

  it('surfaces ambiguous translations, unresolved references, and missing bytes as blockers', () => {
    const source = structuredClone(active.source.source)
    const branchTranslation = source.records.branchTranslations[0]
    const mainFile = source.records.files[0]
    if (!branchTranslation || !mainFile) {
      throw new Error('Fictional registry graph is incomplete')
    }
    source.records.branchTranslations.push({
      ...branchTranslation,
      id: 'branch-active-uk-duplicate',
    })
    source.records.files[0] = {
      ...mainFile,
      sourceObject: null,
    }
    const decisions = structuredClone(active.decisions)
    decisions.territorialUnitMappings = []
    decisions.documentMappings = []
    const plan = buildEnterprisesRegistryPlan(source, decisions, (identity) =>
      createDeterministicTargetId(active.manifest, identity),
    )

    expect(plan.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'invalid-ukrainian-translation' }),
        expect.objectContaining({ code: 'missing-object-evidence' }),
        expect.objectContaining({ code: 'unresolved-territorial-unit' }),
        expect.objectContaining({ code: 'unresolved-document-reference' }),
      ]),
    )
  })

  it('rejects duplicate reviewed mapping identities', () => {
    expect(() =>
      parseEnterprisesRegistryTransformDecisions({
        ...active.decisions,
        territorialUnitMappings: [
          ...active.decisions.territorialUnitMappings,
          {
            legacyId: 'another-city',
            targetId: active.ids.territorialUnitId,
          },
        ],
      }),
    ).toThrow(
      expect.objectContaining({
        code: 'ENTERPRISES_REGISTRY_DECISION_CONFLICT',
      }),
    )
  })

  it('rejects the wrong municipality database before feature writes', async () => {
    const wrongTenant = {
      query: async () => ({
        rows: [{ municipality_id: '00000000-0000-4000-8000-000000000999' }],
      }),
    } as unknown as Client
    await expect(
      runEnterprisesRegistryMigration({
        mode: 'apply',
        source: active.source,
        decisions: active.decisions,
        manifest: active.manifest,
        client: wrongTenant,
        assignmentVerifier: async () => {},
        territorialUnitValidator: { findMissing: async () => [] },
        objectTransfer: transfer(active),
      }),
    ).rejects.toMatchObject({ code: 'TENANT_DATABASE_IDENTITY_MISMATCH' })
  })
})
