import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'
import { checksumJson } from './canonical-json'
import {
  assertCoreReadinessInventoryMatchesManifest,
  buildCoreReadinessScope,
  createCoreReadinessInventory,
  parseCoreReadinessInventory,
} from './core-readiness-inventory'
import { buildCoreShellPlan } from './core-shell/build-core-shell-plan'
import { parseCoreShellExceptions } from './core-shell/core-shell-exceptions'
import { createCoreShellManifest } from './core-shell/core-shell-migration'
import { parseMysqlCoreExport } from './core-shell/mysql-core-export'
import { createDeterministicTargetId } from './migration-identity'
import type { JsonValue } from './migration-model'

const rawFixture = readFileSync(
  new URL('../fixtures/core-shell/fictional-core.sql', import.meta.url),
  'utf8',
)
const exceptions = parseCoreShellExceptions(
  JSON.parse(
    readFileSync(
      new URL(
        '../fixtures/core-shell/fictional-core.exceptions.json',
        import.meta.url,
      ),
      'utf8',
    ),
  ),
)
const source = parseMysqlCoreExport(rawFixture)
const manifest = createCoreShellManifest({
  sourceDatabase: 'private-core-source',
  sourceVersion: 'fixture-v1',
  exportChecksum: createHash('sha256').update(rawFixture).digest('hex'),
})
const plan = buildCoreShellPlan(source, exceptions, (identity) =>
  createDeterministicTargetId(manifest, identity),
)
const inventory = createCoreReadinessInventory({
  scope: buildCoreReadinessScope({ source, plan, coreManifest: manifest }),
  coreManifest: manifest,
  reviewedExceptionsChecksum: checksumJson(exceptions as unknown as JsonValue),
})

describe('privacy-safe Core readiness inventory', () => {
  it('retains only routing-safe migration scope needed by clean CI', () => {
    const parsed = parseCoreReadinessInventory(
      JSON.parse(JSON.stringify(inventory)),
    )
    assertCoreReadinessInventoryMatchesManifest(parsed, manifest)

    expect(parsed.municipalities).toHaveLength(1)
    expect(parsed.municipalities[0]).toMatchObject({
      municipalityKey: source.municipalities[0]?.key,
      enabledFeatureKeys: ['news'],
      unresolvedCoreDecisionCodes: [],
    })

    const serialized = JSON.stringify(parsed)
    expect(serialized).not.toContain(source.municipalities[0]?.legacyId)
    expect(serialized).not.toContain(source.municipalities[0]?.name)
    expect(serialized).not.toContain(source.municipalities[0]?.domains[0])
    expect(serialized).not.toContain(manifest.source.database)
  })

  it('rejects duplicate or non-deterministically ordered scope values', () => {
    const municipality = inventory.municipalities[0]
    expect(municipality).toBeDefined()
    expect(() =>
      parseCoreReadinessInventory({
        ...inventory,
        municipalities: [municipality, municipality],
      }),
    ).toThrow(/duplicate/)
    expect(() =>
      parseCoreReadinessInventory({
        ...inventory,
        municipalities: [
          {
            ...municipality,
            enabledFeatureKeys: ['static-pages', 'news'],
          },
        ],
      }),
    ).toThrow(/sorted/)
  })

  it('rejects an inventory generated for a different Core export', () => {
    expect(() =>
      assertCoreReadinessInventoryMatchesManifest(inventory, {
        ...manifest,
        source: {
          ...manifest.source,
          exportChecksum: '0'.repeat(64),
        },
      }),
    ).toThrow(/does not match/)
  })
})
