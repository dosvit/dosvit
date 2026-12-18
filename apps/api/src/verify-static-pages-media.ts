import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'

import type { contract } from '@dosvit/contracts'
import { testMunicipality } from '@dosvit/database/test-municipality'
import { createStaticPagesTestFixture } from '@dosvit/static-pages/server/test-fixture'
import {
  ObjectStorage,
  readImagorConfig,
  readObjectStorageConfig,
} from '@dosvit/storage'
import { localStorageEnvironment } from '@dosvit/storage/local-environment'
import { createORPCClient } from '@orpc/client'
import { RPCLink } from '@orpc/client/fetch'
import type { ContractRouterClient } from '@orpc/contract'

import {
  createDatabaseContextFactory,
  createLocalDatabaseRuntime,
  municipalityHostnameHeader,
} from './database-context'
import { createRpcFetch } from './http'

const environment = localStorageEnvironment(process.env)
const runtime = createLocalDatabaseRuntime()
const storage = new ObjectStorage(readObjectStorageConfig(environment))
const rpcFetch = createRpcFetch(
  createDatabaseContextFactory(
    runtime,
    undefined,
    storage,
    readImagorConfig(environment),
  ),
  () => runtime.checkPlatformConnection(),
  { writeRequestLog: () => {} },
)
const client: ContractRouterClient<typeof contract> = createORPCClient(
  new RPCLink({
    url: 'http://127.0.0.1:4000/rpc',
    headers: {
      [municipalityHostnameHeader]: testMunicipality.hostname,
    },
    fetch: (request) => rpcFetch(request),
  }),
)

try {
  const fixture = createStaticPagesTestFixture(
    testMunicipality.id,
    testMunicipality.name,
    testMunicipality.seededAt,
  )
  const publicPage = fixture.pages.find(
    (page) =>
      page.state === 'published' &&
      page.gallery.length > 0 &&
      page.documents.length > 0,
  )
  const privateDocument = fixture.pages.find(
    (page) => page.state === 'draft' && page.documents.length > 0,
  )?.documents[0]
  const gallery = publicPage?.gallery[0]
  const document = publicPage?.documents[0]
  assert.ok(gallery)
  assert.ok(document)
  assert.ok(privateDocument)

  const image = await client.staticPages.media.image({
    relationId: gallery.id,
    variant: 'detail',
  })
  const imageResponse = await fetch(image.url)
  assert.equal(imageResponse.status, 200)
  assert.equal(
    imageResponse.headers.get('content-type')?.split(';', 1)[0],
    'image/webp',
  )
  assert.ok((await imageResponse.arrayBuffer()).byteLength > 0)

  const download = await client.staticPages.media.download({
    kind: 'document',
    relationId: document.id,
  })
  const documentResponse = await fetch(download.url)
  assert.equal(documentResponse.status, 200)
  const documentBody = await documentResponse.arrayBuffer()
  assert.equal(documentBody.byteLength, document.object.sizeBytes)
  const metadata = fixture.storedObjects.find(
    (object) => object.id === document.object.id,
  )
  assert.ok(metadata)
  assert.equal(
    createHash('sha256').update(new Uint8Array(documentBody)).digest('hex'),
    metadata.sha256,
  )

  await assert.rejects(
    client.staticPages.media.download({
      kind: 'document',
      relationId: privateDocument.id,
    }),
    (error) =>
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 'NOT_FOUND',
  )
} finally {
  await runtime.close()
}

console.log(
  'Static Pages media proof passed through tenant authorization, private S3 download, exact checksum, and Imagor transformation.',
)
