import assert from 'node:assert/strict'

import { appealsFeatureDefinition } from '@dosvit/appeals/definition'
import type { LogtoOrganizationTokenVerifier } from '@dosvit/auth-logto'
import type { contract } from '@dosvit/contracts'
import { auditEvents, storedObjects } from '@dosvit/database/tenant-schema'
import { testMunicipality } from '@dosvit/database/test-municipality'
import { petitionsFeatureDefinition } from '@dosvit/petitions/definition'
import { createPetitionsTestFixture } from '@dosvit/petitions/server/test-fixture'
import { cleanupDrizzlePrivateExports } from '@dosvit/private-exports/drizzle'
import { ObjectStorage, readObjectStorageConfig } from '@dosvit/storage'
import { localStorageEnvironment } from '@dosvit/storage/local-environment'
import { createORPCClient } from '@orpc/client'
import { RPCLink } from '@orpc/client/fetch'
import type { ContractRouterClient } from '@orpc/contract'
import { and, desc, eq, gte, inArray } from 'drizzle-orm'

import {
  createDatabaseContextFactory,
  createLocalDatabaseRuntime,
  municipalityHostnameHeader,
} from './database-context'
import { createRpcFetch } from './http'

const ownerFeatures = ['appeals-export', 'petitions-export'] as const
const runtime = createLocalDatabaseRuntime()
const storage = new ObjectStorage(
  readObjectStorageConfig(localStorageEnvironment(process.env)),
)
const verifier: LogtoOrganizationTokenVerifier = {
  async verify(_token, organizationId) {
    return {
      subject: testMunicipality.actor.subject,
      organizationId,
      scopes: [
        appealsFeatureDefinition.permissions.exportSensitive,
        petitionsFeatureDefinition.permissions.exportSensitive,
      ],
    }
  },
}
const rpcFetch = createRpcFetch(
  createDatabaseContextFactory(
    runtime,
    { testOrganizationToken: verifier },
    storage,
  ),
  () => runtime.checkPlatformConnection(),
  { writeRequestLog: () => {} },
)
const client: ContractRouterClient<typeof contract> = createORPCClient(
  new RPCLink({
    url: 'http://127.0.0.1:4000/rpc',
    headers: {
      authorization: 'Bearer private-export-integration-proof',
      [municipalityHostnameHeader]: testMunicipality.hostname,
    },
    fetch: (request) => rpcFetch(request),
  }),
)
const municipality = await runtime.resolveReadyMunicipality(
  testMunicipality.hostname,
)
assert.ok(municipality, 'Fictional municipality must be ready.')

const createdObjectIds: string[] = []
const createdObjectKeys: string[] = []
const startedAt = new Date(Date.now() - 1_000)

try {
  const appealsExport = await client.appeals.admin.export({
    filters: {},
    format: 'csv',
  })
  const petitionFixture = createPetitionsTestFixture(testMunicipality.id)
  const petitionsExport = await client.petitions.admin.signers.export({
    petitionId: petitionFixture.ids.collectingPetition,
    format: 'xlsx',
  })

  assert.ok(appealsExport.rowCount > 0)
  assert.ok(petitionsExport.rowCount > 0)
  assert.ok(Date.parse(appealsExport.download.expiresAt) > Date.now())
  assert.ok(Date.parse(petitionsExport.download.expiresAt) > Date.now())

  const [appealsResponse, petitionsResponse] = await Promise.all([
    fetch(appealsExport.download.url),
    fetch(petitionsExport.download.url),
  ])
  assert.equal(appealsResponse.status, 200)
  assert.equal(petitionsResponse.status, 200)
  assert.equal(
    appealsResponse.headers.get('content-disposition'),
    `attachment; filename="${appealsExport.download.filename}"`,
  )
  assert.equal(
    petitionsResponse.headers.get('content-disposition'),
    `attachment; filename="${petitionsExport.download.filename}"`,
  )
  const appealsBytes = new Uint8Array(await appealsResponse.arrayBuffer())
  const petitionsBytes = new Uint8Array(await petitionsResponse.arrayBuffer())
  assert.deepEqual([...appealsBytes.slice(0, 3)], [0xef, 0xbb, 0xbf])
  assert.deepEqual([...petitionsBytes.slice(0, 2)], [0x50, 0x4b])

  const rows = await runtime.withTenantDatabase(municipality, (database) =>
    database
      .select()
      .from(storedObjects)
      .where(
        and(
          eq(storedObjects.municipalityId, testMunicipality.id),
          gte(storedObjects.createdAt, startedAt),
          inArray(storedObjects.ownerFeature, [...ownerFeatures]),
          inArray(storedObjects.originalName, [
            appealsExport.download.filename,
            petitionsExport.download.filename,
          ]),
        ),
      ),
  )
  assert.equal(rows.length, 2)
  for (const row of rows) {
    assert.equal(row.state, 'ready')
    createdObjectIds.push(row.id)
    createdObjectKeys.push(row.objectKey)
    assert.equal(await storage.exists(testMunicipality.id, row.objectKey), true)
  }

  const audits = await runtime.withTenantDatabase(municipality, (database) =>
    database
      .select()
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.municipalityId, testMunicipality.id),
          inArray(auditEvents.action, [
            'appeals.exported',
            'petitions.signers.exported',
          ]),
          inArray(auditEvents.targetId, createdObjectIds),
        ),
      )
      .orderBy(desc(auditEvents.occurredAt)),
  )
  assert.equal(audits.length, 2)
  assert.deepEqual(
    new Set(audits.map(({ targetId }) => targetId)),
    new Set(createdObjectIds),
  )

  const cleanupErrors: unknown[] = []
  const cleanup = await runtime.withTenantDatabase(municipality, (database) =>
    cleanupDrizzlePrivateExports(database, {
      municipalityId: testMunicipality.id,
      now: new Date(Date.now() + 25 * 60 * 60 * 1_000),
      ownerFeatures,
      storage,
      onFailure: (error) => cleanupErrors.push(error),
    }),
  )
  if (cleanupErrors[0]) throw cleanupErrors[0]
  assert.ok(
    cleanup.deleted >= 2,
    `Expected two expired exports to be deleted: ${JSON.stringify(cleanup)}`,
  )
  for (const key of createdObjectKeys) {
    assert.equal(await storage.exists(testMunicipality.id, key), false)
  }
} finally {
  for (const key of createdObjectKeys) {
    if (await storage.exists(testMunicipality.id, key)) {
      await storage.delete(testMunicipality.id, key)
    }
  }
  if (createdObjectIds.length > 0) {
    await runtime.withTenantDatabase(municipality, (database) =>
      database
        .delete(storedObjects)
        .where(inArray(storedObjects.id, createdObjectIds)),
    )
  }
  await runtime.close()
}

console.log(
  'Private export proof passed through Appeals CSV and Petition signer XLSX encoding, audited Stored Objects, signed attachment downloads, and expiry cleanup.',
)
