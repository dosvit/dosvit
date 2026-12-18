import { readFileSync } from 'node:fs'

import type { Client } from 'pg'
import { describe, expect, it } from 'vitest'

import { createDeterministicTargetId } from '../migration-identity'
import { parseMigrationManifest } from '../migration-manifest'
import { buildServicesPlan } from './build-services-plan'
import { runServicesMigration } from './services-migration'
import type { ServicesObjectTransfer } from './services-object-transfer'
import {
  parseServicesSourceExport,
  parseServicesSourceExportJson,
  type ServicesSourceExport,
} from './services-source'
import {
  selectServicesSourceAdapter,
  servicesVersionDispositions,
} from './services-version'

const readFixture = (name: string): string =>
  readFileSync(
    new URL(`../../fixtures/services/${name}`, import.meta.url),
    'utf8',
  )

const raw = readFixture('fictional-beta18.export.json')
const verified = parseServicesSourceExportJson(raw)
const manifest = parseMigrationManifest(
  JSON.parse(readFixture('fictional-beta18.migration.json')),
)
const templateBytes = new TextEncoder().encode('fictional services template\n')

const memoryTransfer = (
  sourceBytes: Uint8Array = templateBytes,
): ServicesObjectTransfer => ({
  reader: { read: async () => sourceBytes },
  copier: {
    inspect: async () => null,
    copy: async () => undefined,
    remove: async () => undefined,
  },
})

const build = (source = verified.source) =>
  buildServicesPlan(source, (identity) =>
    createDeterministicTargetId(manifest, identity),
  )

describe('Services legacy migration', () => {
  it('dry-runs the complete fictional beta.18 graph without a target', async () => {
    const output = await runServicesMigration({
      mode: 'dry-run',
      source: verified,
      manifest,
      objectTransfer: memoryTransfer(),
    })

    expect(output.result).toMatchObject({
      status: 'dry-run',
      reconciliation: { verdict: 'preview' },
    })
    expect(output.blockers).toEqual([])
    expect(output.plan.counts).toEqual({
      settings: 1,
      sections: 3,
      publishedSections: 3,
      draftSections: 0,
      services: 3,
      publishedServices: 2,
      draftServices: 1,
      onlineLinks: 1,
      regulatoryLinks: 1,
      rates: 2,
      templates: 1,
      providerLinks: 1,
      relatedDocumentLinks: 1,
      rateRegulationDocumentLinks: 1,
    })
    expect(output.plan.routes).toEqual([
      '/services',
      '/services/administratyvni-posluhy',
      '/services/dovidky-ta-vytiahy',
      '/services/dovidky-ta-vytiahy/otrymaty-testovu-dovidku',
      '/services/sotsialna-pidtrymka',
    ])
    expect(output.objectTransfer).toMatchObject({
      verified: 1,
      copied: 0,
      objects: [
        {
          byteSize: templateBytes.byteLength,
          sha256:
            '672a89c9e09055344b6f18e318a3324e96b75a6414b206b12e13bf56cce6a414',
        },
      ],
    })
  })

  it('preserves rich content, string tariffs, cross-feature purposes, and stable identities', () => {
    const plan = build()
    const service = plan.records.find(
      ({ identity }) => identity.legacyId === 'legacy-service-internal',
    )
    const rates = plan.records.filter(({ value }) => value.kind === 'rate')
    const documents = plan.records.filter(
      ({ value }) => value.kind === 'document-link',
    )
    const object = plan.records.find(
      ({ value }) => value.kind === 'stored-object',
    )

    expect(service?.value).toMatchObject({
      kind: 'service',
      serviceKind: 'internal',
      state: 'published',
      bodyHtml: '<p>Повний опис вигаданої послуги.</p>',
      instructionsHtml:
        '<ol><li><p>Заповнити тестову заяву.</p></li><li><p>Отримати результат.</p></li></ol>',
      refusalHtml: '<p>Неповні тестові дані.</p>',
    })
    expect(rates.map(({ value }) => value)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ rateText: 'Безоплатно' }),
        expect.objectContaining({
          rateText: '12,50 умовних одиниць',
          updatedAt: '2024-03-16T08:00:00.000Z',
        }),
      ]),
    )
    expect(documents.map(({ value }) => value)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          purpose: 'related',
          documentId: '61000000-0000-4000-8000-000000000101',
        }),
        expect.objectContaining({
          purpose: 'rate-regulation',
          documentId: '61000000-0000-4000-8000-000000000102',
        }),
      ]),
    )
    expect(object?.value).toMatchObject({
      municipalityId: manifest.municipalityId,
      ownerFeature: 'services',
      originalName: 'fictional-template.txt',
      sizeBytes: 28,
      state: 'ready',
    })
    expect(
      object?.value.kind === 'stored-object' && object.value.objectKey,
    ).toBe(
      `originals/${manifest.municipalityId}/services/${createDeterministicTargetId(
        manifest,
        {
          entityType: 'service-template-file',
          legacyId: 'legacy-file-1',
        },
      )}.txt`,
    )
  })

  it('names every historical tag and rejects each unreviewed version explicitly', () => {
    expect(servicesVersionDispositions).toHaveLength(18)
    expect(
      servicesVersionDispositions.filter(
        ({ applySupported }) => applySupported,
      ),
    ).toEqual([expect.objectContaining({ version: '0.0.1-beta.18' })])
    for (const disposition of servicesVersionDispositions.filter(
      ({ applySupported }) => !applySupported,
    )) {
      expect(() => selectServicesSourceAdapter(disposition.version)).toThrow(
        expect.objectContaining({
          code: 'SERVICES_SOURCE_VERSION_REQUIRES_REVIEW',
        }),
      )
    }
    expect(() => selectServicesSourceAdapter('0.0.1-beta.19')).toThrow(
      expect.objectContaining({ code: 'SERVICES_SOURCE_VERSION_UNKNOWN' }),
    )
  })

  it('rejects record, schema, table, and source-object checksum drift', async () => {
    const changedRecord = JSON.parse(raw) as ServicesSourceExport
    const firstService = changedRecord.records.services[0]
    if (!firstService) {
      throw new Error('Fictional Services export has no Service')
    }
    changedRecord.records.services[0] = {
      ...firstService,
      title: 'Changed after capture',
    }
    expect(() => parseServicesSourceExport(changedRecord)).toThrow(
      expect.objectContaining({ code: 'SERVICES_RECORDS_CHECKSUM_MISMATCH' }),
    )

    const changedSchema = JSON.parse(raw) as ServicesSourceExport
    changedSchema.manifest.schemaFingerprint = 'a'.repeat(64)
    expect(() => parseServicesSourceExport(changedSchema)).toThrow(
      expect.objectContaining({ code: 'SERVICES_SCHEMA_FINGERPRINT_MISMATCH' }),
    )

    const changedTables = JSON.parse(raw) as ServicesSourceExport
    changedTables.manifest.tableNames =
      changedTables.manifest.tableNames.slice(1)
    expect(() => parseServicesSourceExport(changedTables)).toThrow(
      expect.objectContaining({
        code: 'SERVICES_SCHEMA_TABLE_INVENTORY_MISMATCH',
      }),
    )

    await expect(
      runServicesMigration({
        mode: 'dry-run',
        source: verified,
        manifest,
        objectTransfer: memoryTransfer(
          new TextEncoder().encode('different source bytes'),
        ),
      }),
    ).rejects.toMatchObject({ code: 'SERVICES_SOURCE_OBJECT_MISMATCH' })
  })

  it('reports abandoned migration residue and ambiguous source values without guessing', () => {
    const changed = structuredClone(verified.source)
    changed.manifest.abandonedPrefixedTables = ['___Service', '____Relation']
    const firstSection = changed.records.sections[0]
    const firstService = changed.records.services[0]
    if (!firstSection || !firstService) {
      throw new Error('Fictional Services export is incomplete')
    }
    changed.records.abouts.push(structuredClone(changed.records.abouts[0]!))
    firstSection.parentId = firstSection.id
    firstService.sectionId = 'missing-section'
    firstService.providerMirrorEntityIds = ['missing-mirror']
    const plan = build(changed)

    expect(plan.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'abandoned-migration-residue' }),
        expect.objectContaining({ code: 'invalid-about-cardinality' }),
        expect.objectContaining({ code: 'invalid-hierarchy' }),
        expect.objectContaining({ code: 'invalid-relation' }),
        expect.objectContaining({ code: 'invalid-reference' }),
      ]),
    )
  })

  it('rejects a wrong municipality database before copying any object', async () => {
    let copied = false
    const transfer = memoryTransfer()
    const wrongTenantClient = {
      query: async () => ({
        rows: [{ municipality_id: '00000000-0000-4000-8000-000000000999' }],
      }),
    } as unknown as Client
    const guardedTransfer: ServicesObjectTransfer = {
      reader: transfer.reader,
      copier: {
        ...transfer.copier,
        copy: async () => {
          copied = true
        },
      },
    }

    await expect(
      runServicesMigration({
        mode: 'apply',
        source: verified,
        manifest,
        client: wrongTenantClient,
        objectTransfer: guardedTransfer,
      }),
    ).rejects.toMatchObject({ code: 'TENANT_DATABASE_IDENTITY_MISMATCH' })
    expect(copied).toBe(false)
  })

  it('keeps municipality, source database, and exact version in stable IDs', () => {
    const identity = {
      entityType: 'citizen-service',
      legacyId: 'legacy-service-internal',
    }
    const stable = createDeterministicTargetId(manifest, identity)
    expect(
      createDeterministicTargetId(structuredClone(manifest), identity),
    ).toBe(stable)
    expect(
      createDeterministicTargetId(
        {
          ...manifest,
          municipalityId: '00000000-0000-4000-8000-000000000101',
        },
        identity,
      ),
    ).not.toBe(stable)
    expect(
      createDeterministicTargetId(
        {
          ...manifest,
          source: { ...manifest.source, database: 'another-services-source' },
        },
        identity,
      ),
    ).not.toBe(stable)
  })

  it('keeps inactive Core assignment separate from retained Services data', () => {
    const inactive = structuredClone(verified.source)
    inactive.manifest.featureAssignment = 'inactive'
    const plan = build(inactive)

    expect(plan.featureEnabled).toBe(false)
    expect(plan.counts.services).toBe(3)
    expect(plan.records).toHaveLength(build().records.length)
  })
})
