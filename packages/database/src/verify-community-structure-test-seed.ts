import { createCommunityStructureTestFixture } from '@dosvit/community-structure/server/test-fixture'
import { eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/node-postgres'
import { Client } from 'pg'

import {
  buildDatabaseUrl,
  loadLocalDatabaseConfig,
} from './local-database-config'
import {
  communityStructureCommissions,
  communityStructureElectedTerms,
  communityStructureParties,
  communityStructureUnitDocuments,
  communityStructureUnitFiles,
  communityStructureUnitReports,
  communityStructureUnits,
  storedObjects,
} from './tenant/schema'
import { testMunicipalities } from './test-municipality-fleet'
import { assertCommunityStructureSeed } from './verify-community-structure-seed'

export const verifyCommunityStructureTestSeed = async (): Promise<void> => {
  const config = loadLocalDatabaseConfig()
  for (const [index, municipality] of testMunicipalities.entries()) {
    const identity = config.testTenants[index]
    if (!identity) {
      throw new Error(`Missing database identity for ${municipality.key}`)
    }
    const client = new Client({
      connectionString: buildDatabaseUrl(config, identity),
      application_name: 'dosvit-community-structure-seed-verifier',
      connectionTimeoutMillis: 5_000,
    })
    await client.connect()
    try {
      const database = drizzle({ client, casing: 'snake_case' })
      const units = await database.select().from(communityStructureUnits)
      const electedTerms = await database
        .select()
        .from(communityStructureElectedTerms)
      const parties = await database.select().from(communityStructureParties)
      const commissions = await database
        .select()
        .from(communityStructureCommissions)
      const files = await database.select().from(communityStructureUnitFiles)
      const reports = await database
        .select()
        .from(communityStructureUnitReports)
      const documents = await database
        .select()
        .from(communityStructureUnitDocuments)
      const objects = await database
        .select()
        .from(storedObjects)
        .where(eq(storedObjects.ownerFeature, 'community-structure'))

      assertCommunityStructureSeed({
        municipalityId: municipality.id,
        fixture: createCommunityStructureTestFixture(
          municipality.id,
          municipality.name,
          municipality.seededAt,
        ),
        rows: {
          units,
          electedTerms,
          parties,
          commissions,
          files,
          reports,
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
  await verifyCommunityStructureTestSeed()
  console.info(
    `Verified Community Structure seed in ${testMunicipalities.length} fictional municipality databases`,
  )
}
