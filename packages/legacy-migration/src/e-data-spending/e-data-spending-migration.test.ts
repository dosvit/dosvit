import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'
import { parseMigrationManifest } from '../migration-manifest'
import { EDataSpendingLegacyImportError } from './e-data-spending-error'
import {
  createEDataSpendingManifest,
  runEDataSpendingLegacyMigration,
} from './e-data-spending-migration'
import {
  checksumEDataSpendingSourceDecisions,
  checksumEDataSpendingSourceRecords,
  type EDataSpendingSourceExport,
  eDataSpendingBeta7SchemaFingerprint,
  parseEDataSpendingSourceExportJson,
} from './e-data-spending-source'
import {
  eDataSpendingLegacyVersions,
  eDataSpendingVersionDispositions,
} from './e-data-spending-version'

const readFixture = (name: string): string =>
  readFileSync(
    new URL(`../../fixtures/e-data-spending/${name}`, import.meta.url),
    'utf8',
  )

const raw = readFixture('fictional-beta7.export.json')
const source = parseEDataSpendingSourceExportJson(raw)
const manifest = parseMigrationManifest(
  JSON.parse(readFixture('fictional-beta7.migration.json')),
)

const clone = (): EDataSpendingSourceExport => JSON.parse(raw)

const verifiedMutation = (
  mutate: (value: EDataSpendingSourceExport) => void,
) => {
  const value = clone()
  mutate(value)
  value.manifest.recordsChecksum = checksumEDataSpendingSourceRecords(
    value.records,
  )
  value.manifest.decisionsChecksum = checksumEDataSpendingSourceDecisions(
    value.decisions,
  )
  const verified = parseEDataSpendingSourceExportJson(JSON.stringify(value))
  return {
    source: verified,
    manifest: createEDataSpendingManifest({
      municipalityId: value.manifest.municipalityId,
      municipalityKey: 'fictional-e-data-spending',
      sourceDatabase: value.manifest.sourceDatabase,
      sourceVersion: '0.0.3-beta.7',
      exportChecksum: verified.rawChecksum,
      batchSize: 3,
    }),
  }
}

describe('E-data Spending legacy migration', () => {
  it('plans the immutable fictional beta.7 graph with exact money and stable multi-owner projections', async () => {
    const output = await runEDataSpendingLegacyMigration({
      mode: 'dry-run',
      source,
      manifest,
    })

    expect(output.result.status).toBe('dry-run')
    expect(output.blockers).toEqual([])
    expect(output.plan.counts).toEqual({
      abouts: 1,
      aboutTranslations: 1,
      transactions: 2,
      contracts: 2,
      contractors: 2,
      transactionOwners: 4,
      contractOwners: 4,
      targetRecords: 7,
    })
    expect(output.plan.exactSums).toEqual([
      { sourceKind: 'contract', currency: 'UAH', amount: '100.5' },
      {
        sourceKind: 'contract',
        currency: 'USD',
        amount: '12345678901234567890.12',
      },
      {
        sourceKind: 'transaction',
        currency: 'UAH',
        amount: '9007199254741003.26',
      },
    ])
    const transactions = output.plan.records.filter(
      (record) => record.value.kind === 'transaction',
    )
    expect(transactions).toHaveLength(2)
    expect(transactions[0]?.value).toMatchObject({
      kind: 'transaction',
      amount: '9007199254740993.01',
      transactionDate: '2025-11-22T08:15:30.125Z',
      documentDate: '2025-11-20',
      owners: [{ kind: 'community-structure' }, { kind: 'enterprise' }],
      externalUrl: null,
    })
    const contracts = output.plan.records.filter(
      (record) => record.value.kind === 'contract',
    )
    expect(contracts[1]?.value).toMatchObject({
      kind: 'contract',
      amount: '100.5',
      contractors: [
        {
          sourceType: 'legacy-hidden-md5',
          publishedIdentifier: null,
        },
      ],
    })
    const settings = output.plan.records.find(
      (record) => record.value.kind === 'settings',
    )?.value
    expect(settings).toMatchObject({
      kind: 'settings',
      revision: 0,
      createdAt: '2021-09-01T07:00:00.000Z',
      updatedAt: '2025-12-01T08:30:00.000Z',
    })
    expect(output.executionIdentity).toMatchObject({
      transformInputsChecksum: expect.stringMatching(/^[a-f0-9]{64}$/u),
      effectivePlanChecksum: expect.stringMatching(/^[a-f0-9]{64}$/u),
    })
  })

  it('names every repository tag and supports only the authoritative beta.7 source', () => {
    expect(eDataSpendingLegacyVersions).toHaveLength(27)
    expect(
      eDataSpendingVersionDispositions.map(({ version }) => version),
    ).toEqual(eDataSpendingLegacyVersions)
    expect(
      eDataSpendingVersionDispositions.filter(
        ({ applySupported }) => applySupported,
      ),
    ).toMatchObject([{ version: '0.0.3-beta.7' }])
    expect(
      new Set(
        eDataSpendingVersionDispositions.map(
          ({ schemaFamily }) => schemaFamily,
        ),
      ),
    ).toEqual(
      new Set([
        'initial-unique-identity',
        'owner-edrpou-unique-identity',
        'timestamped-primary-key',
      ]),
    )
    expect(eDataSpendingBeta7SchemaFingerprint).toBe(
      '86eafbd70d38611e9a979693e879bac2f136070a530316d8f32d2a6cd2e56bef',
    )
  })

  it('rejects predecessor and unknown versions with bounded domain errors', () => {
    for (const version of ['0.0.3-beta.6', '9.9.9-private']) {
      const value = clone()
      value.manifest.sourceVersion = version
      expect(() =>
        parseEDataSpendingSourceExportJson(JSON.stringify(value)),
      ).toThrow(EDataSpendingLegacyImportError)
    }
  })

  it('rejects schema, table, count, record, and decision drift', () => {
    const mutations: readonly ((value: EDataSpendingSourceExport) => void)[] = [
      (value) => {
        value.manifest.schemaFingerprint = 'a'.repeat(64)
      },
      (value) => {
        value.manifest.tableNames = value.manifest.tableNames.slice(1)
      },
      (value) => {
        value.manifest.sourceCounts.Transaction += 1
      },
      (value) => {
        const transaction = value.records.transactions[0]
        if (!transaction) throw new Error('Fictional transaction is missing')
        transaction.amount = '1'
      },
      (value) => {
        const ownerMapping = value.decisions.ownerMappings[0]
        if (!ownerMapping) throw new Error('Fictional owner mapping is missing')
        ownerMapping.title = 'Changed fictional title'
      },
    ]
    for (const mutate of mutations) {
      const value = clone()
      mutate(value)
      expect(() =>
        parseEDataSpendingSourceExportJson(JSON.stringify(value)),
      ).toThrow(EDataSpendingLegacyImportError)
    }
  })

  it('does not leak rejected source content through strict shape errors', () => {
    const privateValue = 'PRIVATE-PAYMENT-DESCRIPTION-MUST-NOT-LEAK'
    const value = clone() as EDataSpendingSourceExport & {
      privatePayload?: string
    }
    value.privatePayload = privateValue
    try {
      parseEDataSpendingSourceExportJson(JSON.stringify(value))
      throw new Error('Expected strict export parsing to fail')
    } catch (error) {
      expect(error).toBeInstanceOf(EDataSpendingLegacyImportError)
      expect((error as Error).message).not.toContain(privateValue)
    }
  })

  it('blocks abandoned residue, minor-unit disagreement, lossy dates, and missing owner mappings before target access', async () => {
    const fixture = verifiedMutation((value) => {
      value.manifest.abandonedPrefixedTables = ['___Transaction']
      const transaction = value.records.transactions[0]
      const document = value.records.documents[0]
      if (!transaction || !document) {
        throw new Error('Fictional source graph is incomplete')
      }
      transaction.amountMinorUnits = '1'
      document.signDate = '2025-10-11T12:30:00.000+03:00'
      value.decisions.ownerMappings = value.decisions.ownerMappings.slice(1)
    })
    const dryRun = await runEDataSpendingLegacyMigration({
      mode: 'dry-run',
      ...fixture,
    })
    expect(dryRun.blockers.map(({ code }) => code)).toEqual(
      expect.arrayContaining([
        'abandoned-migration-residue',
        'minor-units-mismatch',
        'lossy-date',
        'invalid-owner-reference',
      ]),
    )
    await expect(
      runEDataSpendingLegacyMigration({ mode: 'apply', ...fixture }),
    ).rejects.toMatchObject({ code: 'E_DATA_SPENDING_UNRESOLVED_BLOCKERS' })
  })

  it('binds exact export bytes and municipality scope in the immutable manifest', async () => {
    await expect(
      runEDataSpendingLegacyMigration({
        mode: 'dry-run',
        source,
        manifest: {
          ...manifest,
          municipalityId: '27000000-0000-4000-8000-000000000099',
        },
      }),
    ).rejects.toMatchObject({ code: 'E_DATA_SPENDING_MANIFEST_SCOPE_MISMATCH' })
    await expect(
      runEDataSpendingLegacyMigration({
        mode: 'dry-run',
        source,
        manifest: {
          ...manifest,
          source: { ...manifest.source, exportChecksum: 'f'.repeat(64) },
        },
      }),
    ).rejects.toMatchObject({
      code: 'E_DATA_SPENDING_EXPORT_CHECKSUM_MISMATCH',
    })
  })

  it('keeps disabled assignment data in the plan while reporting the feature disabled', async () => {
    const fixture = verifiedMutation((value) => {
      value.manifest.featureAssignment = 'inactive'
    })
    const output = await runEDataSpendingLegacyMigration({
      mode: 'dry-run',
      ...fixture,
    })
    expect(output.plan.featureEnabled).toBe(false)
    expect(
      output.plan.records.filter(({ value }) => value.kind === 'transaction'),
    ).toHaveLength(2)
    expect(
      output.plan.records.filter(({ value }) => value.kind === 'contract'),
    ).toHaveLength(2)
  })
})
