import { createMunicipalityProfileTestFixture } from '@dosvit/municipality-profile/server/test-fixture'
import { eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/node-postgres'
import { Client } from 'pg'

import {
  buildDatabaseUrl,
  loadLocalDatabaseConfig,
} from './local-database-config'
import {
  municipalityFeedback,
  municipalityFeedbackAttachments,
  municipalityHotlineContacts,
  municipalityOfficeHours,
  municipalityProfiles,
  storedObjects,
} from './tenant/schema'
import { testMunicipalities } from './test-municipality-fleet'
import { assertMunicipalityProfileSeed } from './verify-municipality-profile-seed'

export const verifyMunicipalityProfileTestSeed = async (): Promise<void> => {
  const config = loadLocalDatabaseConfig()
  for (const [index, municipality] of testMunicipalities.entries()) {
    const identity = config.testTenants[index]
    if (!identity) {
      throw new Error(`Missing database identity for ${municipality.key}`)
    }
    const client = new Client({
      connectionString: buildDatabaseUrl(config, identity),
      application_name: 'dosvit-municipality-profile-seed-verifier',
      connectionTimeoutMillis: 5_000,
    })
    await client.connect()
    try {
      const database = drizzle({ client, casing: 'snake_case' })
      const profiles = await database.select().from(municipalityProfiles)
      const hotlineContacts = await database
        .select()
        .from(municipalityHotlineContacts)
      const officeHours = await database.select().from(municipalityOfficeHours)
      const feedback = await database.select().from(municipalityFeedback)
      const feedbackAttachments = await database
        .select()
        .from(municipalityFeedbackAttachments)
      const objects = await database
        .select()
        .from(storedObjects)
        .where(eq(storedObjects.ownerFeature, 'municipality-profile'))
      assertMunicipalityProfileSeed({
        municipalityId: municipality.id,
        fixture: createMunicipalityProfileTestFixture(
          municipality.id,
          municipality.name,
          municipality.shortName,
          municipality.seededAt,
        ),
        rows: {
          profiles,
          hotlineContacts,
          officeHours,
          feedback,
          feedbackAttachments,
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
  await verifyMunicipalityProfileTestSeed()
  console.info(
    `Verified Municipality Profile seed in ${testMunicipalities.length} fictional municipality databases`,
  )
}
