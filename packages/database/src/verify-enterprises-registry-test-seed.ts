import { createEnterprisesRegistryTestFixture } from '@dosvit/enterprises-registry/server/test-fixture'
import { eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/node-postgres'
import { Client } from 'pg'

import {
  buildDatabaseUrl,
  loadLocalDatabaseConfig,
} from './local-database-config'
import {
  enterpriseAssets,
  enterpriseDocumentLinks,
  enterpriseOfferings,
  enterpriseOwnershipTypes,
  enterpriseScheduleEntries,
  enterpriseSectors,
  enterprises,
  storedObjects,
} from './tenant/schema'
import { testMunicipalities } from './test-municipality-fleet'
import { assertEnterprisesRegistrySeed } from './verify-enterprises-registry-seed'

export const verifyEnterprisesRegistryTestSeed = async (): Promise<void> => {
  const config = loadLocalDatabaseConfig()
  for (const [index, municipality] of testMunicipalities.entries()) {
    const identity = config.testTenants[index]
    if (!identity) {
      throw new Error(`Missing database identity for ${municipality.key}`)
    }
    const client = new Client({
      connectionString: buildDatabaseUrl(config, identity),
      application_name: 'dosvit-enterprises-registry-seed-verifier',
      connectionTimeoutMillis: 5_000,
    })
    await client.connect()
    try {
      const database = drizzle({ client, casing: 'snake_case' })
      const sectors = await database.select().from(enterpriseSectors)
      const ownershipTypes = await database
        .select()
        .from(enterpriseOwnershipTypes)
      const enterpriseRows = await database.select().from(enterprises)
      const schedule = await database.select().from(enterpriseScheduleEntries)
      const offerings = await database.select().from(enterpriseOfferings)
      const assets = await database.select().from(enterpriseAssets)
      const documents = await database.select().from(enterpriseDocumentLinks)
      const objects = await database
        .select()
        .from(storedObjects)
        .where(eq(storedObjects.ownerFeature, 'enterprises-registry'))

      assertEnterprisesRegistrySeed({
        municipalityId: municipality.id,
        fixture: createEnterprisesRegistryTestFixture(
          municipality.id,
          municipality.name,
          municipality.seededAt,
        ),
        rows: {
          sectors,
          ownershipTypes,
          enterprises: enterpriseRows,
          schedule,
          offerings,
          assets,
          documents,
          objects,
        },
        seededAt: municipality.seededAt,
      })
    } finally {
      await client.end()
    }
  }
}

if (import.meta.main) {
  await verifyEnterprisesRegistryTestSeed()
  console.info(
    `Verified Enterprises Registry seed in ${testMunicipalities.length} fictional municipality databases`,
  )
}
