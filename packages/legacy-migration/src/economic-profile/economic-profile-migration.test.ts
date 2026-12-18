import { describe, expect, it, vi } from 'vitest'

import { checksumJson } from '../canonical-json'
import type { JsonValue } from '../migration-model'
import { EconomicProfileImportError } from './economic-profile-error'
import {
  createEconomicProfileManifest,
  runEconomicProfileMigration,
} from './economic-profile-migration'
import type { EconomicProfileObjectTransfer } from './economic-profile-object-transfer'
import {
  economicProfileSourceEvidence,
  expectedEconomicProfileRootRowCounts,
  verifyEconomicProfileSourceExport,
} from './economic-profile-source'
import type {
  EconomicProfileSourceExport,
  EconomicProfileSourceSection,
} from './economic-profile-source-schema'
import {
  fictionalEconomicProfileBeta5AssetBytes,
  fictionalEconomicProfileBeta5Export,
  verifiedFictionalEconomicProfileBeta5Source,
} from './economic-profile-test-fixture'

const cloneExport = (): EconomicProfileSourceExport =>
  structuredClone(fictionalEconomicProfileBeta5Export)

const refreshedSource = (value: EconomicProfileSourceExport) => {
  const evidence = economicProfileSourceEvidence(value)
  value.manifest.tableEnvelope.rootRowCounts =
    expectedEconomicProfileRootRowCounts(value)
  value.manifest.tableEnvelope.snapshotRowsChecksum =
    evidence.tableSnapshotRowsChecksum
  value.manifest.contentManifest.sectionsChecksum = evidence.sectionsChecksum
  value.manifest.assetManifest = {
    ...value.manifest.assetManifest,
    fileCount: value.assets.files.length,
    bindingCount: value.assets.bindings.length,
    totalBytes: evidence.totalAssetBytes,
    filesChecksum: evidence.filesChecksum,
    bindingsChecksum: evidence.bindingsChecksum,
  }
  value.manifest.referenceManifest = {
    territorialUnitMappingCount: value.territorialUnitMappings.length,
    territorialUnitMappingsChecksum: evidence.mappingsChecksum,
  }
  value.manifest.exceptionManifest = {
    count: value.exceptions.length,
    checksum: evidence.exceptionsChecksum,
  }
  return verifyEconomicProfileSourceExport(value)
}

const manifestFor = (
  source = verifiedFictionalEconomicProfileBeta5Source,
  batchSize = 5,
) =>
  createEconomicProfileManifest({
    municipalityId: source.source.manifest.municipalityId,
    municipalityKey: 'test-hromada',
    sourceDatabase: source.source.manifest.sourceDatabase,
    sourceVersion: '0.1.0-beta.5',
    exportChecksum: source.rawChecksum,
    batchSize,
  })

const memoryTransfer = (): EconomicProfileObjectTransfer => ({
  reader: {
    read: async ({ objectKey }) =>
      fictionalEconomicProfileBeta5AssetBytes.get(objectKey) ?? null,
  },
  copier: {
    inspect: async () => null,
    copy: async () => undefined,
    remove: async () => undefined,
  },
})

const sectionRecord = (
  records: Awaited<
    ReturnType<typeof runEconomicProfileMigration>
  >['plan']['records'],
  key: string,
) => {
  const record = records.find(
    ({ identity, value }) =>
      identity.entityType === 'economic-profile-section' &&
      identity.legacyId === key &&
      value.kind === 'section',
  )
  if (record?.value.kind !== 'section') {
    throw new Error(`Fictional Economic Profile section ${key} is missing`)
  }
  return record.value
}

const sourceSection = <Key extends EconomicProfileSourceSection['sectionKey']>(
  source: EconomicProfileSourceExport,
  key: Key,
): Extract<EconomicProfileSourceSection, { sectionKey: Key }> => {
  const value = source.sections.find(({ sectionKey }) => sectionKey === key)
  if (!value) throw new Error(`Source section ${key} is missing`)
  return value as Extract<EconomicProfileSourceSection, { sectionKey: Key }>
}

describe('Economic Profile beta.5 migration', () => {
  it('plans all 12 sections and assets while preserving zero, null, absent, and stable identities', async () => {
    const output = await runEconomicProfileMigration({
      mode: 'dry-run',
      source: verifiedFictionalEconomicProfileBeta5Source,
      manifest: manifestFor(),
      objectTransfer: memoryTransfer(),
    })

    expect(output.result).toMatchObject({
      status: 'dry-run',
      reconciliation: { verdict: 'preview' },
    })
    expect(output.blockers).toEqual([])
    expect(output.plan.counts).toEqual({
      sections: 12,
      storedObjects: 7,
      assets: 7,
      exceptions: 0,
    })
    expect(output.plan.records).toHaveLength(26)
    expect(output.objectTransfer).toMatchObject({ verified: 7, copied: 0 })
    expect(
      output.plan.records
        .flatMap(({ value }) => (value.kind === 'asset' ? [value.role] : []))
        .sort(),
    ).toEqual([
      'brother-city-image',
      'financial-source-logo',
      'free-land-document',
      'local-economic-development-document',
      'service-improvement-document',
      'strategy-document',
      'timeline-image',
    ])

    const general = sectionRecord(output.plan.records, 'general').payload as {
      readonly legalEntitiesCount: number
      readonly entrepreneursCount?: number | null
      readonly areas: { readonly residentialSquareKilometres: string | null }
    }
    expect(general.legalEntitiesCount).toBe(0)
    expect(general.areas.residentialSquareKilometres).toBeNull()
    expect(Object.hasOwn(general, 'entrepreneursCount')).toBe(false)

    const population = sectionRecord(output.plan.records, 'population')
      .payload as {
      readonly yearly: readonly { readonly residents: number | null }[]
      readonly migration: {
        readonly yearly: readonly {
          readonly immigrated: number | null
          readonly locallyImmigrated: number | null
        }[]
      } | null
    }
    expect(population.yearly[0]?.residents).toBe(0)
    expect(population.migration?.yearly[0]).toMatchObject({
      immigrated: 0,
      locallyImmigrated: null,
    })

    const repeated = await runEconomicProfileMigration({
      mode: 'dry-run',
      source: verifiedFictionalEconomicProfileBeta5Source,
      manifest: manifestFor(),
      objectTransfer: memoryTransfer(),
    })
    expect(checksumJson(output.plan.records as unknown as JsonValue)).toBe(
      checksumJson(repeated.plan.records as unknown as JsonValue),
    )
    expect(output.plan.records.map(({ identity }) => identity)).toEqual(
      repeated.plan.records.map(({ identity }) => identity),
    )
  })

  it('verifies source bytes in dry-run and never invokes target object methods', async () => {
    const inspect = vi.fn(async () => null)
    const copy = vi.fn(async () => undefined)
    const remove = vi.fn(async () => undefined)
    await expect(
      runEconomicProfileMigration({
        mode: 'dry-run',
        source: verifiedFictionalEconomicProfileBeta5Source,
        manifest: manifestFor(),
        objectTransfer: {
          ...memoryTransfer(),
          copier: { inspect, copy, remove },
        },
      }),
    ).resolves.toMatchObject({ result: { status: 'dry-run' } })
    expect(inspect).not.toHaveBeenCalled()
    expect(copy).not.toHaveBeenCalled()
    expect(remove).not.toHaveBeenCalled()

    const wrongBytes = new TextEncoder().encode('wrong fictional object')
    await expect(
      runEconomicProfileMigration({
        mode: 'dry-run',
        source: verifiedFictionalEconomicProfileBeta5Source,
        manifest: manifestFor(),
        objectTransfer: {
          reader: { read: async () => wrongBytes },
          copier: { inspect, copy, remove },
        },
      }),
    ).rejects.toMatchObject({ code: 'ECONOMIC_PROFILE_SOURCE_OBJECT_MISMATCH' })
  })

  it('retains section visibility while mapping an inactive assignment to disabled feature state', async () => {
    const value = cloneExport()
    value.manifest.featureAssignment = 'inactive'
    const source = verifyEconomicProfileSourceExport(value)
    const output = await runEconomicProfileMigration({
      mode: 'dry-run',
      source,
      manifest: manifestFor(source),
      objectTransfer: memoryTransfer(),
    })

    expect(output.plan.featureEnabled).toBe(false)
    expect(
      output.plan.records
        .filter(({ value }) => value.kind === 'section')
        .some(({ value }) => value.kind === 'section' && value.isVisible),
    ).toBe(true)
  })

  it('keeps source-ID-less scalar-list identities stable when unique values are reordered', async () => {
    const original = await runEconomicProfileMigration({
      mode: 'dry-run',
      source: verifiedFictionalEconomicProfileBeta5Source,
      manifest: manifestFor(),
      objectTransfer: memoryTransfer(),
    })
    const value = cloneExport()
    const description = sourceSection(value, 'description')
    if (!description.content)
      throw new Error('Fictional Description root is missing')
    const [first, second] = description.content.traditions
    if (!first || !second)
      throw new Error('Fictional scalar-list proof requires two values')
    first.position = 1
    second.position = 0
    description.content.traditions.sort(
      (left, right) => left.position - right.position,
    )
    const reorderedSource = refreshedSource(value)
    const reordered = await runEconomicProfileMigration({
      mode: 'dry-run',
      source: reorderedSource,
      manifest: manifestFor(reorderedSource),
      objectTransfer: memoryTransfer(),
    })
    const traditionsByValue = (
      records: typeof original.plan.records,
    ): Readonly<Record<string, string>> => {
      const payload = sectionRecord(records, 'description').payload as {
        readonly traditions: readonly {
          readonly id: string
          readonly value: string
        }[]
      }
      return Object.fromEntries(
        payload.traditions.map(({ id, value }) => [value, id]),
      )
    }
    expect(traditionsByValue(reordered.plan.records)).toEqual(
      traditionsByValue(original.plan.records),
    )
  })

  it('rejects source identity, schema, table, section, residue, and asset drift', () => {
    const mutations: readonly ((value: EconomicProfileSourceExport) => void)[] =
      [
        (value) => {
          value.manifest.sourceVersion = '0.1.0-beta.4'
        },
        (value) => {
          value.manifest.sourceCommit = 'a'.repeat(40)
        },
        (value) => {
          value.manifest.schemaInventoryFingerprint = 'a'.repeat(64)
        },
        (value) => {
          value.manifest.tableEnvelope.businessTableNamesChecksum = 'b'.repeat(
            64,
          )
        },
        (value) => {
          value.manifest.tableEnvelope.businessTableNames[0] = 'UnknownTable'
        },
        (value) => {
          value.manifest.abandonedPrefixedTables = ['___General']
        },
        (value) => {
          const basis = sourceSection(value, 'economic-base')
          if (!basis.content) throw new Error('Source Basis root is missing')
          basis.content.translationLang = null
        },
        (value) => {
          const first = value.sections[0]
          if (!first) throw new Error('Source fixture is empty')
          ;(first as unknown as { sectionKey: string }).sectionKey = 'unknown'
        },
        (value) => {
          const binding = value.assets.bindings[0]
          if (!binding) throw new Error('Source fixture has no asset binding')
          binding.fileId = 'missing-file'
        },
        (value) => {
          const file = value.assets.files[0]
          if (!file) throw new Error('Source fixture has no File')
          file.size = (file.size ?? 0) + 1
        },
        (value) => {
          const binding = value.assets.bindings[0]
          if (!binding) throw new Error('Source fixture has no asset binding')
          binding.sourceRelation = 'Unknown.file'
        },
        (value) => {
          const binding = value.assets.bindings.find(
            ({ role }) => role === 'timeline-image',
          )
          if (!binding)
            throw new Error('Source fixture has no timeline binding')
          binding.sourceEdgeLegacyId = 'wrong-timeline-image'
        },
      ]
    for (const mutate of mutations) {
      const value = cloneExport()
      mutate(value)
      expect(() => verifyEconomicProfileSourceExport(value)).toThrow(
        EconomicProfileImportError,
      )
    }
  })

  it('rejects incomplete roots and a manifest/export checksum mismatch', async () => {
    const incomplete = cloneExport()
    const general = sourceSection(incomplete, 'general')
    general.sourceCreatedAt = null
    expect(() => refreshedSource(incomplete)).toThrowError(
      expect.objectContaining({
        code: 'ECONOMIC_PROFILE_SOURCE_ROOT_INCOMPLETE',
      }),
    )

    const manifest = {
      ...manifestFor(),
      source: { ...manifestFor().source, exportChecksum: 'a'.repeat(64) },
    }
    await expect(
      runEconomicProfileMigration({
        mode: 'dry-run',
        source: verifiedFictionalEconomicProfileBeta5Source,
        manifest,
        objectTransfer: memoryTransfer(),
      }),
    ).rejects.toMatchObject({
      code: 'ECONOMIC_PROFILE_EXPORT_CHECKSUM_MISMATCH',
    })
  })

  it('blocks apply before target access when a verified source cannot fit the target schema', async () => {
    const value = cloneExport()
    const markets = sourceSection(value, 'markets')
    const employer = markets.content?.biggestEmployers[0]
    if (!employer?.location)
      throw new Error('Fictional employer address is missing')
    employer.location.postcode = 'X'.repeat(100)
    const source = refreshedSource(value)

    await expect(
      runEconomicProfileMigration({
        mode: 'apply',
        source,
        manifest: manifestFor(source),
        objectTransfer: memoryTransfer(),
      }),
    ).rejects.toMatchObject({ code: 'ECONOMIC_PROFILE_UNRESOLVED_BLOCKERS' })
  })
})
