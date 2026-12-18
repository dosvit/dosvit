import assert from 'node:assert/strict'
import type { LogtoOrganizationTokenVerifier } from '@dosvit/auth-logto'
import type { contract } from '@dosvit/contracts'
import type { DocumentLifecycleState } from '@dosvit/contracts/documents'
import { storedObjects } from '@dosvit/database/tenant-schema'
import { testMunicipality } from '@dosvit/database/test-municipality'
import { documentsFeatureDefinition } from '@dosvit/documents/definition'
import { createDocumentsTestFixture } from '@dosvit/documents/server/test-fixture'
import { ObjectStorage, readObjectStorageConfig } from '@dosvit/storage'
import { localStorageEnvironment } from '@dosvit/storage/local-environment'
import { createOriginalObjectKey } from '@dosvit/storage/object-key'
import { createORPCClient } from '@orpc/client'
import { RPCLink } from '@orpc/client/fetch'
import type { ContractRouterClient } from '@orpc/contract'
import { eq } from 'drizzle-orm'

import {
  createDatabaseContextFactory,
  createLocalDatabaseRuntime,
  municipalityHostnameHeader,
} from './database-context'
import { createRpcFetch } from './http'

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
        documentsFeatureDefinition.permissions.read,
        documentsFeatureDefinition.permissions.write,
        documentsFeatureDefinition.permissions.publish,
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
const link = new RPCLink({
  url: 'http://127.0.0.1:4000/rpc',
  headers: {
    authorization: 'Bearer stored-object-integration-proof',
    [municipalityHostnameHeader]: testMunicipality.hostname,
  },
  fetch: (request) => rpcFetch(request),
})
const client: ContractRouterClient<typeof contract> = createORPCClient(link)
const municipality = await runtime.resolveReadyMunicipality(
  testMunicipality.hostname,
)

assert.ok(municipality, 'Fictional municipality must be ready.')

let uploadedId: string | null = null
let uploadedKey: string | null = null
let createdDocumentId: string | null = null
let createdDocumentState: DocumentLifecycleState | null = null

try {
  const body = 'repeatable secure Documents download proof'
  const file = new File([body], 'proof.txt', {
    type: 'text/plain',
  })
  const uploaded = await client.storedObjects.upload({
    ownerFeature: documentsFeatureDefinition.key,
    file,
  })
  uploadedId = uploaded.id
  uploadedKey = createOriginalObjectKey({
    municipalityId: testMunicipality.id,
    featureKey: documentsFeatureDefinition.key,
    objectId: uploaded.id,
    extension: 'txt',
  })

  assert.equal(uploaded.state, 'ready')
  assert.equal(uploaded.sizeBytes, file.size)
  assert.equal(uploaded.mediaType, 'text/plain')
  assert.equal(await storage.exists(testMunicipality.id, uploadedKey), true)

  const row = await runtime.withTenantDatabase(municipality, async (database) =>
    database
      .select()
      .from(storedObjects)
      .where(eq(storedObjects.id, uploaded.id))
      .limit(1),
  )
  assert.equal(row.length, 1)
  assert.equal(row[0]?.municipalityId, testMunicipality.id)
  assert.equal(row[0]?.ownerFeature, documentsFeatureDefinition.key)
  assert.equal(row[0]?.state, 'ready')
  assert.equal(row[0]?.sha256, uploaded.sha256)

  const fixture = createDocumentsTestFixture(
    testMunicipality.id,
    testMunicipality.name,
    testMunicipality.seededAt,
  )
  const type = fixture.types.find((candidate) => candidate.isActive)
  const businessStatus = fixture.businessStatuses.find(
    (candidate) => candidate.isActive,
  )
  assert.ok(type)
  assert.ok(businessStatus)

  const created = await client.documents.admin.create({
    number: `STORAGE-${crypto.randomUUID().slice(0, 8)}`,
    title: 'Повторювана перевірка захищеного завантаження',
    typeId: type.id,
    businessStatusId: businessStatus.id,
    categoryId: null,
    tagIds: [],
    keywordIds: [],
    sessionId: null,
    convocationId: null,
    responsibleUnitId: null,
    publicationDate: '2026-07-31',
    acceptedOn: null,
    expiresOn: null,
    files: [
      {
        objectId: uploaded.id,
        role: 'main',
        title: 'Тестовий файл',
        sortOrder: 0,
      },
    ],
    relatedDocumentIds: [],
  })
  createdDocumentId = created.id
  createdDocumentState = created.state
  const relationId = created.files[0]?.id
  assert.ok(relationId)

  await assert.rejects(
    client.documents.files.download({
      source: 'document',
      relationId,
    }),
    (error) =>
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 'NOT_FOUND',
  )

  const published = await client.documents.admin.publish({ id: created.id })
  createdDocumentState = published.state
  const download = await client.documents.files.download({
    source: 'document',
    relationId,
  })
  assert.equal(download.originalName, file.name)
  assert.equal(download.mediaType, uploaded.mediaType)
  assert.equal(download.sizeBytes, file.size)
  assert.ok(Date.parse(download.expiresAt) > Date.now())

  const response = await fetch(download.url)
  assert.equal(response.status, 200)
  assert.equal(await response.text(), body)
} finally {
  try {
    if (createdDocumentId) {
      const current = await client.documents.admin
        .get({ id: createdDocumentId })
        .catch(() => null)
      createdDocumentState = current?.state ?? createdDocumentState
      if (createdDocumentState === 'published') {
        const draft = await client.documents.admin.unpublish({
          id: createdDocumentId,
        })
        createdDocumentState = draft.state
      }
      if (createdDocumentState === 'draft') {
        const archived = await client.documents.admin.archive({
          id: createdDocumentId,
        })
        createdDocumentState = archived.state
      }
      if (createdDocumentState === 'archived') {
        await client.documents.admin.remove({ id: createdDocumentId })
        createdDocumentId = null
      }
    }
  } finally {
    if (
      uploadedKey &&
      (await storage.exists(testMunicipality.id, uploadedKey))
    ) {
      await storage.delete(testMunicipality.id, uploadedKey)
    }
    if (uploadedKey) {
      assert.equal(
        await storage.exists(testMunicipality.id, uploadedKey),
        false,
        'Integration proof object must be removed.',
      )
    }
    if (uploadedId) {
      await runtime.withTenantDatabase(municipality, async (database) => {
        await database
          .delete(storedObjects)
          .where(eq(storedObjects.id, uploadedId as string))
        const rows = await database
          .select({ id: storedObjects.id })
          .from(storedObjects)
          .where(eq(storedObjects.id, uploadedId as string))
        assert.equal(
          rows.length,
          0,
          'Integration proof metadata must be removed.',
        )
      })
    }
    await runtime.close()
  }
}

console.log(
  'Stored-object proof passed through upload, public Documents authorization, a short-lived URL, PostgreSQL, and private S3 storage.',
)
